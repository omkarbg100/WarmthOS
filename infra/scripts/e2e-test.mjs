#!/usr/bin/env node
// WarmthOS end-to-end lifecycle verification against a running local or AWS stack.
// Required: gateway API base URL (BASE_URL), e.g. http://localhost:3000/api
// Optional: CHECK_DLQ=1 + SQS_*_DLQ_URL values + AWS_ENDPOINT_URL + credentials.
import { createRequire } from 'node:module';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3000/api';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

async function req(method, pathName, body, token, headers = {}) {
  const resp = await fetch(`${BASE}${pathName}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!resp.ok) throw new Error(`${method} ${pathName} -> ${resp.status}: ${text}`);
  return data;
}

async function putBytes(uploadUrl, fileName, contentType, body) {
  const resp = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body });
  if (!resp.ok) throw new Error(`S3 PUT ${fileName} -> ${resp.status}: ${await resp.text()}`);
}

async function checkDlqs() {
  if (process.env.CHECK_DLQ !== '1') return;
  const queues = [
    process.env.SQS_AI_ANALYSIS_DLQ_URL,
    process.env.SQS_NOTIFICATIONS_DLQ_URL,
    process.env.SQS_WORKFLOW_EVENTS_DLQ_URL,
    process.env.SQS_AI_ANALYSIS_QUEUE_DLQ_URL,
    process.env.SQS_NOTIFICATIONS_QUEUE_DLQ_URL,
    process.env.SQS_WORKFLOW_EVENTS_QUEUE_DLQ_URL,
  ].filter(Boolean);
  if (!queues.length) throw new Error('CHECK_DLQ=1 but no SQS_*_DLQ_URL values were provided');

  const require = createRequire(path.resolve('backend/services/notification/package.json'));
  const { SQSClient, ReceiveMessageCommand } = require('@aws-sdk/client-sqs');
  const sqs = new SQSClient({
    region: process.env.AWS_REGION || 'us-east-1',
    endpoint: process.env.AWS_ENDPOINT_URL || undefined,
    credentials: process.env.AWS_ENDPOINT_URL
      ? { accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test' }
      : undefined,
  });

  for (const QueueUrl of queues) {
    const resp = await sqs.send(new ReceiveMessageCommand({ QueueUrl, MaxNumberOfMessages: 1, VisibilityTimeout: 0, WaitTimeSeconds: 0 }));
    if (resp.Messages?.length) throw new Error(`DLQ not empty: ${QueueUrl} (${resp.Messages.length} message(s) received)`);
    console.log(`  DLQ empty: ${QueueUrl}`);
  }
}

async function main() {
  console.log('1) Register citizen, NGO, volunteer, admin + S3 photo flow');
  const citizen = await req('POST', '/auth/register', { name:'Citizen E2E', email:`citizen_${runId}@test.local`, password:'password123', role:'CITIZEN', region:'Delhi' });
  const ngoUser = await req('POST', '/auth/register', { name:'NGO E2E', email:`ngo_${runId}@test.local`, password:'password123', role:'NGO', region:'Delhi' });
  const volunteerUser = await req('POST', '/auth/register', { name:'Volunteer E2E', email:`vol_${runId}@test.local`, password:'password123', role:'VOLUNTEER', region:'Delhi' });
  const admin = await req('POST', '/auth/register', { name:'Admin E2E', email:`admin_${runId}@test.local`, password:'password123', role:'ADMIN', region:'Delhi' });

  const citizenToken = citizen.token;
  const volunteerToken = volunteerUser.token;
  const adminToken = admin.token;
  let ngoToken = ngoUser.token;

  const volunteer = await req('POST', '/auth/volunteers/profile', { name:'Volunteer E2E', region:'Delhi', latitude:28.62, longitude:77.21, availability:'AVAILABLE' }, volunteerToken);
  const volunteerId = volunteer.volunteer.volunteerId;

  console.log('2) Register + verify NGO + stock');
  const ngo = await req('POST', '/auth/ngos', { name:'Warm Hands E2E', region:'Delhi', latitude:28.6139, longitude:77.209, coverageRadiusKm:30, categories:['BLANKETS','FOOD','CLOTHES'] }, ngoToken);
  const ngoId = ngo.ngo.ngoId;
  // NGO verification document (optional photo/document attached during onboarding)
  const docUp = await req('POST', `/auth/ngos/${ngoId}/documents/upload-url`, { fileName:'ngo-verification.txt', contentType:'text/plain' }, ngoToken);
  await putBytes(docUp.uploadUrl, 'ngo-verification.txt', 'text/plain', Buffer.from('WarmthOS NGO verification document'));

  const ngoLogin = await req('POST', '/auth/login', { email: ngoUser.user.email, password:'password123' });
  ngoToken = ngoLogin.token;
  await req('POST', `/admin/ngos/${ngoId}/verify`, { status:'VERIFIED' }, adminToken);
  await req('POST', `/relief/inventory/${ngoId}`, { category:'BLANKETS', availableQuantity:50, region:'Delhi' }, ngoToken);

  console.log('3) Citizen submits request + photo; workflow produces AI recommendation');
  const request = await req('POST', '/relief/requests', { region:'Delhi', assistanceType:'BLANKETS', quantity:2, urgency:'HIGH', description:'Family needs blankets near central Delhi', latitude:28.61, longitude:77.20 }, citizenToken);
  const requestId = request.request.requestId;
  const requestPhoto = await req('POST', `/relief/requests/${requestId}/upload-url`, { fileName:'need.png', contentType:'image/png' }, citizenToken);
  await putBytes(requestPhoto.uploadUrl, 'need.png', 'image/png', Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));

  let recommendation = null;
  for (let i = 0; i < 30; i++) {
    await sleep(3000);
    const r = await req('GET', `/relief/requests/${requestId}`, null, citizenToken);
    process.stdout.write(`  status=${r.request.status}\r`);
    if (r.request.status === 'PENDING_APPROVAL') { recommendation = r.request.aiRecommendation; break; }
    if (r.request.status === 'REJECTED') throw new Error('Request rejected before approval');
  }
  console.log();
  if (!recommendation) throw new Error('Timed out waiting for PENDING_APPROVAL');
  console.log('  classification/priority:', recommendation.assistanceType || 'BLANKETS', recommendation.priorityScore);

  console.log('4) Backend validation + human approval + inventory reservation + assignment');
  const approval = await req('POST', `/admin/recommendations/${requestId}/approve`, { requestId, ngoId, volunteerId }, adminToken);
  const assignmentId = approval.assignment?.assignmentId;
  if (!assignmentId) throw new Error('No assignment created');
  const inventoryAfterReserve = await req('GET', `/relief/inventory/${ngoId}`, null, ngoToken);
  const blanketStock = (inventoryAfterReserve.items || []).find((i)=>i.category==='BLANKETS');
  if (!blanketStock || blanketStock.reservedQuantity < 2) throw new Error('Inventory was not reserved');

  console.log('5) Volunteer pickup/transit + S3 proof + DELIVERED');
  const volunteerToken2 = volunteerToken;
  await req('PATCH', `/relief/assignments/${assignmentId}/status`, { status:'PICKED_UP' }, volunteerToken2);
  await req('PATCH', `/relief/assignments/${assignmentId}/status`, { status:'IN_TRANSIT' }, volunteerToken2);
  const proof = await req('POST', `/relief/assignments/${assignmentId}/proof-url`, { fileName:'proof.png', contentType:'image/png' }, volunteerToken2);
  await putBytes(proof.uploadUrl, 'proof.png', 'image/png', Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  const delivered = await req('PATCH', `/relief/assignments/${assignmentId}/status`, { status:'DELIVERED' }, volunteerToken2);
  if (delivered.assignment.status !== 'DELIVERED') throw new Error('Assignment not delivered');
  if (!(delivered.assignment.proofKeys || []).length) throw new Error('No proof key recorded');

  console.log('6) Verify request + inventory fulfill + notifications + immutable audit');
  const finalReq = await req('GET', `/relief/requests/${requestId}`, null, citizenToken);
  if (finalReq.request.status !== 'DELIVERED') throw new Error(`Final request status ${finalReq.request.status}`);
  const inventoryFinal = await req('GET', `/relief/inventory/${ngoId}`, null, ngoToken);
  const finalBlanketStock = (inventoryFinal.items || []).find((i)=>i.category==='BLANKETS');
  if (finalBlanketStock.availableQuantity !== blanketStock.availableQuantity) throw new Error('Fulfill should not restore or consume available stock again');
  if ((finalBlanketStock.reservedQuantity || 0) !== Math.max(0, (blanketStock.reservedQuantity || 0) - 2)) throw new Error('Reserved stock was not fulfilled');

  const requiredEvents = ['REQUEST_SUBMITTED','AI_ANALYSIS_COMPLETED','REQUEST_APPROVED','ASSIGNMENT_CREATED','DELIVERY_COMPLETED'];
  let allEvents = [];
  let citizenNotifs = [], volunteerNotifs = [], adminNotifs = [];
  for (let i = 0; i < 15; i++) {
    await sleep(1000);
    citizenNotifs = (await req('GET', '/notifications', null, citizenToken)).notifications || [];
    volunteerNotifs = (await req('GET', '/notifications', null, volunteerToken)).notifications || [];
    adminNotifs = (await req('GET', '/notifications', null, adminToken)).notifications || [];
    allEvents = [...citizenNotifs, ...volunteerNotifs, ...adminNotifs].map((n)=>n.event);
    if (requiredEvents.every((event) => allEvents.includes(event))) break;
  }
  for (const event of requiredEvents) {
    if (!allEvents.includes(event)) throw new Error(`Missing notification event ${event}; got ${allEvents.join(',')}`);
  }

  const audit = (await req('GET', '/admin/audit-logs?limit=100', null, adminToken)).logs || [];
  for (const action of ['NGO_VERIFICATION','REQUEST_APPROVED']) {
    if (!audit.some((a)=>a.action===action)) throw new Error(`Missing audit action ${action}`);
  }
  const exported = await req('POST', '/admin/reports/export', {}, adminToken);
  if (!exported.downloads?.json || !exported.downloads?.csv) throw new Error('Audit CSV + JSON export missing');

  console.log('7) Check DLQs');
  await checkDlqs();

  console.log('\nE2E PASSED');
}

main().catch((e)=>{ console.error('E2E FAILED:', e.message); process.exit(1); });
