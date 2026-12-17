import test from 'node:test';
import assert from 'node:assert/strict';
import { createVolunteerRepository } from '../repositories/volunteerRepository.js';
import { createNgoRepository } from '../repositories/ngoRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';

function recordingDdb(results = []) {
  const sent = [];
  let i = 0;
  return {
    sent,
    async send(command) {
      sent.push(command);
      return results[i++] || {};
    },
  };
}

test('user preference patches merge with existing preferences', async () => {
  const ddb = recordingDdb([{ Item: { preferences:{ inApp:true, theme:'dark' } } }, {}]);
  const repo = createUserRepository({ config: { tables: { users:'warmthos-users' } }, ddb });
  await repo.update('usr_1', { preferences:{ inApp:false } });
  const update = ddb.sent[1];
  assert.deepEqual(update.input.ExpressionAttributeValues[':v0'], { inApp:false, theme:'dark' });
});

test('volunteer listByRegionAvailability aliases reserved keywords in key condition', async () => {
  const ddb = recordingDdb([{ Items: [] }]);
  const repo = createVolunteerRepository({ config: { tables: { volunteers: 'vol' } }, ddb });
  await repo.listByRegionAvailability('Delhi', 'AVAILABLE');

  const query = ddb.sent[0];
  assert.equal(query.constructor.name, 'QueryCommand');
  assert.equal(query.input.IndexName, 'region-availability-index');
  assert.equal(query.input.KeyConditionExpression, '#region = :r AND #availability = :a');
  assert.deepEqual(query.input.ExpressionAttributeNames, { '#region': 'region', '#availability': 'availability' });
  assert.deepEqual(query.input.ExpressionAttributeValues, { ':r': 'Delhi', ':a': 'AVAILABLE' });
});

test('ngo listByStatus scans all pages and filters by verificationStatus', async () => {
  const ddb = recordingDdb([
    {
      Items: [
        { ngoId: 'a', verificationStatus: 'VERIFIED' },
        { ngoId: 'b', verificationStatus: 'PENDING' },
      ],
      LastEvaluatedKey: { ngoId: 'b' },
    },
    { Items: [{ ngoId: 'c', verificationStatus: 'VERIFIED' }] },
  ]);
  const repo = createNgoRepository({ config: { tables: { ngos: 'ngos' } }, ddb });

  const verified = await repo.listByStatus('VERIFIED');
  assert.deepEqual(verified.map((n) => n.ngoId), ['a', 'c']);
  assert.equal(ddb.sent.length, 2);
  assert.ok(ddb.sent.every((c) => c.constructor.name === 'ScanCommand'));
  assert.deepEqual(ddb.sent[1].input.ExclusiveStartKey, { ngoId: 'b' });

  const allDdb = recordingDdb([{ Items: [{ ngoId: 'x', verificationStatus: 'PENDING' }] }]);
  const allRepo = createNgoRepository({ config: { tables: { ngos: 'ngos' } }, ddb: allDdb });
  const all = await allRepo.listByStatus('');
  assert.equal(all.length, 1);
});

test('ngo scanAll returns full list', async () => {
  const ddb = recordingDdb([{ Items: [{ ngoId: 'a' }] }]);
  const repo = createNgoRepository({ config: { tables: { ngos: 'ngos' } }, ddb });
  assert.deepEqual(await repo.scanAll(), [{ ngoId: 'a' }]);
});
