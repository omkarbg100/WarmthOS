import { randomUUID } from 'node:crypto';
import { PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
export function createAuditRepository({ config, ddb }) {
  const table = config.tables.auditLogs;
  return {
    async log(entry) {
      const item = { auditId: `aud_${randomUUID()}`, createdAt: new Date().toISOString(), ...entry };
      await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: 'attribute_not_exists(auditId)' }));
      return item;
    },
    async list(limit = 100) {
      const items = [];
      let ExclusiveStartKey;
      do {
        const { Items, LastEvaluatedKey } = await ddb.send(new ScanCommand({ TableName: table, ExclusiveStartKey }));
        items.push(...(Items || []));
        ExclusiveStartKey = LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,limit);
    },
    async byActor(actorId) {
      const { Items } = await ddb.send(new QueryCommand({ TableName: table, IndexName: 'actorId-createdAt-index', KeyConditionExpression: 'actorId = :a', ExpressionAttributeValues: { ':a': actorId }, ScanIndexForward:false }));
      return Items || [];
    }
  };
}
