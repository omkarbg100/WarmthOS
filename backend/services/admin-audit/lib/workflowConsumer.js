import { ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

// Consumes the workflow-events queue. The Step Functions HumanApproval state
// publishes a HUMAN_APPROVAL_REQUIRED message carrying the task token; we record
// that token on the relief request (so an admin can complete the workflow without
// ever handling the raw token) and notify the admin inbox. Other workflow events
// (e.g. REQUEST_APPROVED fan-out) are acknowledged and ignored here.
export function createWorkflowConsumer({ config, sqs, service, logger }) {
  let timer = null;
  let running = false;
  const stats = { processed: 0, failed: 0, ignored: 0 };

  async function handleMessage(message) {
    const body = JSON.parse(message.Body || '{}');
    const type = body.type || body.event;
    if (type === 'HUMAN_APPROVAL_REQUIRED' && body.requestId && body.taskToken) {
      await service.registerHumanApproval({ requestId: body.requestId, taskToken: body.taskToken, recommendation: body.recommendation, inventory: body.inventory });
      stats.processed += 1;
      return 'PROCESSED';
    }
    stats.ignored += 1;
    return 'IGNORED';
  }

  async function pollOnce() {
    if (!config.queues?.workflowEvents) return 0;
    const resp = await sqs.send(new ReceiveMessageCommand({
      QueueUrl: config.queues.workflowEvents,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 1,
      VisibilityTimeout: 30,
    }));
    const messages = resp.Messages || [];
    for (const message of messages) {
      try {
        await handleMessage(message);
        await sqs.send(new DeleteMessageCommand({ QueueUrl: config.queues.workflowEvents, ReceiptHandle: message.ReceiptHandle }));
      } catch (err) {
        stats.failed += 1;
        logger.error('Workflow event processing failed', { error: err.message, messageId: message.MessageId });
      }
    }
    return messages.length;
  }

  function start() {
    if (running || config.nodeEnv === 'test' || !config.queues?.workflowEvents) return;
    running = true;
    const loop = async () => {
      try { await pollOnce(); } catch (err) { logger.error('Workflow consumer poll error', { error: err.message }); }
      timer = setTimeout(loop, config.pollIntervalMs);
    };
    timer = setTimeout(loop, 1500);
    logger.info('Workflow-events consumer started', { queue: config.queues.workflowEvents });
  }

  function stop() { running = false; if (timer) clearTimeout(timer); }

  return { start, stop, pollOnce, handleMessage, stats };
}
