import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createAssignmentRepository({ config, ddb }) {
  const table = config.tables.assignments;

  return {
    async put(assignment) {
      await ddb.send(new PutCommand({ TableName: table, Item: assignment }));
      return assignment;
    },

    async getById(assignmentId) {
      const { Item } = await ddb.send(
        new GetCommand({ TableName: table, Key: { assignmentId } }),
      );
      return Item || null;
    },

    async update(assignmentId, patch) {
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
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
          Key: { assignmentId },
          UpdateExpression: `SET ${sets.join(', ')}, #updatedAt = :updatedAt`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes;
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

    async queryByVolunteer(volunteerId) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'volunteerId-status-index',
          KeyConditionExpression: 'volunteerId = :v',
          ExpressionAttributeValues: { ':v': volunteerId },
        }),
      );
      return Items || [];
    },

    async queryByStatus(status) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'status-createdAt-index',
          KeyConditionExpression: '#s = :s',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':s': status },
          ScanIndexForward: false,
        }),
      );
      return Items || [];
    },
  };
}
