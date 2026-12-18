import { randomUUID } from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
export function createNotificationRepository({ config, ddb }) {
  const table = config.tables.notifications;
  const usersTable = config.tables.users || 'warmthos-users';
  return {
    async create(item) {
      const record = { notificationId: `ntf_${randomUUID()}`, read: false, createdAt: new Date().toISOString(), ...item };
      await ddb.send(new PutCommand({ TableName: table, Item: record }));
      return record;
    },
    async listForRecipient(recipientId, limit=50) {
      const items = [];
      let ExclusiveStartKey;
      do {
        const { Items, LastEvaluatedKey } = await ddb.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'recipientId = :r', ExpressionAttributeValues: { ':r': recipientId }, ExclusiveStartKey }));
        items.push(...(Items || []));
        ExclusiveStartKey = LastEvaluatedKey;
      } while (ExclusiveStartKey);
      items.sort((a,b)=>String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return items.slice(0, limit);
    },
    async markRead(recipientId, notificationId) {
      const { Attributes } = await ddb.send(new UpdateCommand({ TableName: table, Key: { recipientId, notificationId }, UpdateExpression: 'SET #r = :t, readAt = :now', ExpressionAttributeNames: { '#r':'read' }, ExpressionAttributeValues: { ':t': true, ':now': new Date().toISOString() }, ReturnValues:'ALL_NEW' }));
      return Attributes;
    },
    async getPreferences(recipientId) {
      const { Item } = await ddb.send(new GetCommand({ TableName: usersTable, Key: { userId: recipientId }, ProjectionExpression: 'preferences' }));
      return Item?.preferences || {};
    },
    async setPreferences(recipientId, preferences) {
      const { Item } = await ddb.send(new GetCommand({ TableName: usersTable, Key: { userId: recipientId }, ProjectionExpression: 'preferences' }));
      const current = Item?.preferences || {};
      const merged = { ...current, ...preferences };
      const { Attributes } = await ddb.send(new UpdateCommand({ TableName: usersTable, Key: { userId: recipientId }, UpdateExpression: 'SET preferences = :p, updatedAt = :now', ExpressionAttributeValues: { ':p': merged, ':now': new Date().toISOString() }, ReturnValues:'ALL_NEW' }));
      return Attributes?.preferences || merged;
    }
  };
}
