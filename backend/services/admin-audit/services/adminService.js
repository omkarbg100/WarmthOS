import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SendTaskSuccessCommand, SendTaskFailureCommand } from '@aws-sdk/client-sfn';
import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { httpError } from '../lib/http.js';

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return `"${String(s).replace(/"/g, '""')}"`;
}

function toCsv(rows) {
  if (!rows.length) return '';
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r || {})))].sort();
  const lines = [columns.map(csvCell).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row?.[c])).join(','));
  return lines.join('\n');
}

export function createAdminService({ config, auditRepo, publicS3, s3, sqs, sfn, logger }) {
  async function call(base, path, { method='GET', body, headers={} } = {}) {
    const resp = await fetch(`${base.replace(/\/$/,'')}${path}`, { method, headers: { 'content-type':'application/json', 'x-internal-secret': config.internalServiceSecret, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const data = await resp.json().catch(()=> ({}));
    if (!resp.ok) {
      const err = httpError(resp.status>=500?502:resp.status, data?.error?.code || 'UPSTREAM_ERROR', data?.error?.message || `Upstream ${resp.status}`);
      if (data?.error?.details !== undefined) err.details = data.error.details;
      throw err;
    }
    return data;
  }
  const notify = async (body) => { if (!config.queues.notifications) return; try { await sqs.send(new SendMessageCommand({ QueueUrl: config.queues.notifications, MessageBody: JSON.stringify({ type:'NOTIFICATION', ...body }) })); } catch(e){ logger.warn('notify failed',{error:e.message}); } };

  const actorNgoIds = (actor) => Array.isArray(actor?.ngoIds) ? actor.ngoIds : [];
  async function assertNgoScope(actor, ngoId) {
    if (actor?.role !== 'NGO') return;
    if (!actorNgoIds(actor).includes(ngoId)) throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this NGO scope');
  }
  async function assertNgoRecommendationScope(actor, requestId) {
    if (actor?.role !== 'NGO') return;
    const scope = actorNgoIds(actor);
    const data = await call(config.services.relief, `/internal/relief/recommendations/${encodeURIComponent(requestId)}`).catch(()=>({recommendations:[]}));
    const recommended = (data.recommendations || []).map((r) => r.ngoId).filter(Boolean);
    if (!recommended.some((id) => scope.includes(id))) throw httpError(403, 'FORBIDDEN', 'NGO is not an authorized recommended recipient for this request');
  }

  return {
    async pendingNgos() {
      const data = await call(config.services.auth, '/internal/auth/ngos?status=PENDING').catch(()=>({ngos:[]}));
      return data.ngos || [];
    },
    async ngoDocumentDownloadUrl(ngoId, key, actor = {}) {
      const prefix = `ngo-documents/${ngoId}/`;
      if (!key || !String(key).startsWith(prefix)) throw httpError(400, 'INVALID_DOCUMENT_KEY', 'Document key is not scoped to this NGO');
      const downloadUrl = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: config.buckets.ngoDocuments || 'warmthos-ngo-documents', Key: key }), { expiresIn: config.presignExpiresSec });
      await auditRepo.log({ actorId: actor.userId || 'system', actorRole: actor.role || 'ADMIN', action: 'NGO_DOCUMENT_VIEW', entityType: 'NGO', entityId: ngoId, key }).catch(()=>{});
      return { downloadUrl, key, bucket: config.buckets.ngoDocuments || 'warmthos-ngo-documents' };
    },
    async verifyNgo(ngoId, input, actor) {
      const existing = await call(config.services.auth, `/internal/auth/ngos/${encodeURIComponent(ngoId)}`, { method:'GET' }).catch(()=>({ngo:{}}));
      const res = await call(config.services.auth, `/internal/auth/ngos/${encodeURIComponent(ngoId)}/verify`, { method:'POST', body: { status: input.status, reason: input.reason || '' } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'NGO_VERIFICATION', entityType: 'NGO', entityId: ngoId, status: input.status, reason: input.reason || '' });
      await notify({ event:'NGO_VERIFICATION', recipientId: existing.ngo?.ownerUserId || ngoId, recipientRole:'NGO', message:`Your NGO was ${String(input.status).toLowerCase()}` });
      return res.ngo;
    },
    async pendingRecommendations(actor) {
      const data = await call(config.services.relief, '/internal/relief/requests?status=PENDING_APPROVAL').catch(()=>({requests:[]}));
      const requests = data.requests || [];
      if (actor?.role !== 'NGO') return requests;
      const scope = actorNgoIds(actor);
      return requests.filter((r) => (r.aiRecommendation?.rankedNgoIds || []).some((id) => scope.includes(id)));
    },
    // Human approval can arrive in two shapes:
    //  - taskToken present (AWS Step Functions `waitForTaskToken`): record the
    //    decision and let the workflow's AssignResources state perform the
    //    single reserve + assignment. Never call relief approve here, otherwise
    //    inventory would be reserved twice.
    //  - no token (local / direct mode): relief approve performs validation,
    //    reservation, assignment, and notifications inline.
    async resolveTaskToken(requestId, provided) {
      if (provided) return provided;
      const data = await call(config.services.relief, `/internal/relief/requests/${encodeURIComponent(requestId)}`).catch(() => ({ request: null }));
      return data?.request?.aiRecommendation?.taskToken || null;
    },
    async registerHumanApproval(input) {
      const requestId = String(input?.requestId || '');
      const taskToken = String(input?.taskToken || '');
      if (!requestId || !taskToken) throw httpError(400, 'VALIDATION_ERROR', 'requestId and taskToken are required');
      const res = await call(config.services.relief, `/internal/relief/requests/${encodeURIComponent(requestId)}/task-token`, { method:'POST', body: { taskToken } });
      await notify({
        event: 'HUMAN_APPROVAL_REQUIRED',
        recipientId: 'admins',
        recipientRole: 'ADMIN',
        requestId,
        message: `Relief request ${requestId} is awaiting human approval`,
      });
      return res;
    },
    async approve(input, actor) {
      await assertNgoScope(actor, input.ngoId);
      await assertNgoRecommendationScope(actor, input.requestId);
      const taskToken = await this.resolveTaskToken(input.requestId, input.taskToken);
      if (taskToken) {
        try {
          await sfn.send(new SendTaskSuccessCommand({
            taskToken,
            output: JSON.stringify({
              requestId: input.requestId,
              approved: true,
              ngoId: input.ngoId,
              volunteerId: input.volunteerId,
              volunteerName: input.volunteerName || input.volunteerId,
            }),
          }));
        } catch (err) {
          await sfn.send(new SendTaskFailureCommand({ taskToken, error: 'ApproveFailed', cause: err.message })).catch(() => {});
          throw httpError(502, 'STEP_FUNCTIONS_CALLBACK_FAILED', err.message);
        }
        await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_APPROVAL_DELEGATED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, ngoId: input.ngoId, volunteerId: input.volunteerId });
        return { requestId: input.requestId, approved: true, delegatedToWorkflow: true, ngoId: input.ngoId, volunteerId: input.volunteerId };
      }
      try {
        const result = await call(config.services.relief, '/internal/relief/approve', { method:'POST', body: { ...input, actorId: actor.userId } });
        await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_APPROVED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, ngoId: input.ngoId, volunteerId: input.volunteerId });
        return result;
      } catch (err) {
        await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_APPROVAL_FAILED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, code: err.code || 'ERROR', reason: err.message }).catch(() => {});
        throw err;
      }
    },
    async reject(input, actor) {
      await assertNgoRecommendationScope(actor, input.requestId);
      const taskToken = await this.resolveTaskToken(input.requestId, input.taskToken);
      const result = await call(config.services.relief, '/internal/relief/reject', { method:'POST', body: { ...input, actorId: actor.userId } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_REJECTED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, reason: input.reason || '' });
      if (taskToken) {
        try { await sfn.send(new SendTaskFailureCommand({ taskToken, error: 'Rejected', cause: input.reason || 'Rejected by admin' })); } catch(e){ logger.warn('SendTaskFailure failed',{error:e.message}); }
      }
      return result.request;
    },
    async checkPendingSla() {
      const slaMinutes = Number(config.pendingRequestSlaMinutes || 15);
      const windowMinutes = Number(config.pendingRequestSlaAlertWindowMinutes || 60);
      const windowBucket = Math.floor(Date.now() / (Math.max(1, windowMinutes) * 60 * 1000));
      const cutoff = Date.now() - slaMinutes * 60 * 1000;
      const data = await call(config.services.relief, '/internal/relief/requests?status=PENDING_APPROVAL').catch(()=>({requests:[]}));
      const pending = data.requests || [];
      const breached = pending.filter((r) => {
        const created = Date.parse(r.createdAt || r.updatedAt || '');
        return Number.isFinite(created) && created <= cutoff;
      });
      for (const request of breached) {
        await notify({
          event: 'PENDING_REQUEST_SLA',
          eventId: `PENDING_REQUEST_SLA:${request.requestId}:${windowBucket}`,
          recipientId: 'admins',
          recipientRole: 'ADMIN',
          requestId: request.requestId,
          message: `Request ${request.requestId} has been pending approval for more than ${slaMinutes} minutes`,
          windowMinutes,
        });
      }
      await auditRepo.log({ actorId: 'eventbridge', actorRole: 'SYSTEM', action: 'PENDING_REQUEST_SLA_CHECK', entityType: 'RELIEF_REQUEST', entityId: 'scheduled-check', checked: pending.length, breached: breached.length }).catch(()=>{});
      return { checked: pending.length, breached: breached.length, slaMinutes, windowMinutes, requests: breached };
    },
    async overview() {
      const requestStatuses = ['SUBMITTED', 'PENDING_APPROVAL', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'REJECTED', 'CANCELLED'];
      const threshold = Number(config.lowInventoryThreshold ?? 5);
      const [byStatus, pendingNgos, verifiedNgos, inventory, recent] = await Promise.all([
        Promise.all(requestStatuses.map((status) =>
          call(config.services.relief, `/internal/relief/requests?status=${status}`)
            .then((d) => [status, d.requests || []])
            .catch(() => [status, []]),
        )),
        call(config.services.auth, '/internal/auth/ngos?status=PENDING').then((d) => d.ngos || []).catch(() => []),
        call(config.services.auth, '/internal/auth/ngos?status=VERIFIED').then((d) => d.ngos || []).catch(() => []),
        call(config.services.relief, '/internal/relief/inventory/summary/regional').catch(() => ({ totals: {}, items: [] })),
        auditRepo.list(10).catch(() => []),
      ]);
      const counts = {};
      const recentRequests = [];
      for (const [status, requests] of byStatus) {
        counts[status] = requests.length;
        recentRequests.push(...requests);
      }
      recentRequests.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const items = Array.isArray(inventory.items) ? inventory.items : [];
      const lowStock = items.filter((i) => (i.availableQuantity || 0) <= threshold);
      const regional = {};
      for (const item of items) {
        const region = item.region || 'unknown';
        regional[region] = regional[region] || { available: 0, reserved: 0, ngos: new Set() };
        regional[region].available += item.availableQuantity || 0;
        regional[region].reserved += item.reservedQuantity || 0;
        regional[region].ngos.add(item.ngoId);
      }
      const regionalDeficits = Object.entries(regional)
        .map(([region, v]) => ({ region, available: v.available, reserved: v.reserved, ngos: v.ngos.size }))
        .sort((a, b) => a.available - b.available);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      return {
        pending: counts.PENDING_APPROVAL || 0,
        submitted: counts.SUBMITTED || 0,
        assigned: counts.ASSIGNED || 0,
        inTransit: counts.IN_TRANSIT || 0,
        delivered: counts.DELIVERED || 0,
        rejected: counts.REJECTED || 0,
        cancelled: counts.CANCELLED || 0,
        total,
        pendingNgos: pendingNgos.length,
        verifiedNgos: verifiedNgos.length,
        lowStockThreshold: threshold,
        lowStockCount: lowStock.length,
        lowStock: lowStock.slice(0, 50),
        inventoryTotals: inventory.totals || {},
        regionalDeficits,
        recentRequests: recentRequests.slice(0, 10),
        recentActivity: recent,
      };
    },
    async listAudit(filters) { return auditRepo.list(filters); },
    async exportReport(actor) {
      const logs = await auditRepo.list(1000);
      const operations = await this.overview().catch(()=>null);
      const id = randomUUID();
      const folder = `audit-reports/${new Date().toISOString().slice(0,10)}`;
      const jsonKey = `${folder}/audit-${id}.json`;
      const csvKey = `${folder}/audit-${id}.csv`;
      const exportedAt = new Date().toISOString();
      const jsonBody = JSON.stringify({ exportedAt, count: logs.length, operations, logs }, null, 2);
      const csvBody = toCsv(logs);
      await s3.send(new PutObjectCommand({ Bucket: config.buckets.auditReports, Key: jsonKey, Body: jsonBody, ContentType: 'application/json' }));
      await s3.send(new PutObjectCommand({ Bucket: config.buckets.auditReports, Key: csvKey, Body: csvBody, ContentType: 'text/csv' }));
      const jsonDownloadUrl = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: config.buckets.auditReports, Key: jsonKey }), { expiresIn: config.presignExpiresSec });
      const csvDownloadUrl = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: config.buckets.auditReports, Key: csvKey }), { expiresIn: config.presignExpiresSec });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'AUDIT_EXPORT', entityType: 'AUDIT_REPORT', entityId: jsonKey, formats: ['json','csv'] });
      return { key: jsonKey, jsonKey, csvKey, bucket: config.buckets.auditReports, downloadUrl: jsonDownloadUrl, downloads: { json: jsonDownloadUrl, csv: csvDownloadUrl }, count: logs.length };
    }
  };
}
