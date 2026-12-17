import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationRepository } from '../repositories/notificationRepository.js';

test('listForRecipient returns newest-first across pages and applies limit', async () => {
  const page1 = {
    Items: [
      { recipientId: 'u', notificationId: 'a', createdAt: '2026-01-01T00:00:00Z' },
      { recipientId: 'u', notificationId: 'z', createdAt: '2026-01-03T00:00:00Z' },
    ],
    LastEvaluatedKey: { recipientId: 'u', notificationId: 'z' },
  };
  const page2 = {
    Items: [
      { recipientId: 'u', notificationId: 'm', createdAt: '2026-01-02T00:00:00Z' },
      { recipientId: 'u', notificationId: 'n', createdAt: '2026-01-04T00:00:00Z' },
    ],
  };
  let calls = 0;
  const sent = [];
  const ddb = {
    async send(command) {
      sent.push(command);
      return calls++ === 0 ? page1 : page2;
    },
  };
  const repo = createNotificationRepository({ config: { tables: { notifications: 'n' }, usersTable: 'u' }, ddb });

  const all = await repo.listForRecipient('u', 50);
  assert.deepEqual(all.map((n) => n.notificationId), ['n', 'z', 'm', 'a']);
  assert.equal(sent[0].input.Limit, undefined);
  assert.equal(sent[1].input.ExclusiveStartKey.recipientId, 'u');
  assert.equal(sent[0].input.ScanIndexForward, undefined);

  const top1 = await repo.listForRecipient('u', 1);
  assert.equal(top1.length, 1);
});
