import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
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

export function createAdminService({ config, auditRepo, s3, publicS3, events, logger, authService, reliefServices }) {
  const requestService = reliefServices.requestService;
  const recommendationService = reliefServices.recommendationService;
  const approvalService = reliefServices.approvalService;
  const inventoryService = reliefServices.inventoryService;
  const blanketRunService = reliefServices.blanketRunService;
  const autoDispatchService = reliefServices.autoDispatchService;

  const notify = async (body) => {
    try {
      await events.publishNotification(body);
    } catch (err) {
      logger.warn('Notification dispatch failed', { error: err.message, event: body.event });
    }
  };

  const actorNgoIds = (actor) => (Array.isArray(actor?.ngoIds) ? actor.ngoIds : []);

  async function assertNgoScope(actor, ngoId) {
    if (actor?.role !== 'NGO') return;
    if (!actorNgoIds(actor).includes(ngoId)) {
      throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this NGO scope');
    }
  }

  async function assertNgoRecommendationScope(actor, requestId, ngoId = null) {
    if (actor?.role !== 'NGO') return;
    const scope = actorNgoIds(actor);
    const recommendations = await recommendationService.listByRequest(requestId).catch(() => []);
    const recommended = recommendations.map((r) => r.ngoId).filter(Boolean);
    if (ngoId) {
      if (!scope.includes(ngoId) || !recommended.includes(ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not an authorized recommended recipient for this request');
      }
      return;
    }
    if (!recommended.some((id) => scope.includes(id))) {
      throw httpError(403, 'FORBIDDEN', 'NGO is not an authorized recommended recipient for this request');
    }
  }

  return {
    async listUsers() {
      if (typeof authService.listUsers !== 'function') return [];
      return authService.listUsers();
    },
    async updateUserRole(userId, input, actor) {
      if (userId === actor?.userId) {
        throw httpError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own admin role');
      }
      if (typeof authService.listUsers !== 'function') {
        throw httpError(501, 'NOT_SUPPORTED', 'User directory is unavailable');
      }
      const users = await authService.listUsers();
      const target = users.find((user) => user.userId === userId);
      if (!target) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
      if (target.role === 'ADMIN' && input.role !== 'ADMIN'
        && users.filter((user) => user.role === 'ADMIN').length <= 1) {
        throw httpError(409, 'LAST_ADMIN', 'At least one admin account must remain');
      }
      const updated = await authService.updateUserRole(userId, input.role);
      await auditRepo.log({
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'USER_ROLE_UPDATED',
        entityType: 'USER',
        entityId: userId,
        fromRole: target.role,
        toRole: input.role,
      }).catch(() => {});
      return updated;
    },
    async pendingNgos() {
      return authService.listNgos('PENDING');
    },
    async ngoDocumentDownloadUrl(ngoId, key, actor = {}) {
      const prefix = `ngo-documents/${ngoId}/`;
      if (!key || !String(key).startsWith(prefix)) {
        throw httpError(400, 'INVALID_DOCUMENT_KEY', 'Document key is not scoped to this NGO');
      }
      const bucket = config.buckets.ngoDocuments || 'warmthos-storage';
      const downloadUrl = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: config.presignExpiresSec,
      });
      await auditRepo.log({
        actorId: actor.userId || 'system',
        actorRole: actor.role || 'ADMIN',
        action: 'NGO_DOCUMENT_VIEW',
        entityType: 'NGO',
        entityId: ngoId,
        key,
      }).catch(() => {});
      return { downloadUrl, key, bucket };
    },
    async verifyNgo(ngoId, input, actor) {
      const existing = await authService.getNgo(ngoId).catch(() => ({}));
      const ngo = await authService.verifyNgo(
        ngoId,
        { status: input.status, reason: input.reason || '' },
        actor.userId || 'system',
      );
      await auditRepo.log({
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'NGO_VERIFICATION',
        entityType: 'NGO',
        entityId: ngoId,
        status: input.status,
        reason: input.reason || '',
      });
      await notify({
        event: 'NGO_VERIFICATION',
        recipientId: existing.ownerUserId || ngoId,
        recipientRole: 'NGO',
        message: `Your NGO was ${String(input.status).toLowerCase()}`,
      });
      return ngo;
    },
    async pendingRecommendations(actor) {
      const requests = await requestService.listByStatus('PENDING_APPROVAL');
      if (actor?.role !== 'NGO') return requests;
      const scope = actorNgoIds(actor);
      const scoped = await Promise.all(requests.map(async (request) => {
        const stored = await recommendationService.listByRequest(request.requestId).catch(() => []);
        const ranked = new Set([
          ...(request.aiRecommendation?.rankedNgoIds || []),
          ...stored.map((recommendation) => recommendation.ngoId),
        ].filter(Boolean));
        return { request, ranked };
      }));
      return scoped
        .filter(({ ranked }) => [...ranked].some((id) => scope.includes(id)))
        .map(({ request }) => request);
    },
    async openForClaim(input, actor) {
      await assertNgoScope(actor, input.ngoId);
      return blanketRunService.openForClaim({
        requestId: input.requestId,
        ngoId: input.ngoId,
        actor,
      });
    },
    async approve(input, actor) {
      await assertNgoScope(actor, input.ngoId);
      await assertNgoRecommendationScope(actor, input.requestId, input.ngoId);
      try {
        const result = await approvalService.approve({ ...input, actorId: actor.userId });
        await auditRepo.log({
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'REQUEST_APPROVED',
          entityType: 'RELIEF_REQUEST',
          entityId: input.requestId,
          ngoId: input.ngoId,
          volunteerId: input.volunteerId,
        });
        return result;
      } catch (err) {
        await auditRepo.log({
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'REQUEST_APPROVAL_FAILED',
          entityType: 'RELIEF_REQUEST',
          entityId: input.requestId,
          code: err.code || 'ERROR',
          reason: err.message,
        }).catch(() => {});
        throw err;
      }
    },
    async autoAssign(input, actor) {
      if (!actor || !['ADMIN', 'NGO'].includes(actor.role)) {
        throw httpError(403, 'FORBIDDEN', 'Only admins or NGOs can auto-assign requests');
      }
      let ngoId = null;
      if (actor.role === 'NGO') {
        ngoId = input.ngoId;
        if (!ngoId) throw httpError(400, 'NGO_REQUIRED', 'ngoId is required for NGO auto-assignment');
        await assertNgoScope(actor, ngoId);
        await assertNgoRecommendationScope(actor, input.requestId, ngoId);
      }
      try {
        const result = await autoDispatchService.autoAssign({
          requestId: input.requestId,
          ngoId,
          actorId: actor.userId,
        });
        await auditRepo.log({
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'REQUEST_AUTO_ASSIGNED',
          entityType: 'RELIEF_REQUEST',
          entityId: input.requestId,
          ngoId: result.selection?.ngoId,
          volunteerId: result.selection?.volunteerId,
          ngoDistanceKm: result.selection?.ngoDistanceKm,
          volunteerDistanceKm: result.selection?.volunteerDistanceKm,
        }).catch(() => {});
        return result;
      } catch (err) {
        await auditRepo.log({
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'REQUEST_AUTO_ASSIGN_FAILED',
          entityType: 'RELIEF_REQUEST',
          entityId: input.requestId,
          code: err.code || 'ERROR',
          reason: err.message,
        }).catch(() => {});
        throw err;
      }
    },
    async reject(input, actor) {
      await assertNgoRecommendationScope(actor, input.requestId);
      const result = await approvalService.reject({ ...input, actorId: actor.userId });
      await auditRepo.log({
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'REQUEST_REJECTED',
        entityType: 'RELIEF_REQUEST',
        entityId: input.requestId,
        reason: input.reason || '',
      });
      return result.request;
    },
    async checkPendingSla() {
      const slaMinutes = Number(config.pendingRequestSlaMinutes || 15);
      const windowMinutes = Number(config.pendingRequestSlaAlertWindowMinutes || 60);
      const windowBucket = Math.floor(Date.now() / (Math.max(1, windowMinutes) * 60 * 1000));
      const cutoff = Date.now() - slaMinutes * 60 * 1000;
      const pending = await requestService.listByStatus('PENDING_APPROVAL');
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
      await auditRepo.log({
        actorId: 'scheduler',
        actorRole: 'SYSTEM',
        action: 'PENDING_REQUEST_SLA_CHECK',
        entityType: 'RELIEF_REQUEST',
        entityId: 'scheduled-check',
        checked: pending.length,
        breached: breached.length,
      }).catch(() => {});
      return { checked: pending.length, breached: breached.length, slaMinutes, windowMinutes, requests: breached };
    },
    async overview() {
      const requestStatuses = ['SUBMITTED', 'PENDING_APPROVAL', 'OPEN_FOR_CLAIM', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'REJECTED', 'CANCELLED'];
      const threshold = Number(config.lowInventoryThreshold ?? 5);
      const [byStatus, pendingNgos, verifiedNgos, inventory, recent] = await Promise.all([
        Promise.all(requestStatuses.map((status) =>
          requestService.listByStatus(status)
            .then((requests) => [status, requests])
            .catch(() => [status, []])),
        ),
        authService.listNgos('PENDING').catch(() => []),
        authService.listNgos('VERIFIED').catch(() => []),
        inventoryService.regionalSummary().catch(() => ({ totals: {}, items: [] })),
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
        openForClaim: counts.OPEN_FOR_CLAIM || 0,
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
    async platformIntelligence(actor) {
      const statuses = ['SUBMITTED', 'PENDING_APPROVAL', 'OPEN_FOR_CLAIM', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'REJECTED', 'CANCELLED'];
      const [overview, groups, allNgos, volunteers, users, board] = await Promise.all([
        this.overview(),
        Promise.all(statuses.map((status) => requestService.listByStatus(status).catch(() => []))),
        authService.listNgos().catch(() => []),
        typeof authService.listVolunteers === 'function' ? authService.listVolunteers().catch(() => []) : [],
        typeof authService.listUsers === 'function' ? authService.listUsers().catch(() => []) : [],
        blanketRunService.getBoard(actor, {}).catch(() => null),
      ]);
      const requests = groups
        .flat()
        .map((request) => ({
          requestId: request.requestId,
          region: request.region || '',
          assistanceType: request.assistanceType || '',
          quantity: request.quantity || 0,
          urgency: request.urgency || 'MEDIUM',
          status: request.status || '',
          priorityScore: request.priorityScore ?? null,
          householdSize: request.householdSize ?? null,
          latitude: request.latitude ?? null,
          longitude: request.longitude ?? null,
          createdAt: request.createdAt || null,
          updatedAt: request.updatedAt || null,
        }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const ngos = allNgos.map((ngo) => ({
        ngoId: ngo.ngoId,
        name: ngo.name || 'NGO',
        region: ngo.region || '',
        address: ngo.address || '',
        latitude: ngo.latitude ?? null,
        longitude: ngo.longitude ?? null,
        coverageRadiusKm: ngo.coverageRadiusKm ?? 25,
        categories: Array.isArray(ngo.categories) ? ngo.categories : [],
        verificationStatus: ngo.verificationStatus || 'PENDING',
        contactEmail: ngo.contactEmail || '',
        contactPhone: ngo.contactPhone || '',
      }));
      const roleCounts = users.reduce((acc, user) => {
        acc[user.role || 'CITIZEN'] = (acc[user.role || 'CITIZEN'] || 0) + 1;
        return acc;
      }, {});
      return {
        generatedAt: new Date().toISOString(),
        overview,
        requests,
        ngos,
        volunteers,
        roleCounts,
        boardSummary: board?.summary || {},
        openNeeds: board?.openNeeds || [],
        claimedPickups: board?.claimedPickups || [],
        pendingDemand: board?.pendingDemand || [],
        stock: board?.stock || [],
      };
    },
    async listAudit(filters) {
      return auditRepo.list(filters);
    },
    async exportReport(actor) {
      const logs = await auditRepo.list(1000);
      const operations = await this.overview().catch(() => null);
      const id = randomUUID();
      const folder = `audit-reports/${new Date().toISOString().slice(0, 10)}`;
      const jsonKey = `${folder}/audit-${id}.json`;
      const csvKey = `${folder}/audit-${id}.csv`;
      const exportedAt = new Date().toISOString();
      const jsonBody = JSON.stringify({ exportedAt, count: logs.length, operations, logs }, null, 2);
      const csvBody = toCsv(logs);
      await s3.send(new PutObjectCommand({
        Bucket: config.buckets.auditReports,
        Key: jsonKey,
        Body: jsonBody,
        ContentType: 'application/json',
      }));
      await s3.send(new PutObjectCommand({
        Bucket: config.buckets.auditReports,
        Key: csvKey,
        Body: csvBody,
        ContentType: 'text/csv',
      }));
      const jsonDownloadUrl = await getSignedUrl(
        publicS3,
        new GetObjectCommand({ Bucket: config.buckets.auditReports, Key: jsonKey }),
        { expiresIn: config.presignExpiresSec },
      );
      const csvDownloadUrl = await getSignedUrl(
        publicS3,
        new GetObjectCommand({ Bucket: config.buckets.auditReports, Key: csvKey }),
        { expiresIn: config.presignExpiresSec },
      );
      await auditRepo.log({
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'AUDIT_EXPORT',
        entityType: 'AUDIT_REPORT',
        entityId: jsonKey,
        formats: ['json', 'csv'],
      });
      return {
        key: jsonKey,
        jsonKey,
        csvKey,
        bucket: config.buckets.auditReports,
        downloadUrl: jsonDownloadUrl,
        downloads: { json: jsonDownloadUrl, csv: csvDownloadUrl },
        count: logs.length,
      };
    },
  };
}
