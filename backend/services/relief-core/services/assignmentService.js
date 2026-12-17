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

export function createAssignmentService({ config, repositories, publicS3, events, logger }) {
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
      recipientId: volunteerId,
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
    const events = [...(assignment.events || []), { status, at: now() }];
    const patch = { status, events };
    if (status === 'DELIVERED') patch.deliveredAt = now();
    const updated = await assignments.update(assignmentId, patch);

    if (status === 'DELIVERED') {
      await requests.update(assignment.requestId, { status: 'DELIVERED' });
      await events.publishNotification({
        event: 'DELIVERY_COMPLETED',
        recipientId: assignment.volunteerId,
        recipientRole: 'VOLUNTEER',
        requestId: assignment.requestId,
        assignmentId,
        message: 'Delivery marked complete',
      });
    } else if (status === 'IN_TRANSIT') {
      await requests.update(assignment.requestId, { status: 'IN_TRANSIT' });
    }
    return updated;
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

  return { create, updateStatus, proofUrl, list, getById };
}
