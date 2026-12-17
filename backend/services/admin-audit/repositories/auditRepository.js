import { randomUUID } from 'node:crypto';
import { PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

export function createAuditRepository({ config, ddb }) {
  const table = config.tables.auditLogs;

  async function scanAll() {
    const items = [];
    let ExclusiveStartKey;
    do {
      const { Items, LastEvaluatedKey } = await ddb.send(new ScanCommand({ TableName: table, ExclusiveStartKey }));
      items.push(...(Items || []));
      ExclusiveStartKey = LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  async function queryIndex(indexName, keyName, value) {
    const items = [];
    let ExclusiveStartKey;
    do {
      const { Items, LastEvaluatedKey } = await ddb.send(new QueryCommand({
        TableName: table,
        IndexName: indexName,
        KeyConditionExpression: '#k = :v',
        ExpressionAttributeNames: { '#k': keyName },
        ExpressionAttributeValues: { ':v': value },
        ScanIndexForward: false,
        ExclusiveStartKey,
      }));
      items.push(...(Items || []));
      ExclusiveStartKey = LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  function applyFilters(items, { action, entityType, entityId, from, to }) {
    return items.filter((item) => {
      if (action && item.action !== action) return false;
      if (entityType && item.entityType !== entityType) return false;
      if (entityId && item.entityId !== entityId) return false;
      const created = Date.parse(item.createdAt || '');
      if (from && Number.isFinite(created) && created < Date.parse(from)) return false;
      if (to && Number.isFinite(created) && created > Date.parse(to)) return false;
      return true;
    });
  }

  return {
    async log(entry) {
      const item = { auditId: `aud_${randomUUID()}`, createdAt: new Date().toISOString(), ...entry };
      await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: 'attribute_not_exists(auditId)' }));
      return item;
    },
    async list(filters = {}) {
      if (typeof filters === 'number') filters = { limit: filters };
      const { limit = 100, actorId, entityId } = filters;
      let items;
      if (actorId) items = await queryIndex('actorId-createdAt-index', 'actorId', actorId);
      else if (entityId) items = await queryIndex('entityId-createdAt-index', 'entityId', entityId);
      else items = await scanAll();
      return applyFilters(items, { ...filters, entityId: actorId || entityId ? filters.entityId : undefined })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit);
    },
    async byActor(actorId) {
      return queryIndex('actorId-createdAt-index', 'actorId', actorId);
    },
    async byEntity(entityId) {
      return queryIndex('entityId-createdAt-index', 'entityId', entityId);
    },
  };
}
