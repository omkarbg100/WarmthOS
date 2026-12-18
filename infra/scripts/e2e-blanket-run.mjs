const BASE = process.env.BASE_URL || 'http://localhost:3000/api';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function raw(method, path, body, token) {
  const resp = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: resp.status, data, text };
}

async function req(method, path, body, token) {
  const resp = await raw(method, path, body, token);
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`${method} ${path} -> ${resp.status}: ${resp.text}`);
  }
  return resp.data;
}

async function expectError(method, path, body, token, expectedStatus, expectedCode) {
  const resp = await raw(method, path, body, token);
  if (resp.status !== expectedStatus || resp.data?.error?.code !== expectedCode) {
    throw new Error(
      `${method} ${path} expected ${expectedStatus} ${expectedCode}, got ${resp.status} ${resp.data?.error?.code}: ${resp.text}`,
    );
  }
  return resp.data;
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function stockFor(board, region, category) {
  const stock = (board.stock || []).find((item) => item.region === region && item.category === category);
  assert(stock, `stock group missing for ${region}/${category}`);
  return stock;
}

function assertSafeBoard(board) {
  const forbidden = ['citizenId', 'citizenName', 'citizenEmail', 'contactPhone', 'description', 'openToken', 'photos', 'dropoff', 'aiRecommendation'];
  const samples = [...(board.openNeeds || []), ...(board.claimedPickups || [])];
  for (const item of samples) {
    for (const key of forbidden) {
      assert(!(key in item), `board leaked forbidden field ${key}`);
    }
    assert(!('latitude' in item) && !('longitude' in item), 'board leaked exact coordinates');
    if (item.ngo) {
      assert(!('contactEmail' in item.ngo) && !('contactPhone' in item.ngo), 'board leaked NGO contact');
    }
    if (item.volunteer) {
      assert(!('volunteerId' in item.volunteer), 'board leaked volunteer ID');
    }
  }
}

async function adminToken() {
  if (process.env.ADMIN_ACCESS_TOKEN) return process.env.ADMIN_ACCESS_TOKEN;
  if ((process.env.APP_ENV || 'local') === 'aws') {
    throw new Error('ADMIN_ACCESS_TOKEN is required when APP_ENV=aws');
  }
  const { signLocalJwt } = await import('../../backend/api/lib/jwt.js');
  return signLocalJwt(
    {
      jwtSecret: process.env.JWT_SECRET || '<local-jwt-secret>',
      jwtExpiresIn: '1h',
    },
    {
      userId: `admin_e2e_blanket_${Date.now()}`,
      role: 'ADMIN',
      email: `admin_blanket_${Date.now()}@test.local`,
    },
  );
}

async function main() {
  const runId = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const region = `E2E Blanket ${runId}`;
  const category = 'BLANKETS';
  const latitude = Number((-55 + Math.random() * 95).toFixed(5));
  const longitude = Number((-165 + Math.random() * 325).toFixed(5));

  console.log('1) Register isolated Blanket Run actors');
  const citizen = await req('POST', '/auth/register', {
    name: 'Blanket Citizen',
    email: `blanket_citizen_${runId}@test.local`,
    password: 'password123',
    role: 'CITIZEN',
    region,
  });
  const ngoUser = await req('POST', '/auth/register', {
    name: 'Blanket NGO',
    email: `blanket_ngo_${runId}@test.local`,
    password: 'password123',
    role: 'NGO',
    region,
  });
  const volunteer = await req('POST', '/auth/register', {
    name: 'Blanket Volunteer',
    email: `blanket_vol_${runId}@test.local`,
    password: 'password123',
    role: 'VOLUNTEER',
    region,
  });
  const aTok = await adminToken();
  const cTok = citizen.token;
  const nTok0 = ngoUser.token;
  const vTok = volunteer.token;

  const ngo = await req('POST', '/auth/ngos', {
    name: `E2E Blanket NGO ${runId}`,
    region,
    latitude,
    longitude,
    coverageRadiusKm: 25,
    categories: [category],
  }, nTok0);
  const ngoId = ngo.ngo.ngoId;
  if (!ngo.user?.ngoIds?.includes(ngoId)) throw new Error('NGO registration did not update linked NGO ids');
  const ngoLogin = ngo.token ? null : await req('POST', '/auth/login', { email: ngoUser.user.email, password: 'password123' });
  const nTok = ngo.token || ngoLogin.token;
  const vol = await req('POST', '/auth/volunteers/profile', {
    name: 'Blanket Volunteer',
    region,
    latitude,
    longitude,
    vehicle: 'Bike',
    availability: 'AVAILABLE',
  }, vTok);
  const volunteerId = vol.volunteer.volunteerId;

  console.log('2) Verify NGO and stock inventory');
  await req('POST', `/admin/ngos/${ngoId}/verify`, { status: 'VERIFIED' }, aTok);
  await req('POST', `/relief/inventory/${ngoId}`, {
    category,
    availableQuantity: 25,
    region,
    mode: 'SET',
  }, nTok);

  console.log('3) Create citizen request and wait for AI analysis');
  const created = await req('POST', '/relief/requests', {
    region,
    assistanceType: category,
    quantity: 3,
    urgency: 'HIGH',
    description: 'Blanket Run E2E request',
    latitude,
    longitude,
  }, cTok);
  const requestId = created.request.requestId;
  let detail = null;
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    detail = await req('GET', `/relief/requests/${requestId}`, undefined, cTok);
    if (detail.request.status === 'PENDING_APPROVAL') break;
  }
  assert(detail.request.status === 'PENDING_APPROVAL', `expected PENDING_APPROVAL, got ${detail.request.status}`);
  assert(
    (detail.request.aiRecommendation?.rankedNgoIds || []).includes(ngoId),
    'AI recommendation did not include the verified NGO',
  );

  console.log('4) Verify board RBAC and initial state');
  await expectError('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, cTok, 403, 'FORBIDDEN');
  const before = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(before.viewer.role === 'VOLUNTEER' && before.viewer.canClaim === true, 'volunteer should be able to claim');
  assert(stockFor(before, region, category).available === 25, 'initial stock available should be 25');
  assert(stockFor(before, region, category).reserved === 0, 'initial stock reserved should be 0');
  assert(before.pendingDemand.some((d) => d.region === region && d.category === category), 'pending demand missing');
  assertSafeBoard(before);

  const ngoBoard = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, nTok);
  assert(ngoBoard.viewer.role === 'NGO', 'NGO viewer missing');

  console.log('5) NGO opens request for claim and reserves stock');
  const opened = await req('POST', `/admin/recommendations/${requestId}/open-for-claim`, { ngoId }, nTok);
  assert(opened.status === 'OPEN_FOR_CLAIM', 'open-for-claim did not return OPEN_FOR_CLAIM');
  const afterOpen = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  const openNeed = (afterOpen.openNeeds || []).find((item) => item.requestId === requestId);
  assert(openNeed && openNeed.status === 'OPEN_FOR_CLAIM', 'open need not visible on board');
  assert(openNeed.canClaim === true, 'volunteer should be able to claim open need');
  assert(openNeed.canWithdraw === false, 'volunteer must not be able to withdraw');
  assert(stockFor(afterOpen, region, category).available === 22, 'reserved stock available should be 22');
  assert(stockFor(afterOpen, region, category).reserved === 3, 'reserved stock should be 3');
  assertSafeBoard(afterOpen);

  console.log('6) NGO withdraws and admin reopens');
  const withdrawn = await req('POST', `/relief/blanket-run/${requestId}/withdraw`, undefined, nTok);
  assert(withdrawn.status === 'PENDING_APPROVAL', 'withdraw did not return PENDING_APPROVAL');
  const afterWithdraw = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(!afterWithdraw.openNeeds.some((item) => item.requestId === requestId), 'withdrawn request still open');
  assert(stockFor(afterWithdraw, region, category).available === 25, 'withdraw should restore available stock');
  assert(stockFor(afterWithdraw, region, category).reserved === 0, 'withdraw should clear reserved stock');
  const reopened = await req('POST', `/admin/recommendations/${requestId}/open-for-claim`, { ngoId }, aTok);
  assert(reopened.status === 'OPEN_FOR_CLAIM', 'admin reopen failed');
  const afterReopen = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(afterReopen.openNeeds.some((item) => item.requestId === requestId), 'reopened request missing from board');
  assert(stockFor(afterReopen, region, category).available === 22, 'reopen should reserve stock again');

  console.log('7) Volunteer claims request atomically');
  const claimed = await req('POST', `/relief/blanket-run/${requestId}/claim`, undefined, vTok);
  const assignment = claimed.assignment;
  assert(assignment.status === 'ASSIGNED', 'claim did not create ASSIGNED assignment');
  assert(assignment.volunteerId === volunteerId, 'assignment volunteer mismatch');
  assert(assignment.ngoId === ngoId, 'assignment NGO mismatch');
  await expectError('POST', `/relief/blanket-run/${requestId}/claim`, undefined, vTok, 409, 'ALREADY_CLAIMED');
  const afterClaim = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  const pickup = (afterClaim.claimedPickups || []).find((item) => item.assignmentId === assignment.assignmentId);
  assert(pickup && pickup.mine === true && pickup.volunteer?.name === 'Blanket Volunteer', 'claimed pickup missing or not marked mine');
  assert(!afterClaim.openNeeds.some((item) => item.requestId === requestId), 'claimed request still open');
  assert(stockFor(afterClaim, region, category).available === 22, 'claimed stock available changed unexpectedly');
  assert(stockFor(afterClaim, region, category).reserved === 3, 'claimed stock reserved changed unexpectedly');
  assertSafeBoard(afterClaim);
  const listed = await req('GET', '/relief/assignments', undefined, vTok);
  assert((listed.assignments || []).some((item) => item.assignmentId === assignment.assignmentId), 'assignment not listed for volunteer');

  console.log('8) Volunteer delivers and stock is fulfilled');
  await req('PATCH', `/relief/assignments/${assignment.assignmentId}/status`, { status: 'PICKED_UP' }, vTok);
  await req('PATCH', `/relief/assignments/${assignment.assignmentId}/status`, { status: 'IN_TRANSIT' }, vTok);
  const delivered = await req('PATCH', `/relief/assignments/${assignment.assignmentId}/status`, { status: 'DELIVERED' }, vTok);
  assert(delivered.assignment.status === 'DELIVERED', 'assignment did not reach DELIVERED');
  const finalReq = await req('GET', `/relief/requests/${requestId}`, undefined, cTok);
  assert(finalReq.request.status === 'DELIVERED', `request status expected DELIVERED, got ${finalReq.request.status}`);
  const finalBoard = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(stockFor(finalBoard, region, category).available === 22, 'fulfilled stock available should stay 22');
  assert(stockFor(finalBoard, region, category).reserved === 0, 'fulfilled stock reserved should be 0');
  assert(!finalBoard.claimedPickups.some((item) => item.assignmentId === assignment.assignmentId), 'delivered pickup still active');
  assertSafeBoard(finalBoard);

  console.log('9) Admin auto-assigns the next request and cancellation releases the reservation');
  const createdAuto = await req('POST', '/relief/requests', {
    region,
    assistanceType: category,
    quantity: 3,
    urgency: 'HIGH',
    description: 'Blanket Run auto-assign E2E request',
    latitude,
    longitude,
  }, cTok);
  const autoRequestId = createdAuto.request.requestId;
  let autoDetail = null;
  for (let i = 0; i < 40; i += 1) {
    await sleep(1500);
    autoDetail = await req('GET', `/relief/requests/${autoRequestId}`, undefined, cTok);
    if (autoDetail.request.status === 'PENDING_APPROVAL') break;
  }
  assert(autoDetail.request.status === 'PENDING_APPROVAL', `expected second PENDING_APPROVAL, got ${autoDetail.request.status}`);

  await expectError('POST', `/admin/recommendations/${autoRequestId}/auto-assign`, {}, cTok, 403, 'FORBIDDEN');
  const autoResult = await req('POST', `/admin/recommendations/${autoRequestId}/auto-assign`, {}, aTok);
  assert(autoResult.assignment?.status === 'ASSIGNED', 'auto-assign did not create ASSIGNED assignment');
  assert(autoResult.assignment.ngoId === ngoId, 'auto-assign NGO mismatch');
  assert(autoResult.assignment.volunteerId === volunteerId, 'auto-assign volunteer mismatch');
  assert(autoResult.selection?.ngoId === ngoId, 'auto-assign selection NGO missing');
  assert(autoResult.selection?.volunteerId === volunteerId, 'auto-assign selection volunteer missing');

  const afterAuto = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(afterAuto.viewer.canClaim === false, 'volunteer with an active reservation should not be able to claim');
  assert(afterAuto.viewer.claimBlockedReason === 'VOLUNTEER_ALREADY_ASSIGNED', 'reserved volunteer should be blocked from claims');
  assert(afterAuto.claimedPickups.some((item) => item.assignmentId === autoResult.assignment.assignmentId), 'auto-assigned pickup missing from board');
  assert(stockFor(afterAuto, region, category).available === 19, 'auto-assign should reserve stock');
  assert(stockFor(afterAuto, region, category).reserved === 3, 'auto-assign reserved stock should be 3');
  assertSafeBoard(afterAuto);
  await expectError('POST', `/admin/recommendations/${autoRequestId}/auto-assign`, {}, aTok, 409, 'INVALID_STATE');

  const cancelled = await req('PATCH', `/relief/assignments/${autoResult.assignment.assignmentId}/status`, { status: 'CANCELLED' }, vTok);
  assert(cancelled.assignment.status === 'CANCELLED', 'auto-assigned assignment did not cancel');
  const afterCancel = await req('GET', `/relief/blanket-run?region=${encodeURIComponent(region)}&category=${category}`, undefined, vTok);
  assert(afterCancel.viewer.canClaim === true, 'cancelled reservation should release the volunteer');
  assert(!afterCancel.claimedPickups.some((item) => item.assignmentId === autoResult.assignment.assignmentId), 'cancelled pickup still active');
  assert(stockFor(afterCancel, region, category).available === 22, 'cancel should restore available stock');
  assert(stockFor(afterCancel, region, category).reserved === 0, 'cancel should clear reserved stock');
  assertSafeBoard(afterCancel);

  console.log('10) Admin audit trail present');
  const logs = await req('GET', `/admin/audit-logs?limit=100&entityId=${encodeURIComponent(requestId)}`, undefined, aTok);
  const actions = (logs.logs || []).map((log) => log.action);
  assert(actions.includes('REQUEST_OPENED_FOR_CLAIM'), 'missing REQUEST_OPENED_FOR_CLAIM audit');
  assert(actions.includes('REQUEST_OPEN_CLAIM_WITHDRAWN'), 'missing REQUEST_OPEN_CLAIM_WITHDRAWN audit');
  assert(actions.includes('REQUEST_CLAIMED'), 'missing REQUEST_CLAIMED audit');
  const autoLogs = await req('GET', `/admin/audit-logs?limit=100&entityId=${encodeURIComponent(autoRequestId)}`, undefined, aTok);
  const autoActions = (autoLogs.logs || []).map((log) => log.action);
  assert(autoActions.includes('REQUEST_AUTO_ASSIGNED'), 'missing REQUEST_AUTO_ASSIGNED audit');

  console.log(`  requestId=${requestId} autoRequestId=${autoRequestId} assignmentId=${assignment.assignmentId} ngoId=${ngoId} volunteerId=${volunteerId}`);
  console.log('E2E BLANKET RUN PASSED');
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
