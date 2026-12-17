import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SendTaskSuccessCommand, SendTaskFailureCommand } from '@aws-sdk/client-sfn';
import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { httpError } from '../lib/http.js';

export function createAdminService({ config, auditRepo, publicS3, s3, sqs, sfn, logger }) {
  async function call(base, path, { method='GET', body, headers={} } = {}) {
    const resp = await fetch(`${base.replace(/\/$/,'')}${path}`, { method, headers: { 'content-type':'application/json', 'x-internal-secret': config.internalServiceSecret, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const data = await resp.json().catch(()=> ({}));
    if (!resp.ok) throw httpError(resp.status>=500?502:resp.status, data?.error?.code || 'UPSTREAM_ERROR', data?.error?.message || `Upstream ${resp.status}`);
    return data;
  }
  const notify = async (body) => { if (!config.queues.notifications) return; try { await sqs.send(new SendMessageCommand({ QueueUrl: config.queues.notifications, MessageBody: JSON.stringify({ type:'NOTIFICATION', ...body }) })); } catch(e){ logger.warn('notify failed',{error:e.message}); } };

  return {
    async pendingNgos() {
      const data = await call(config.services.auth, '/internal/auth/ngos?status=PENDING').catch(()=>({ngos:[]}));
      return data.ngos || [];
    },
    async verifyNgo(ngoId, input, actor) {
      const res = await call(config.services.auth, `/internal/auth/ngos/${encodeURIComponent(ngoId)}/verify`, { method:'POST', body: { status: input.status, reason: input.reason || '' } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'NGO_VERIFICATION', entityType: 'NGO', entityId: ngoId, status: input.status, reason: input.reason || '' });
      await notify({ event:'NGO_VERIFICATION', recipientId: ngoId, recipientRole:'NGO', message:`Your NGO was ${String(input.status).toLowerCase()}` });
      return res.ngo;
    },
    async pendingRecommendations() {
      const data = await call(config.services.relief, '/internal/relief/requests?status=PENDING_APPROVAL').catch(()=>({requests:[]}));
      return data.requests || [];
    },
    async approve(input, actor) {
      const result = await call(config.services.relief, '/internal/relief/approve', { method:'POST', body: { ...input, actorId: actor.userId } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_APPROVED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, ngoId: input.ngoId, volunteerId: input.volunteerId });
      if (!config.isLocal && input.taskToken) {
        try { await sfn.send(new SendTaskSuccessCommand({ taskToken: input.taskToken, output: JSON.stringify({ requestId: input.requestId, approved: true, ngoId: input.ngoId, volunteerId: input.volunteerId }) })); } catch(e){ logger.warn('SendTaskSuccess failed',{error:e.message}); }
      }
      return result;
    },
    async reject(input, actor) {
      const result = await call(config.services.relief, '/internal/relief/reject', { method:'POST', body: { ...input, actorId: actor.userId } });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'REQUEST_REJECTED', entityType: 'RELIEF_REQUEST', entityId: input.requestId, reason: input.reason || '' });
      if (!config.isLocal && input.taskToken) {
        try { await sfn.send(new SendTaskFailureCommand({ taskToken: input.taskToken, error: 'Rejected', cause: input.reason || 'Rejected by admin' })); } catch(e){ logger.warn('SendTaskFailure failed',{error:e.message}); }
      }
      return result.request;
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
      const key = `audit-reports/${new Date().toISOString().slice(0,10)}/audit-${randomUUID()}.json`;
      const body = JSON.stringify({ exportedAt: new Date().toISOString(), count: logs.length, logs }, null, 2);
      await s3.send(new PutObjectCommand({ Bucket: config.buckets.auditReports, Key: key, Body: body, ContentType: 'application/json' }));
      const downloadUrl = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: config.buckets.auditReports, Key: key }), { expiresIn: config.presignExpiresSec });
      await auditRepo.log({ actorId: actor.userId, actorRole: actor.role, action: 'AUDIT_EXPORT', entityType: 'AUDIT_REPORT', entityId: key });
      return { key, bucket: config.buckets.auditReports, downloadUrl };
    }
  };
}
