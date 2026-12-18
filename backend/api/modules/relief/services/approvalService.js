import { httpError } from '../lib/http.js';

const APPROVABLE = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL'];

export function createApprovalService({
  repositories,
  matching,
  inventoryService,
  assignmentService,
  events,
  logger,
}) {
  const { requests, recommendations } = repositories;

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

    const pickup = validation.ngo
      ? {
          name: validation.ngo.name,
          latitude: validation.ngo.latitude,
          longitude: validation.ngo.longitude,
        }
      : null;

    const stockMeta = { actorId, requestId, region: request.region };
    let assignment;
    try {
      assignment = await assignmentService.create(request, {
        ngoId,
        volunteerId,
        volunteerName,
        pickup,
        expectedStatuses: APPROVABLE,
      });
    } catch (err) {
      await inventoryService
        .release(ngoId, request.assistanceType, request.quantity, stockMeta)
        .catch((releaseErr) => logger.warn('Approval inventory release failed', {
          error: releaseErr.message,
          requestId,
        }));
      throw err;
    }

    await requests.update(requestId, {
      aiRecommendation: {
        ...(request.aiRecommendation || {}),
        approvedBy: actorId || 'system',
        approvedNgoId: ngoId,
        approvedVolunteerId: volunteerId,
        approvedAt: new Date().toISOString(),
      },
    });

    await recommendations.updateStatus(requestId, ngoId, 'ACCEPTED').catch(() => {});

    await events.publishNotification({
      event: 'REQUEST_APPROVED',
      recipientId: request.citizenId,
      recipientRole: 'CITIZEN',
      requestId,
      message: 'Your relief request was approved',
    });
    await events.publishWorkflowEvent({ event: 'REQUEST_APPROVED', requestId, ngoId, volunteerId });

    logger.info('Request approved', { requestId, ngoId, volunteerId, actorId });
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
