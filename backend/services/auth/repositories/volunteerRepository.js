import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createVolunteerRepository({ config, ddb }) {
  const table = config.tables.volunteers;

  return {
    async getById(volunteerId) {
      if (!volunteerId) return null;
      const { Item } = await ddb.send(new GetCommand({ TableName: table, Key: { volunteerId } }));
      return Item || null;
    },

    async put(volunteer) {
      await ddb.send(new PutCommand({ TableName: table, Item: volunteer }));
      return volunteer;
    },

    async update(volunteerId, patch) {
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
      if (entries.length === 0) return this.getById(volunteerId);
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
          Key: { volunteerId },
          UpdateExpression: `SET ${sets.join(', ')}, #updatedAt = :updatedAt`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes || null;
    },

    async listByRegionAvailability(region, availability = 'AVAILABLE') {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'region-availability-index',
          KeyConditionExpression: '#region = :r AND #availability = :a',
          ExpressionAttributeNames: { '#region': 'region', '#availability': 'availability' },
          ExpressionAttributeValues: { ':r': region, ':a': availability },
        }),
      );
      return Items || [];
    },
  };
}
