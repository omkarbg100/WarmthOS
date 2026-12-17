import { randomUUID } from 'node:crypto';
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

export function createInventoryRepository({ config, ddb }) {
  const table = config.tables.inventory;
  const historyTable = config.tables.inventoryHistory;

  async function addHistory(entry) {
    const item = { historyId: `hist_${randomUUID()}`, createdAt: new Date().toISOString(), ...entry };
    await ddb.send(new PutCommand({ TableName: historyTable, Item: item }));
    return item;
  }

  return {
    async get(ngoId, category) {
      const { Item } = await ddb.send(
        new GetCommand({ TableName: table, Key: { ngoId, category } }),
      );
      return Item || null;
    },

    async put(item) {
      const now = new Date().toISOString();
      const record = {
        ngoId: item.ngoId,
        category: item.category,
        region: item.region || '',
        availableQuantity: item.availableQuantity ?? 0,
        reservedQuantity: item.reservedQuantity ?? 0,
        updatedAt: now,
        createdAt: item.createdAt || now,
      };
      await ddb.send(new PutCommand({ TableName: table, Item: record }));
      return record;
    },

    async listByNgo(ngoId) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'ngoId = :n',
          ExpressionAttributeValues: { ':n': ngoId },
        }),
      );
      return Items || [];
    },

    async scanAll() {
      const items = [];
      let ExclusiveStartKey;
      do {
        const { Items, LastEvaluatedKey } = await ddb.send(
          new ScanCommand({ TableName: table, ExclusiveStartKey }),
        );
        items.push(...(Items || []));
        ExclusiveStartKey = LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items;
    },

    async reserve(ngoId, category, quantity, meta = {}) {
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { ngoId, category },
            UpdateExpression:
              'SET availableQuantity = availableQuantity - :q, reservedQuantity = if_not_exists(reservedQuantity, :zero) + :q, updatedAt = :now',
            ConditionExpression: 'attribute_exists(ngoId) AND availableQuantity >= :q',
            ExpressionAttributeValues: { ':q': quantity, ':zero': 0, ':now': new Date().toISOString() },
            ReturnValues: 'ALL_NEW',
          }),
        );
        await addHistory({ ngoId, category, action: 'RESERVE', quantity, ...meta });
        return { ok: true, item: Attributes };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return { ok: false, reason: 'INSUFFICIENT_STOCK' };
        throw err;
      }
    },

    async release(ngoId, category, quantity, meta = {}) {
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { ngoId, category },
            UpdateExpression:
              'SET availableQuantity = availableQuantity + :q, reservedQuantity = reservedQuantity - :q, updatedAt = :now',
            ConditionExpression: 'reservedQuantity >= :q',
            ExpressionAttributeValues: { ':q': quantity, ':now': new Date().toISOString() },
            ReturnValues: 'ALL_NEW',
          }),
        );
        await addHistory({ ngoId, category, action: 'RELEASE', quantity, ...meta });
        return { ok: true, item: Attributes };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return { ok: false, reason: 'NOTHING_RESERVED' };
        throw err;
      }
    },

    async fulfill(ngoId, category, quantity, meta = {}) {
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { ngoId, category },
            UpdateExpression:
              'SET reservedQuantity = reservedQuantity - :q, updatedAt = :now',
            ConditionExpression: 'reservedQuantity >= :q',
            ExpressionAttributeValues: { ':q': quantity, ':now': new Date().toISOString() },
            ReturnValues: 'ALL_NEW',
          }),
        );
        await addHistory({ ngoId, category, action: 'FULFILL', quantity, ...meta });
        return { ok: true, item: Attributes };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return { ok: false, reason: 'NOTHING_RESERVED' };
        throw err;
      }
    },

    addHistory,
  };
}
