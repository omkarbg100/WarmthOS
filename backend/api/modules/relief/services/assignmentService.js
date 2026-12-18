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

const APPROVAL_STATES = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL'];

export function assignmentLastProgressAt(assignment) {
  const events = Array.isArray(assignment?.events) ? assignment.events : [];
  const timestamps = events
    .map((event) => Date.parse(event?.at || ''))
    .filter((value) => Number.isFinite(value));
  if (timestamps.length > 0) return Math.max(...timestamps);
  const fallback = Date.parse(assignment?.updatedAt || assignment?.createdAt || '');
  return Number.isFinite(fallback) ? fallback : null;
}

export function normalizeVolunteerId(volunteerId) {
  if (!volunteerId) return volunteerId;
  return String(volunteerId).startsWith('vol_') ? String(volunteerId) : `vol_${volunteerId}`;
}

export function createAssignmentService({ config, repositories, publicS3, events, logger, inventoryService, volunteers }) {
  const { assignments, requests } = repositories;
  const now = () => new Date().toISOString();

  function buildAssignment(request, {
    assignmentId,
    ngoId,
    volunteerId,
    volunteerName,
    pickup,
    volunteerReservationId,
  }) {
    const dropoff = {
      name: request.region,
      latitude: request.latitude,
      longitude: request.longitude,
    };
    const distanceKm = pickup ? haversineKm(pickup, dropoff) : null;
    return {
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
      ...(volunteerReservationId ? { volunteerReservationId } : {}),
      proofKeys: [],
      events: [{ status: 'ASSIGNED', at: now() }],
      createdAt: now(),
      updatedAt: now(),
    };
  }

  async function publishCreated(assignment, request, message) {
    if (!events) return;
    const recipientId = assignment.volunteerId.startsWith('vol_')
      ? assignment.volunteerId.slice(4)
      : assignment.volunteerId;
    await events.publishNotification({
      event: 'ASSIGNMENT_CREATED',
      recipientId,
      recipientRole: 'VOLUNTEER',
      requestId: request.requestId,
      assignmentId: assignment.assignmentId,
      message: message || `New delivery assigned for ${request.assistanceType}`,
    }).catch((err) => logger.warn('Assignment notification failed', {
      error: err.message,
      requestId: request.requestId,
      assignmentId: assignment.assignmentId,
    }));
  }

  async function create(request, {
    ngoId,
    volunteerId,
    volunteerName,
    pickup,
    expectedStatuses = APPROVAL_STATES,
    volunteerReservationId,
  }) {
    const assignmentId = `asg_${randomUUID()}`;
    const normalizedVolunteerId = normalizeVolunteerId(volunteerId);
    const transition = await requests.transition(request.requestId, {
      from: expectedStatuses,
      to: 'ASSIGNED',
      set: {
        assignmentId,
        ngoId,
        volunteerId: normalizedVolunteerId,
        priorityScore: request.priorityScore ?? 0,
      },
      absent: ['assignmentId'],
    });
    if (!transition.ok) {
      throw httpError(409, 'INVALID_STATE', 'Request changed state before assignment could be created');
    }

    const assignment = buildAssignment(request, {
      assignmentId,
      ngoId,
      volunteerId: normalizedVolunteerId,
      volunteerName,
      pickup,
      volunteerReservationId,
    });
    try {
      await assignments.put(assignment);
    } catch (err) {
      await requests.transition(request.requestId, {
        from: ['ASSIGNED'],
        to: request.status,
        remove: ['assignmentId', 'ngoId', 'volunteerId'],
        match: { assignmentId, volunteerId: normalizedVolunteerId },
      }).catch((rollbackErr) => logger.warn('Assignment transition rollback failed', {
        error: rollbackErr.message,
        requestId: request.requestId,
        assignmentId,
      }));
      throw err;
    }
    await publishCreated(assignment, request);
    logger.info('Assignment created', { assignmentId, requestId: request.requestId, volunteerId: normalizedVolunteerId });
    return assignment;
  }

  async function claim(request, {
    volunteerId,
    volunteerName,
    pickup,
    actorId,
    volunteerReservationId,
  }) {
    if (!request?.openToken) {
      throw httpError(409, 'INVALID_STATE', 'Request is not open for claim');
    }
    const assignmentId = `asg_${randomUUID()}`;
    const normalizedVolunteerId = normalizeVolunteerId(volunteerId);
    const claimedAt = now();
    const transition = await requests.transition(request.requestId, {
      from: ['OPEN_FOR_CLAIM'],
      to: 'ASSIGNED',
      set: {
        assignmentId,
        ngoId: request.ngoId,
        volunteerId: normalizedVolunteerId,
        claimedBy: actorId || normalizedVolunteerId,
        claimedAt,
        priorityScore: request.priorityScore ?? 0,
      },
      absent: ['assignmentId'],
      match: { openToken: request.openToken },
    });
    if (!transition.ok) {
      throw httpError(409, 'ALREADY_CLAIMED', 'This bundle has already been claimed');
    }

    const assignment = buildAssignment(request, {
      assignmentId,
      ngoId: request.ngoId,
      volunteerId: normalizedVolunteerId,
      volunteerName,
      pickup,
      volunteerReservationId,
    });
    try {
      await assignments.put(assignment);
    } catch (err) {
      await requests.transition(request.requestId, {
        from: ['ASSIGNED'],
        to: 'OPEN_FOR_CLAIM',
        remove: ['assignmentId', 'volunteerId', 'claimedBy', 'claimedAt'],
        match: { assignmentId, volunteerId: normalizedVolunteerId },
      }).catch((rollbackErr) => logger.warn('Claim rollback failed', {
        error: rollbackErr.message,
        requestId: request.requestId,
        assignmentId,
      }));
      throw err;
    }

    await publishCreated(assignment, request, `A volunteer claimed the ${request.assistanceType} bundle`);
    if (events) {
      await events.publishNotification({
        event: 'REQUEST_CLAIMED',
        recipientId: request.citizenId,
        recipientRole: 'CITIZEN',
        requestId: request.requestId,
        assignmentId,
        message: 'A volunteer claimed your relief request',
      }).catch((err) => logger.warn('Claim notification failed', { error: err.message, requestId: request.requestId }));
      if (request.ngoId) {
        await events.publishNotification({
          event: 'REQUEST_CLAIMED',
          recipientId: request.ngoId,
          recipientRole: 'NGO',
          requestId: request.requestId,
          assignmentId,
          message: `A volunteer claimed the ${request.assistanceType} bundle`,
        }).catch((err) => logger.warn('Claim notification failed', { error: err.message, requestId: request.requestId }));
      }
    }
    logger.info('Claimed open request', { assignmentId, requestId: request.requestId, ngoId: request.ngoId, volunteerId: normalizedVolunteerId });
    return assignment;
  }

  function assertAssignmentAccess(assignment, user) {
    if (!user?.role) throw httpError(403, 'FORBIDDEN', 'An authenticated actor is required');
    if (user.role === 'VOLUNTEER') {
      const ownId = normalizeVolunteerId(user.userId);
      if (assignment.volunteerId !== ownId && assignment.volunteerId !== user.userId) {
        throw httpError(403, 'FORBIDDEN', 'This assignment is not yours');
      }
      return;
    }
    if (user.role === 'NGO') {
      const scope = Array.isArray(user.ngoIds) ? user.ngoIds : [];
      if (!scope.includes(assignment.ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'This assignment is outside your NGO scope');
      }
      return;
    }
    if (user.role !== 'ADMIN') {
      throw httpError(403, 'FORBIDDEN', 'You cannot manage assignments');
    }
  }

  async function updateStatus(assignmentId, status, user) {
    const assignment = await assignments.getById(assignmentId);
    if (!assignment) throw httpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    assertAssignmentAccess(assignment, user);
    const allowed = TRANSITIONS[assignment.status] || [];
    if (!allowed.includes(status)) {
      throw httpError(400, 'INVALID_TRANSITION', `Cannot transition ${assignment.status} -> ${status}`);
    }
    const history = [...(assignment.events || []), { status, at: now() }];
    const patch = { status, events: history };
    if (status === 'DELIVERED') patch.deliveredAt = now();
    const updated = await assignments.update(assignmentId, patch);
    if (['DELIVERED', 'CANCELLED'].includes(status)) {
      await releaseVolunteerReservation(assignment);
    }

    const stockMeta = { actorId: user?.userId || 'system', requestId: assignment.requestId, assignmentId, region: assignment.dropoff?.name || '' };
    if (status === 'DELIVERED') {
      if (inventoryService) {
        await inventoryService.fulfill(assignment.ngoId, assignment.category, assignment.quantity, stockMeta).catch((err) => logger.warn('Inventory fulfill failed', { error: err.message, assignmentId }));
      }
      await requests.update(assignment.requestId, { status: 'DELIVERED' });
      if (events) {
        await events.publishNotification({
          event: 'DELIVERY_COMPLETED',
          recipientId: assignment.volunteerId.startsWith('vol_') ? assignment.volunteerId.slice(4) : assignment.volunteerId,
          recipientRole: 'VOLUNTEER',
          requestId: assignment.requestId,
          assignmentId,
          message: 'Delivery marked complete',
        }).catch((err) => logger.warn('Delivery notification failed', { error: err.message, assignmentId }));
      }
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

  async function releaseVolunteerReservation(assignment) {
    if (!volunteers?.releaseReservation || !assignment?.volunteerReservationId) return;
    await volunteers.releaseReservation(assignment.volunteerId, assignment.volunteerReservationId)
      .catch((err) => logger.warn('Volunteer reservation release failed', {
        error: err.message,
        assignmentId: assignment.assignmentId,
        volunteerId: assignment.volunteerId,
      }));
  }

  async function checkExpiredAssignments() {
    const maxAgeMinutes = Number(config.unclaimedAssignmentMinutes ?? process.env.UNCLAIMED_ASSIGNMENT_MINUTES ?? 30);
    const windowMinutes = Number(config.expiredAssignmentAlertWindowMinutes ?? 60);
    const windowBucket = Math.floor(Date.now() / (Math.max(1, windowMinutes) * 60 * 1000));
    const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;
    const staged = await Promise.all(['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].map((status) => assignments.queryByStatus(status)));
    const active = staged.flat();
    const expired = active.filter((a) => {
      const since = assignmentLastProgressAt(a);
      return since !== null && since <= cutoff;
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
    assertAssignmentAccess(assignment, user);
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

  async function scanAssignments() {
    if (typeof assignments.scanAll === 'function') return assignments.scanAll();
    const groups = await Promise.all(['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'].map((s) => assignments.queryByStatus(s)));
    return groups.flat();
  }

  async function list(user, query = {}) {
    let rows;
    if (user?.role === 'VOLUNTEER') {
      const ownId = normalizeVolunteerId(user.userId);
      if (query.volunteerId && normalizeVolunteerId(query.volunteerId) !== ownId) {
        throw httpError(403, 'FORBIDDEN', 'You can only view your own assignments');
      }
      rows = await assignments.queryByVolunteer(ownId);
    } else if (user?.role === 'ADMIN') {
      if (query.volunteerId) {
        rows = await assignments.queryByVolunteer(normalizeVolunteerId(query.volunteerId));
      } else if (query.status) {
        rows = await assignments.queryByStatus(query.status);
      } else {
        rows = await scanAssignments();
      }
    } else if (user?.role === 'NGO') {
      const scope = Array.isArray(user.ngoIds) ? user.ngoIds : [];
      if (query.ngoId && !scope.includes(query.ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this scope');
      }
      rows = (await scanAssignments()).filter((assignment) => (
        scope.includes(assignment.ngoId) && (!query.ngoId || assignment.ngoId === query.ngoId)
      ));
    } else {
      throw httpError(403, 'FORBIDDEN', 'Assignments are not available for this role');
    }
    if (query.status) rows = rows.filter((assignment) => assignment.status === query.status);
    if (query.region) rows = rows.filter((assignment) => (assignment.dropoff?.name || '') === query.region);
    if (query.category) rows = rows.filter((assignment) => assignment.category === query.category);
    return [...rows].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  async function getById(assignmentId, user = null) {
    const assignment = await assignments.getById(assignmentId);
    if (!assignment) throw httpError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');
    if (user) {
      if (user.role === 'VOLUNTEER' && assignment.volunteerId !== normalizeVolunteerId(user.userId)) {
        throw httpError(403, 'FORBIDDEN', 'This assignment is not yours');
      }
      if (user.role === 'NGO' && !(Array.isArray(user.ngoIds) ? user.ngoIds : []).includes(assignment.ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'This assignment is outside your NGO scope');
      }
      if (!['ADMIN', 'NGO', 'VOLUNTEER'].includes(user.role)) {
        throw httpError(403, 'FORBIDDEN', 'You cannot view assignments');
      }
    }
    return assignment;
  }

  return { create, claim, updateStatus, proofUrl, list, getById, checkExpiredAssignments };
}
