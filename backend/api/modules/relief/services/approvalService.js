import { randomUUID } from 'node:crypto';
import { httpError } from '../lib/http.js';

const APPROVABLE = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL'];

function normalizeVolunteerId(volunteerId) {
  if (!volunteerId) return volunteerId;
  return String(volunteerId).startsWith('vol_') ? String(volunteerId) : `vol_${volunteerId}`;
}

export function createApprovalService({
  repositories,
  matching,
  inventoryService,
  assignmentService,
  volunteers,
  events,
  logger,
}) {
  const { requests, recommendations } = repositories;

  async function releaseStock({ ngoId, request, actorId }) {
    await inventoryService
      .release(ngoId, request.assistanceType, request.quantity, {
        actorId,
        requestId: request.requestId,
        region: request.region,
      })
      .catch((releaseErr) => logger.warn('Approval inventory release failed', {
        error: releaseErr.message,
        requestId: request.requestId,
      }));
  }

  async function releaseVolunteer(volunteerId, reservationId) {
    if (!volunteers?.releaseReservation || !reservationId) return;
    await volunteers.releaseReservation(volunteerId, reservationId)
      .catch((releaseErr) => logger.warn('Volunteer reservation release failed', {
        error: releaseErr.message,
        volunteerId,
        reservationId,
      }));
  }

  async function approve({ requestId, ngoId, volunteerId, volunteerName, actorId }) {
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (!APPROVABLE.includes(request.status)) {
      throw httpError(409, 'INVALID_STATE', `Cannot approve request in state ${request.status}`);
    }

    const validation = await matching.validate(request, { ngoId, volunteerId });
    if (!validation.valid) {
      const err = httpError(422, 'VALIDATION_FAILED', 'Backend validation failed');
      err.details = validation.checks;
      throw err;
    }

    const reserve = await inventoryService.reserve(
      ngoId,
      request.assistanceType,
      request.quantity,
      { actorId, requestId, region: request.region },
    );
    if (!reserve.ok) {
      throw httpError(409, 'INSUFFICIENT_STOCK', 'Insufficient inventory to approve this request');
    }

    const normalizedVolunteerId = normalizeVolunteerId(volunteerId);
    const reservationId = `rsv_${randomUUID()}`;
    let volunteerReserved = false;
    try {
      if (volunteers?.reserveForRequest) {
        const reservation = await volunteers.reserveForRequest(
          normalizedVolunteerId,
          requestId,
          reservationId,
        );
        if (!reservation.ok) {
          throw httpError(409, 'VOLUNTEER_ALREADY_ASSIGNED', 'Selected volunteer is no longer available');
        }
        volunteerReserved = true;
      }
    } catch (err) {
      await releaseStock({ ngoId, request, actorId });
      throw err;
    }

    const pickup = validation.ngo
      ? {
          name: validation.ngo.name,
          latitude: validation.ngo.latitude,
          longitude: validation.ngo.longitude,
        }
      : null;

    let assignment;
    try {
      assignment = await assignmentService.create(request, {
        ngoId,
        volunteerId: normalizedVolunteerId,
        volunteerName,
        pickup,
        expectedStatuses: APPROVABLE,
        ...(volunteerReserved ? { volunteerReservationId: reservationId } : {}),
      });
    } catch (err) {
      await releaseVolunteer(normalizedVolunteerId, volunteerReserved ? reservationId : null);
      await releaseStock({ ngoId, request, actorId });
      throw err;
    }

    await requests.update(requestId, {
      aiRecommendation: {
        ...(request.aiRecommendation || {}),
        approvedBy: actorId || 'system',
        approvedNgoId: ngoId,
        approvedVolunteerId: normalizedVolunteerId,
        approvedAt: new Date().toISOString(),
      },
    }).catch((err) => logger.warn('Approval metadata update failed', { error: err.message, requestId }));

    await recommendations.updateStatus(requestId, ngoId, 'ACCEPTED').catch(() => {});

    await events.publishNotification({
      event: 'REQUEST_APPROVED',
      recipientId: request.citizenId,
      recipientRole: 'CITIZEN',
      requestId,
      message: 'Your relief request was approved',
    }).catch((err) => logger.warn('Approval notification failed', { error: err.message, requestId }));
    await events.publishWorkflowEvent({ event: 'REQUEST_APPROVED', requestId, ngoId, volunteerId: normalizedVolunteerId })
      .catch((err) => logger.warn('Approval workflow event failed', { error: err.message, requestId }));

    logger.info('Request approved', { requestId, ngoId, volunteerId: normalizedVolunteerId, actorId });
    return { assignment, validation };
  }

  async function reject({ requestId, reason, actorId }) {
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    const updated = await requests.update(requestId, {
      status: 'REJECTED',
      rejectionReason: reason || '',
      rejectedBy: actorId || 'system',
      rejectedAt: new Date().toISOString(),
    });
    await events.publishNotification({
      event: 'REQUEST_REJECTED',
      recipientId: request.citizenId,
      recipientRole: 'CITIZEN',
      requestId,
      message: `Your relief request was rejected${reason ? `: ${reason}` : ''}`,
    });
    logger.info('Request rejected', { requestId, actorId });
    return updated;
  }

  return { approve, reject };
}
