import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createRequestRepository({ config, ddb }) {
  const table = config.tables.requests;

  return {
    async put(request) {
      await ddb.send(new PutCommand({ TableName: table, Item: request }));
      return request;
    },

    async getById(requestId) {
      if (!requestId) return null;
      const { Item } = await ddb.send(new GetCommand({ TableName: table, Key: { requestId } }));
      return Item || null;
    },

    async update(requestId, patch) {
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
      if (entries.length === 0) return this.getById(requestId);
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
          Key: { requestId },
          UpdateExpression: `SET ${sets.join(', ')}, #updatedAt = :updatedAt`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes || null;
    },

    async queryByCitizen(citizenId) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'citizenId-createdAt-index',
          KeyConditionExpression: 'citizenId = :c',
          ExpressionAttributeValues: { ':c': citizenId },
          ScanIndexForward: false,
        }),
      );
      return Items || [];
    },

    async queryByStatus(status) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'status-priority-index',
          KeyConditionExpression: '#s = :s',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':s': status },
          ScanIndexForward: false,
        }),
      );
      return Items || [];
    },

    async queryByRegionStatus(region, status) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'region-status-index',
          KeyConditionExpression: 'region = :r AND #s = :s',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':r': region, ':s': status },
        }),
      );
      return Items || [];
    },
  };
}
