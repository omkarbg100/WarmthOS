import { randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { httpError } from '../lib/http.js';
import { haversineKm } from '../lib/geo.js';

const TRANSITIONS = {
  ASSIGNED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function createAssignmentService({ config, repositories, publicS3, events, logger, inventoryService }) {
  const { assignments, requests } = repositories;
  const now = () => new Date().toISOString();

  async function create(request, { ngoId, volunteerId, volunteerName, pickup }) {
    const assignmentId = `asg_${randomUUID()}`;
    const dropoff = {
      name: request.region,
      latitude: request.latitude,
      longitude: request.longitude,
    };
    const distanceKm = pickup ? haversineKm(pickup, dropoff) : null;
    const assignment = {
      assignmentId,
      requestId: request.requestId,
      ngoId,
      volunteerId,
      volunteerName: volunteerName || volunteerId,
      category: request.assistanceType,
      quantity: request.quantity,
      pickup: pickup || null,
      dropoff,
      distanceKm,
      status: 'ASSIGNED',
      proofKeys: [],
      events: [{ status: 'ASSIGNED', at: now() }],
      createdAt: now(),
      updatedAt: now(),
    };
    await assignments.put(assignment);
    await requests.update(request.requestId, {
      status: 'ASSIGNED',
      assignmentId,
      ngoId,
      volunteerId,
    });
    await events.publishNotification({
      event: 'ASSIGNMENT_CREATED',
      recipientId: volunteerId.startsWith('vol_') ? volunteerId.slice(4) : volunteerId,
      recipientRole: 'VOLUNTEER',
      requestId: request.requestId,
      assignmentId,
      message: `New delivery assigned for ${request.assistanceType}`,
    });
    logger.info('Assignment created', { assignmentId, requestId: request.requestId, volunteerId });
    return assignment;
  }

  async function updateStatus(assignmentId, status, user) {
    const assignment = await assignments.getById(assignmentId);
    if (!assignment) throw httpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    if (
      user &&
      user.role === 'VOLUNTEER' &&
      assignment.volunteerId !== user.userId &&
      assignment.volunteerId !== `vol_${user.userId}`
    ) {
      throw httpError(403, 'FORBIDDEN', 'This assignment is not yours');
    }
    const allowed = TRANSITIONS[assignment.status] || [];
    if (!allowed.includes(status)) {
      throw httpError(400, 'INVALID_TRANSITION', `Cannot transition ${assignment.status} -> ${status}`);
    }
    const history = [...(assignment.events || []), { status, at: now() }];
    const patch = { status, events: history };
    if (status === 'DELIVERED') patch.deliveredAt = now();
    const updated = await assignments.update(assignmentId, patch);

    const stockMeta = { actorId: user?.userId || 'system', requestId: assignment.requestId, assignmentId, region: assignment.dropoff?.name || '' };
    if (status === 'DELIVERED') {
      if (inventoryService) {
        await inventoryService.fulfill(assignment.ngoId, assignment.category, assignment.quantity, stockMeta).catch((err) => logger.warn('Inventory fulfill failed', { error: err.message, assignmentId }));
      }
      await requests.update(assignment.requestId, { status: 'DELIVERED' });
      await events.publishNotification({
          event: 'DELIVERY_COMPLETED',
          recipientId: assignment.volunteerId.startsWith('vol_') ? assignment.volunteerId.slice(4) : assignment.volunteerId,
          recipientRole: 'VOLUNTEER',
        requestId: assignment.requestId,
        assignmentId,
        message: 'Delivery marked complete',
      });
    } else if (status === 'IN_TRANSIT') {
      await requests.update(assignment.requestId, { status: 'IN_TRANSIT' });
    } else if (status === 'CANCELLED') {
      if (inventoryService) {
        await inventoryService.release(assignment.ngoId, assignment.category, assignment.quantity, stockMeta).catch((err) => logger.warn('Inventory release failed', { error: err.message, assignmentId }));
      }
      await requests.update(assignment.requestId, { status: 'CANCELLED' });
    }
    return updated;
  }

  async function checkExpiredAssignments() {
    const maxAgeMinutes = Number(config.unclaimedAssignmentMinutes ?? process.env.UNCLAIMED_ASSIGNMENT_MINUTES ?? 30);
    const windowMinutes = Number(config.expiredAssignmentAlertWindowMinutes ?? 60);
    const windowBucket = Math.floor(Date.now() / (Math.max(1, windowMinutes) * 60 * 1000));
    const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;
    const staged = await Promise.all(['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].map((status) => assignments.queryByStatus(status)));
    const active = staged.flat();
    const expired = active.filter((a) => {
      const since = Date.parse(a.updatedAt || a.createdAt || '');
      return Number.isFinite(since) && since <= cutoff;
    });
    for (const assignment of expired) {
      await events.publishNotification({
        event: 'EXPIRED_ASSIGNMENT',
        eventId: `EXPIRED_ASSIGNMENT:${assignment.assignmentId}:${windowBucket}`,
        recipientId: 'admins',
        recipientRole: 'ADMIN',
        requestId: assignment.requestId,
        assignmentId: assignment.assignmentId,
        status: assignment.status,
        message: `Assignment ${assignment.assignmentId} (${assignment.status}) has not progressed within ${maxAgeMinutes} minutes; escalation required`,
        windowMinutes,
      }).catch((err) => logger.warn('Expired assignment notification failed', { error: err.message }));
    }
    logger.info('Expired assignment check complete', { checked: active.length, escalated: expired.length, maxAgeMinutes });
    return { checked: active.length, escalated: expired.length, maxAgeMinutes, windowMinutes, assignments: expired };
  }

  async function proofUrl(assignmentId, user, { fileName, contentType }) {
    const assignment = await assignments.getById(assignmentId);
    if (!assignment) throw httpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    const safe = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `delivery-proofs/${assignmentId}/${Date.now()}-${safe}`;
    const command = new PutObjectCommand({
      Bucket: config.buckets.deliveryProofs,
      Key: key,
      ContentType: contentType,
    });
    const uploadUrl = await getSignedUrl(publicS3, command, { expiresIn: config.presignExpiresSec });
    await assignments.update(assignmentId, {
      proofKeys: [...(assignment.proofKeys || []), key],
    });
    return { uploadUrl, key, bucket: config.buckets.deliveryProofs, expiresIn: config.presignExpiresSec };
  }

  async function list(user, query = {}) {
    if (query.volunteerId) return assignments.queryByVolunteer(query.volunteerId);
    if (query.status) return assignments.queryByStatus(query.status);
    if (user?.role === 'VOLUNTEER') {
      return assignments.queryByVolunteer(user.userId.startsWith('vol_') ? user.userId : `vol_${user.userId}`);
    }
    return [];
  }

  async function getById(assignmentId) {
    const assignment = await assignments.getById(assignmentId);
    if (!assignment) throw httpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    return assignment;
  }

  return { create, updateStatus, proofUrl, list, getById, checkExpiredAssignments };
}
