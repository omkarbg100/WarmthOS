import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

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

    async reserveForRequest(volunteerId, requestId, reservationId) {
      if (!volunteerId || !requestId || !reservationId) {
        throw new Error('volunteerId, requestId, and reservationId are required');
      }
      const now = new Date().toISOString();
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { volunteerId },
            UpdateExpression:
              'SET #reservedForRequestId = :requestId, #reservationId = :reservationId, #reservedAt = :now, #updatedAt = :now',
            ConditionExpression: '#availability = :available AND attribute_not_exists(#reservedForRequestId)',
            ExpressionAttributeNames: {
              '#availability': 'availability',
              '#reservedForRequestId': 'reservedForRequestId',
              '#reservationId': 'reservationId',
              '#reservedAt': 'reservedAt',
              '#updatedAt': 'updatedAt',
            },
            ExpressionAttributeValues: {
              ':available': 'AVAILABLE',
              ':requestId': requestId,
              ':reservationId': reservationId,
              ':now': now,
            },
            ReturnValues: 'ALL_NEW',
          }),
        );
        return { ok: true, volunteer: Attributes || null };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') {
          return { ok: false, volunteer: null };
        }
        throw err;
      }
    },

    async releaseReservation(volunteerId, reservationId) {
      if (!volunteerId || !reservationId) return { ok: false, volunteer: null };
      try {
        const { Attributes } = await ddb.send(
          new UpdateCommand({
            TableName: table,
            Key: { volunteerId },
            UpdateExpression:
              'SET #updatedAt = :now REMOVE #reservedForRequestId, #reservationId, #reservedAt',
            ConditionExpression: '#reservationId = :reservationId',
            ExpressionAttributeNames: {
              '#reservedForRequestId': 'reservedForRequestId',
              '#reservationId': 'reservationId',
              '#reservedAt': 'reservedAt',
              '#updatedAt': 'updatedAt',
            },
            ExpressionAttributeValues: {
              ':reservationId': reservationId,
              ':now': new Date().toISOString(),
            },
            ReturnValues: 'ALL_NEW',
          }),
        );
        return { ok: true, volunteer: Attributes || null };
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') {
          return { ok: false, volunteer: null };
        }
        throw err;
      }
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
