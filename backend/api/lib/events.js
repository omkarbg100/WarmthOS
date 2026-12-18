import { randomUUID } from 'node:crypto';

export function createEventPublisher({ config, logger, notificationService, getRecommendationService }) {
  let recommendationService = null;

  function setRecommendationService(service) {
    recommendationService = service;
  }

  async function publishNotification(body) {
    await notificationService.handleMessage({ type: 'NOTIFICATION', ...body }, `evt_${randomUUID()}`);
    return true;
  }

  async function triggerAiAnalysis(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(`${String(config.aiServiceUrl).replace(/\/$/, '')}/api/ai/analyze-request`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': config.internalServiceSecret,
          'x-correlation-id': body.correlationId || `ai_${randomUUID()}`,
        },
        body: JSON.stringify({ requestId: body.requestId }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`AI service returned ${response.status}${detail ? `: ${detail}` : ''}`);
      }
      const recommendation = await response.json();
      const service = typeof getRecommendationService === 'function'
        ? getRecommendationService()
        : recommendationService;
      if (!service) throw new Error('Recommendation service is not ready');
      await service.apply({ ...recommendation, requestId: body.requestId });
      logger.info('AI analysis applied', { requestId: body.requestId, model: recommendation.model });
    } finally {
      clearTimeout(timer);
    }
  }

  async function publishAiAnalysis(body) {
    if (!body?.requestId) return false;
    void triggerAiAnalysis(body).catch((err) => {
      logger.error('AI analysis failed', { error: err.message, requestId: body.requestId });
    });
    return true;
  }

  return {
    publishNotification,
    publishAiAnalysis,
    publishWorkflowEvent: async () => false,
    setRecommendationService,
  };
}
