import { SendMessageCommand } from '@aws-sdk/client-sqs';

export function createEventPublisher({ config, sqs, logger }) {
  async function send(queueUrl, body) {
    if (!queueUrl) {
      logger.warn('Queue URL not configured; skipping event', { type: body.type });
      return false;
    }
    await sqs.send(new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify(body) }));
    return true;
  }

  return {
    publishAiAnalysis: (body) => send(config.queues.aiAnalysis, { type: 'AI_ANALYSIS_REQUESTED', ...body }),
    publishNotification: (body) => send(config.queues.notifications, { type: 'NOTIFICATION', ...body }),
    publishWorkflowEvent: (body) => send(config.queues.workflowEvents, { type: 'WORKFLOW_EVENT', ...body }),
  };
}
