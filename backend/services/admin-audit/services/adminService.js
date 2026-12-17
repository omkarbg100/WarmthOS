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
    if (!resp.ok) throw httpError(resp.status>=500?502:resp.status, data?.error?.code || 'UPSTREAM_ERROR', data?.error?.message || `Upstream ${resp.status}`);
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
    async approve(input, actor) {
      await assertNgoScope(actor, input.ngoId);
      await assertNgoRecommendationScope(actor, input.requestId);
      const result = await call(config.services.relief, '/internal/relief/approve', { method:'POST', body: { ...input, actorId: actor.userId } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_APPROVED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, ngoId: input.ngoId, volunteerId: input.volunteerId });
      if (input.taskToken) {
        try { await sfn.send(new SendTaskSuccessCommand({ taskToken: input.taskToken, output: JSON.stringify({ requestId: input.requestId, approved: true, ngoId: input.ngoId, volunteerId: input.volunteerId }) })); } catch(e){ logger.warn('SendTaskSuccess failed',{error:e.message}); }
      }
      return result;
    },
    async reject(input, actor) {
      await assertNgoRecommendationScope(actor, input.requestId);
      const result = await call(config.services.relief, '/internal/relief/reject', { method:'POST', body: { ...input, actorId: actor.userId } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_REJECTED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, reason: input.reason || '' });
      if (input.taskToken) {
        try { await sfn.send(new SendTaskFailureCommand({ taskToken: input.taskToken, error: 'Rejected', cause: input.reason || 'Rejected by admin' })); } catch(e){ logger.warn('SendTaskFailure failed',{error:e.message}); }
      }
      return result.request;
    },
    async checkPendingSla() {
      const slaMinutes = Number(config.pendingRequestSlaMinutes || 15);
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
          recipientId: 'admins',
          recipientRole: 'ADMIN',
          requestId: request.requestId,
          message: `Request ${request.requestId} has been pending approval for more than ${slaMinutes} minutes`,
        });
      }
      await auditRepo.log({ actorId: 'eventbridge', actorRole: 'SYSTEM', action: 'PENDING_REQUEST_SLA_CHECK', entityType: 'RELIEF_REQUEST', entityId: 'scheduled-check', checked: pending.length, breached: breached.length }).catch(()=>{});
      return { checked: pending.length, breached: breached.length, slaMinutes, requests: breached };
    },
    async overview() {
      const [pending, assigned, delivered] = await Promise.all([
        call(config.services.relief, '/internal/relief/requests?status=PENDING_APPROVAL').catch(()=>({requests:[]})),
        call(config.services.relief, '/internal/relief/requests?status=ASSIGNED').catch(()=>({requests:[]})),
        call(config.services.relief, '/internal/relief/requests?status=DELIVERED').catch(()=>({requests:[]})),
      ]);
      return { pending: pending.requests?.length||0, assigned: assigned.requests?.length||0, delivered: delivered.requests?.length||0 };
    },
    async listAudit(limit) { return auditRepo.list(limit); },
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
