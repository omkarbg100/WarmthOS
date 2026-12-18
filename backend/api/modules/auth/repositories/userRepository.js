import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createUserRepository({ config, ddb }) {
  const table = config.tables.users;

  return {
    async getById(userId) {
      if (!userId) return null;
      const { Item } = await ddb.send(new GetCommand({ TableName: table, Key: { userId } }));
      return Item || null;
    },

    async getByEmail(email) {
      if (!email) return null;
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'email-index',
          KeyConditionExpression: 'email = :email',
          ExpressionAttributeValues: { ':email': email.toLowerCase() },
          Limit: 1,
        }),
      );
      return Items?.[0] || null;
    },

    async put(user) {
      await ddb.send(new PutCommand({ TableName: table, Item: user }));
      return user;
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

    async update(userId, patch) {
      const effectivePatch = { ...patch };
      if (patch.preferences && typeof patch.preferences === 'object' && !Array.isArray(patch.preferences)) {
        const current = await this.getById(userId);
        effectivePatch.preferences = { ...(current?.preferences || {}), ...patch.preferences };
      }
      const entries = Object.entries(effectivePatch).filter(([, v]) => v !== undefined);
      if (entries.length === 0) return this.getById(userId);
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
          Key: { userId },
          UpdateExpression: `SET ${sets.join(', ')}, #updatedAt = :updatedAt`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes || null;
    },
  };
}
