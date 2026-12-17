import { DeleteCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
export function createIdempotencyRepository({ config, ddb }) {
  const table = config.tables.processedEvents;
  const ttlSec = Number(config.processedEventTtlSec ?? 7 * 24 * 60 * 60);
  return {
    async claim(eventId) {
      try {
        const now = new Date();
        const item = { eventId, processedAt: now.toISOString() };
        if (ttlSec > 0) item.expiresAt = Math.floor(now.getTime() / 1000) + ttlSec;
        await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: 'attribute_not_exists(eventId)' }));
        return true;
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    },
    async release(eventId) {
      await ddb.send(new DeleteCommand({ TableName: table, Key: { eventId } }));
    }
  };
}
