import { httpError } from '../lib/http.js';

export function createRecommendationService({ repositories, events, logger, serviceClient }) {
  const { requests, recommendations } = repositories;

  async function apply(input) {
    const request = await requests.getById(input.requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');

    const summary = {
      status: 'PENDING_APPROVAL',
      assistanceType: input.assistanceType,
      urgency: input.urgency,
      priorityScore: input.priorityScore,
      reasoning: input.reasoning || '',
      candidateVolunteers: input.candidateVolunteers || [],
      rankedNgoIds: (input.rankedNgos || []).map((n) => n.ngoId),
      model: input.model || '',
      analyzedAt: new Date().toISOString(),
    };

    await recommendations.putForRequest(input.requestId, input.rankedNgos || [], summary);

    const updated = await requests.update(input.requestId, {
      status: 'PENDING_APPROVAL',
      assistanceType: input.assistanceType,
      urgency: input.urgency,
      priorityScore: input.priorityScore,
      aiRecommendation: summary,
    });

    await events.publishNotification({
      event: 'AI_ANALYSIS_COMPLETED',
      recipientId: request.citizenId,
      recipientRole: 'CITIZEN',
      requestId: input.requestId,
      message: 'AI analysis completed; awaiting approval',
    });

    for (const ngo of input.rankedNgos || []) {
      let recipientId = ngo.ngoId;
      if (serviceClient) {
        try {
          const ngoProfile = await serviceClient.getNgo(ngo.ngoId);
          recipientId = ngoProfile?.ownerUserId || recipientId;
        } catch { /* NGO profile unavailable; keep NGO scope recipient */ }
      }
      await events.publishNotification({
        event: 'NGO_RECOMMENDATION',
        recipientId,
        recipientRole: 'NGO',
        requestId: input.requestId,
        message: 'A relief request needs your review',
      });
    }

    logger.info('Recommendation stored', {
      requestId: input.requestId,
      ranked: (input.rankedNgos || []).length,
      priorityScore: input.priorityScore,
    });
    return updated;
  }

  async function listByRequest(requestId) {
    return recommendations.getByRequest(requestId);
  }

  async function listByNgo(ngoId, status = 'PENDING_APPROVAL') {
    return recommendations.listByNgoStatus(ngoId, status);
  }

  return { apply, listByRequest, listByNgo };
}
