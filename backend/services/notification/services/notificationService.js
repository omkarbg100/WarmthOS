import { ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

export const NOTIFICATION_CHANNELS = ['inApp'];

const ALL_CHANNELS = { inApp: true };
const NO_CHANNELS = { inApp: false };
const CHANNEL_ALIASES = { in_app: 'inApp', 'in-app': 'inApp', inapp: 'inApp' };

function eventName(body) {
  return body?.event || body?.type || 'EVENT';
}

function channelName(value) {
  return CHANNEL_ALIASES[value] || value;
}

function routeChannels(route) {
  if (route === undefined || route === true) return { ...ALL_CHANNELS };
  if (route === false || route === null) return { ...NO_CHANNELS };
  if (typeof route === 'string') {
    const requested = { ...NO_CHANNELS };
    const key = channelName(route);
    if (key in requested) requested[key] = true;
    return requested;
  }
  if (Array.isArray(route)) {
    const requested = { ...NO_CHANNELS };
    for (const channel of route) {
      const key = channelName(channel);
      if (key in requested) requested[key] = true;
    }
    return requested;
  }
  if (typeof route === 'object') {
    return { inApp: route.inApp !== false };
  }
  return { ...ALL_CHANNELS };
}

function eventRouteChannels(event, routing = {}) {
  if (!routing || typeof routing !== 'object') return { ...ALL_CHANNELS };
  const route = routing[event] ?? routing.DEFAULT ?? routing['*'] ?? routing.default;
  return routeChannels(route);
}

export function resolveNotificationChannels(event, preferences = {}, routing = {}) {
  const inAppPreference = preferences.inApp !== false && preferences.in_app !== false;
  const requested = eventRouteChannels(event, routing);
  return { inApp: requested.inApp && inAppPreference };
}

export function createNotificationService({ config, ddb, sqs, notificationRepo, idempotencyRepo, logger }) {
  let timer = null;
  let running = false;

  async function recipientPreferences(recipientId) {
    if (!recipientId || typeof notificationRepo.getPreferences !== 'function') return {};
    try {
      return (await notificationRepo.getPreferences(recipientId)) || {};
    } catch (err) {
      logger.warn('Preference lookup failed; using defaults', { error: err.message, recipientId });
      return {};
    }
  }

  async function handleMessage(body, messageId) {
    const safeBody = body || {};
    const name = eventName(safeBody);
    const recipientId = safeBody.recipientId || 'broadcast';
    const eventId = safeBody.eventId
      || safeBody.idempotencyKey
      || (safeBody.requestId && `${name}:${safeBody.requestId}:${recipientId}`)
      || messageId;
    let claimed = false;

    try {
      const canClaim = await idempotencyRepo.claim(eventId);
      if (!canClaim) { logger.info('Duplicate event ignored', { eventId }); return 'DUPLICATE'; }
      claimed = true;

      const preferences = await recipientPreferences(recipientId);
      const channels = resolveNotificationChannels(name, preferences, config.eventRouting || config.notificationEventRouting || {});
      const enabledChannels = NOTIFICATION_CHANNELS.filter((channel) => channels[channel]);

      if (channels.inApp) {
        await notificationRepo.create({
          recipientId,
          recipientRole: safeBody.recipientRole || 'SYSTEM',
          event: name,
          title: safeBody.title || safeBody.event || safeBody.type || 'WarmthOS update',
          message: safeBody.message || JSON.stringify(safeBody),
          requestId: safeBody.requestId || null,
          assignmentId: safeBody.assignmentId || null,
          channel: 'IN_APP',
          channels: enabledChannels,
        });
      }
      logger.info('Notification processed', { eventId, recipientId, event: name, channels: enabledChannels });
      return 'OK';
    } catch (err) {
      if (claimed && typeof idempotencyRepo.release === 'function') {
        try { await idempotencyRepo.release(eventId); } catch (releaseErr) { logger.warn('Idempotency release failed', { error: releaseErr.message, eventId }); }
      }
      throw err;
    }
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
    const current = await recipientPreferences(userId);
    const safe = {
      inApp: typeof preferences.inApp === 'boolean' ? preferences.inApp : current.inApp !== false,
    };
    if (typeof notificationRepo.setPreferences === 'function') return notificationRepo.setPreferences(userId, safe);
    return safe;
  }

  async function list(userId, extraRecipientIds = [], limit = 50) {
    const ids = [...new Set([userId, ...extraRecipientIds].filter(Boolean))];
    const pages = await Promise.all(ids.map((id) => notificationRepo.listForRecipient(id, limit)));
    return pages.flat().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, limit);
  }

  return { handleMessage, pollOnce, start, stop, list, markRead: (userId, id)=>notificationRepo.markRead(userId,id), setPreferences };
}
