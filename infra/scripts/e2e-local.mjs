const BASE = process.env.BASE_URL || 'http://localhost:3000/api';
const sleep = (ms) => new Promise(r=>setTimeout(r, ms));

async function req(method, path, body, token) {
  const resp = await fetch(`${BASE}${path}`, { method, headers: { 'content-type':'application/json', ...(token?{authorization:`Bearer ${token}`}:{}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await resp.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw:text }; }
  if (!resp.ok) throw new Error(`${method} ${path} -> ${resp.status}: ${text}`);
  return data;
}

async function main() {
  console.log('1) Register users');
  const citizen = await req('POST','/auth/register',{ name:'Citizen One', email:`citizen_${Date.now()}@test.local`, password:'password123', role:'CITIZEN', region:'Delhi' });
  const ngoUser = await req('POST','/auth/register',{ name:'NGO User', email:`ngo_${Date.now()}@test.local`, password:'password123', role:'NGO', region:'Delhi' });
  const volUser = await req('POST','/auth/register',{ name:'Volunteer One', email:`vol_${Date.now()}@test.local`, password:'password123', role:'VOLUNTEER', region:'Delhi' });
  let aTok = process.env.ADMIN_ACCESS_TOKEN || '';
  if (!aTok && (process.env.APP_ENV || 'local') !== 'aws') {
    const { signLocalJwt } = await import('../../backend/api/lib/jwt.js');
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) throw new Error('JWT_SECRET is required for local E2E (run with --env-file=.env)');
    aTok = await signLocalJwt(
      { jwtSecret, jwtExpiresIn: '1h' },
      { userId: 'admin_e2e', role: 'ADMIN', email: `admin_${Date.now()}@test.local` },
    );
  }
  if (!aTok) throw new Error('ADMIN_ACCESS_TOKEN is required when APP_ENV=aws');

  const cTok = citizen.token, nTok = ngoUser.token, vTok = volUser.token;
  console.log('  citizen=', citizen.user.userId, 'ngoUser=', ngoUser.user.userId, 'volUser=', volUser.user.userId);

  console.log('2) Register NGO + volunteer profile');
  const ngo = await req('POST','/auth/ngos', { name:'Delhi Warm Hands', region:'Delhi', latitude:28.6139, longitude:77.209, coverageRadiusKm:30, categories:['BLANKETS','FOOD','CLOTHES'] }, nTok);
  const ngoId = ngo.ngo.ngoId;
  if (!ngo.user?.ngoIds?.includes(ngoId)) throw new Error('NGO registration did not update linked NGO ids');
  console.log('  ngoId=', ngoId);
  const vol = await req('POST','/auth/volunteers/profile', { name:'Volunteer One', region:'Delhi', latitude:28.62, longitude:77.21, availability:'AVAILABLE' }, vTok);
  console.log('  volunteerId=', vol.volunteer.volunteerId);
  const ngoLogin = ngo.token ? null : await req('POST','/auth/login',{ email: ngoUser.user.email, password:'password123' });
  const nTok2 = ngo.token || ngoLogin.token;

  console.log('3) Admin verifies NGO');
  await req('POST', `/admin/ngos/${ngoId}/verify`, { status:'VERIFIED' }, aTok);

  console.log('4) NGO upserts inventory');
  await req('POST', `/relief/inventory/${ngoId}`, { category:'BLANKETS', availableQuantity:50, region:'Delhi' }, nTok2);

  console.log('5) Citizen creates relief request');
  const request = await req('POST','/relief/requests', { region:'Delhi', assistanceType:'BLANKETS', quantity:2, urgency:'HIGH', description:'Family needs blankets near central Delhi', latitude:28.61, longitude:77.20 }, cTok);
  const requestId = request.request.requestId;
  console.log('  requestId=', requestId);

  console.log('6) Wait for in-process AI analysis');
  let recs = [];
  for (let i=0;i<20;i++) {
    await sleep(3000);
    const r = await req('GET', `/relief/requests/${requestId}`, null, cTok);
    process.stdout.write(`  status=${r.request.status}\r`);
    if (r.request.status === 'PENDING_APPROVAL') { recs = r.request.aiRecommendation?.rankedNgoIds || []; break; }
  }
  console.log();
  const detail = await req('GET', `/relief/requests/${requestId}`, null, cTok);
  if (detail.request.status !== 'PENDING_APPROVAL') throw new Error(`Expected PENDING_APPROVAL, got ${detail.request.status}`);
  console.log('  AI priority=', detail.request.priorityScore, 'rankedNgos=', detail.request.aiRecommendation?.rankedNgoIds);

  console.log('7) Admin approves request');
  const approval = await req('POST', `/admin/recommendations/${requestId}/approve`, { requestId, ngoId, volunteerId: vol.volunteer.volunteerId }, aTok);
  console.log('  assignment=', approval.assignment?.assignmentId);

  console.log('8) Volunteer marks delivered');
  const asgId = approval.assignment.assignmentId;
  await req('PATCH', `/relief/assignments/${asgId}/status`, { status:'PICKED_UP' }, vTok);
  await req('PATCH', `/relief/assignments/${asgId}/status`, { status:'IN_TRANSIT' }, vTok);
  const delivered = await req('PATCH', `/relief/assignments/${asgId}/status`, { status:'DELIVERED' }, vTok);
  console.log('  assignment status=', delivered.assignment.status);

  console.log('9) Verify final request state');
  const finalReq = await req('GET', `/relief/requests/${requestId}`, null, cTok);
  console.log('  final request status=', finalReq.request.status);

  console.log('10) Check notifications');
  await sleep(3000);
  const notifs = await req('GET', '/notifications', null, cTok);
  console.log('  citizen notifications=', notifs.notifications.length);

  console.log('\nE2E PASSED');
}

main().catch((e)=>{ console.error('E2E FAILED:', e.message); process.exit(1); });
