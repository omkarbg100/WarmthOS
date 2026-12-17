import { PublishCommand } from '@aws-sdk/client-sns';
import { ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

export function createNotificationService({ config, ddb, sqs, sns, notificationRepo, idempotencyRepo, logger }) {
  let timer = null;
  let running = false;

  async function handleMessage(body, messageId) {
    const eventId = body.eventId || body.requestId && `${body.event}:${body.requestId}:${body.recipientId||'all'}` || messageId;
    const claimed = await idempotencyRepo.claim(eventId);
    if (!claimed) { logger.info('Duplicate event ignored', { eventId }); return 'DUPLICATE'; }

    const recipientId = body.recipientId || 'broadcast';
    const record = await notificationRepo.create({
      recipientId,
      recipientRole: body.recipientRole || 'SYSTEM',
      event: body.event || body.type || 'EVENT',
      title: body.title || body.event || 'WarmthOS update',
      message: body.message || JSON.stringify(body),
      requestId: body.requestId || null,
      assignmentId: body.assignmentId || null,
      channel: 'IN_APP',
    });

    if (config.snsTopicArn) {
      try {
        await sns.send(new PublishCommand({ TopicArn: config.snsTopicArn, Subject: (body.event || 'WarmthOS').slice(0,100), Message: JSON.stringify({ ...body, notificationId: record.notificationId }) }));
      } catch (err) {
        logger.warn('SNS publish failed (notification still stored)', { error: err.message, eventId });
      }
    }
    logger.info('Notification processed', { eventId, recipientId, event: body.event });
    return 'OK';
  }

  async function pollOnce() {
    if (!config.queues.notifications) return 0;
    const resp = await sqs.send(new ReceiveMessageCommand({ QueueUrl: config.queues.notifications, MaxNumberOfMessages: 10, WaitTimeSeconds: 1, VisibilityTimeout: 30 }));
    const messages = resp.Messages || [];
    for (const m of messages) {
      try {
        const body = JSON.parse(m.Body || '{}');
        await handleMessage(body, m.MessageId);
        await sqs.send(new DeleteMessageCommand({ QueueUrl: config.queues.notifications, ReceiptHandle: m.ReceiptHandle }));
      } catch (err) {
        logger.error('Notification message processing failed', { error: err.message, messageId: m.MessageId });
      }
    }
    return messages.length;
  }

  function start() {
    if (running || config.nodeEnv === 'test') return;
    running = true;
    const loop = async () => {
      try { await pollOnce(); } catch (err) { logger.error('Poll error', { error: err.message }); }
      timer = setTimeout(loop, config.pollIntervalMs);
    };
    timer = setTimeout(loop, 1000);
    logger.info('Notification SQS poller started');
  }
  function stop() { running = false; if (timer) clearTimeout(timer); }

  async function setPreferences(userId, preferences) {
    const safe = {
      email: preferences.email !== false,
      sms: preferences.sms === true,
      inApp: preferences.inApp !== false,
    };
    return notificationRepo.setPreferences(userId, safe);
  }

  async function list(userId, extraRecipientIds = []) {
    const ids = [...new Set([userId, ...extraRecipientIds].filter(Boolean))];
    const pages = await Promise.all(ids.map((id) => notificationRepo.listForRecipient(id)));
    return pages.flat().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  return { handleMessage, pollOnce, start, stop, list, markRead: (userId, id)=>notificationRepo.markRead(userId,id), setPreferences };
}
