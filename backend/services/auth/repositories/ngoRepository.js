import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createNgoRepository({ config, ddb }) {
  const table = config.tables.ngos;

  return {
    async getById(ngoId) {
      if (!ngoId) return null;
      const { Item } = await ddb.send(new GetCommand({ TableName: table, Key: { ngoId } }));
      return Item || null;
    },

    async put(ngo) {
      await ddb.send(new PutCommand({ TableName: table, Item: ngo }));
      return ngo;
    },

    async update(ngoId, patch) {
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
      if (entries.length === 0) return this.getById(ngoId);
      const names = {};
      const values = {};
      const sets = entries.map(([key], i) => {
        names[`#f${i}`] = key;
        values[`:v${i}`] = entries[i][1];
        return `#f${i} = :v${i}`;
      });
      names['#updatedAt'] = 'updatedAt';
      values[':updatedAt'] = new Date().toISOString();
      const { Attributes } = await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { ngoId },
          UpdateExpression: `SET ${sets.join(', ')}, #updatedAt = :updatedAt`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes || null;
    },

    async listByStatus(status) {
      if (!status) {
        const { Items } = await ddb.send(new ScanCommand({ TableName: table }));
        return Items || [];
      }
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'region-status-index',
          KeyConditionExpression: 'verificationStatus = :s',
          ExpressionAttributeValues: { ':s': status },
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
  };
}
