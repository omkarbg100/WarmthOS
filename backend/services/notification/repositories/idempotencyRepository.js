import { DeleteCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
export function createIdempotencyRepository({ config, ddb }) {
  const table = config.tables.processedEvents;
  return {
    async claim(eventId) {
      try {
        await ddb.send(new PutCommand({ TableName: table, Item: { eventId, processedAt: new Date().toISOString() }, ConditionExpression: 'attribute_not_exists(eventId)' }));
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
