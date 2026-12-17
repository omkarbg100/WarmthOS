import { BatchWriteCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createRecommendationRepository({ config, ddb }) {
  const table = config.tables.recommendations;

  return {
    async putForRequest(requestId, rankedNgos, summary = {}) {
      const now = new Date().toISOString();
      const items = rankedNgos.map((n, index) => ({
        requestId,
        ngoId: n.ngoId,
        rank: index + 1,
        distanceKm: n.distanceKm ?? null,
        status: summary.status || 'PENDING_APPROVAL',
        assistanceType: summary.assistanceType || '',
        priorityScore: summary.priorityScore ?? null,
        urgency: summary.urgency || '',
        reasoning: n.reasoning || summary.reasoning || '',
        createdAt: now,
        updatedAt: now,
      }));
      if (items.length === 0) return [];
      const batches = [];
      for (let i = 0; i < items.length; i += 25) {
        batches.push(
          ddb.send(
            new BatchWriteCommand({
              RequestItems: { [table]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) },
            }),
          ),
        );
      }
      await Promise.all(batches);
      return items;
    },

    async getByRequest(requestId) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'requestId = :r',
          ExpressionAttributeValues: { ':r': requestId },
        }),
      );
      return (Items || []).sort((a, b) => a.rank - b.rank);
    },

    async listByNgoStatus(ngoId, status) {
      const { Items } = await ddb.send(
        new QueryCommand({
          TableName: table,
          IndexName: 'ngoId-status-index',
          KeyConditionExpression: 'ngoId = :n AND #s = :s',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':n': ngoId, ':s': status },
        }),
      );
      return Items || [];
    },

    async updateStatus(requestId, ngoId, status) {
      const { Attributes } = await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { requestId, ngoId },
          UpdateExpression: 'SET #s = :s, updatedAt = :now',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':s': status, ':now': new Date().toISOString() },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes;
    },
  };
}
