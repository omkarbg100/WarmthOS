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

    async transition(requestId, { from = [], to, set = {}, remove = [], absent = [], match = {} } = {}) {
      if (!requestId || !to) throw new Error('requestId and target status are required');
      const fromStatuses = Array.isArray(from) ? from : [from];
      const names = {};
      const values = {};
      let index = 0;
      const nameFor = (key) => {
        const existing = Object.keys(names).find((token) => names[token] === key);
        if (existing) return existing;
        const token = `#t${index++}`;
        names[token] = key;
        return token;
      };
      const valueFor = (value) => {
        const token = `:v${index++}`;
        values[token] = value;
        return token;
      };

      const statusName = nameFor('status');
      const setParts = [`${statusName} = ${valueFor(to)}`];
      const setKeys = new Set(['status', 'updatedAt']);
      for (const [key, value] of Object.entries(set)) {
        if (setKeys.has(key) || value === undefined) continue;
        setKeys.add(key);
        setParts.push(`${nameFor(key)} = ${valueFor(value)}`);
      }
      const updatedName = nameFor('updatedAt');
      setParts.push(`${updatedName} = ${valueFor(new Date().toISOString())}`);

      const removeParts = [];
      for (const key of new Set(remove)) {
        if (setKeys.has(key) || !key) continue;
        removeParts.push(nameFor(key));
      }

      const conditions = [];
      if (fromStatuses.length > 0) {
        conditions.push(`${statusName} IN (${fromStatuses.map((status) => valueFor(status)).join(', ')})`);
      }
      for (const key of new Set(absent)) {
        if (!key) continue;
        conditions.push(`attribute_not_exists(${nameFor(key)})`);
      }
      for (const [key, expected] of Object.entries(match)) {
        if (expected === undefined) continue;
        conditions.push(`${nameFor(key)} = ${valueFor(expected)}`);
      }

      const expression = `SET ${setParts.join(', ')}${removeParts.length ? ` REMOVE ${removeParts.join(', ')}` : ''}`;
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { requestId },
            UpdateExpression: expression,
            ...(conditions.length ? { ConditionExpression: conditions.join(' AND ') } : {}),
            ExpressionAttributeNames: names,
            ExpressionAttributeValues: values,
            ReturnValues: 'ALL_NEW',
          }),
        );
        return { ok: true, item: Attributes || null };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return { ok: false, item: null };
        throw err;
      }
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
