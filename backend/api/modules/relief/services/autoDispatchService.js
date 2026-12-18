import { haversineKm } from '../lib/geo.js';
import { httpError } from '../lib/http.js';
import { normalizeVolunteerId } from './assignmentService.js';

const ACTIVE_ASSIGNMENT_STATES = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'];
const APPROVABLE = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL'];

function coordinate(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function pointFor(value) {
  const latitude = coordinate(value?.latitude);
  const longitude = coordinate(value?.longitude);
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude };
}

function distanceKm(origin, target) {
  if (!origin || !target) return null;
  return haversineKm(origin, target);
}

function categoryMatches(ngo, category) {
  if (!category) return true;
  if (!Array.isArray(ngo?.categories) || ngo.categories.length === 0) return true;
  return ngo.categories.includes(category);
}

function compareNullableNumber(a, b) {
  const left = a ?? Number.POSITIVE_INFINITY;
  const right = b ?? Number.POSITIVE_INFINITY;
  return left - right;
}

function isVolunteerConflict(error) {
  if (error?.code === 'VOLUNTEER_ALREADY_ASSIGNED') return true;
  if (error?.code !== 'VALIDATION_FAILED' || !Array.isArray(error.details)) return false;
  return error.details.some((check) => check?.name === 'volunteer_available' && check.passed === false);
}

export function createAutoDispatchService({
  config = {},
  repositories,
  serviceClient,
  inventoryService,
  approvalService,
  logger,
}) {
  const { requests, assignments } = repositories;
  const ngoRadiusKm = Number(config.autoDispatchNgoRadiusKm ?? 100);

  async function activeVolunteerIds() {
    try {
      const groups = await Promise.all(
        ACTIVE_ASSIGNMENT_STATES.map((status) => assignments.queryByStatus(status)),
      );
      return new Set(
        groups
          .flat()
          .map((assignment) => normalizeVolunteerId(assignment?.volunteerId))
          .filter(Boolean),
      );
    } catch (err) {
      logger?.warn?.('Auto-dispatch active assignment lookup failed', { error: err.message });
      throw httpError(502, 'ASSIGNMENT_LOOKUP_FAILED', 'Could not verify active assignments');
    }
  }

  async function findNearestNgo(request) {
    const origin = pointFor(request);
    if (!origin) {
      throw httpError(422, 'REQUEST_LOCATION_REQUIRED', 'Request coordinates are required for auto-assignment');
    }

    let nearby;
    try {
      nearby = await serviceClient.getNearbyNgos({
        latitude: origin.latitude,
        longitude: origin.longitude,
        region: request.region,
        category: request.assistanceType,
        status: 'VERIFIED',
        radiusKm: ngoRadiusKm,
      });
    } catch (err) {
      logger?.warn?.('Auto-dispatch NGO lookup failed', { error: err.message, requestId: request.requestId });
      throw httpError(502, 'NGO_LOOKUP_FAILED', 'Could not load eligible NGOs');
    }

    const quantity = Number(request.quantity || 0);
    const candidates = [];
    for (const ngo of nearby || []) {
      if (!ngo?.ngoId || ngo.verificationStatus !== 'VERIFIED' || !categoryMatches(ngo, request.assistanceType)) {
        continue;
      }
      const pickup = pointFor(ngo);
      if (!pickup) continue;
      const ngoDistanceKm = distanceKm(origin, pickup);
      const coverageRadiusKm = Number(ngo.coverageRadiusKm ?? 50);
      if (ngoDistanceKm === null || ngoDistanceKm > coverageRadiusKm) continue;

      let stock;
      try {
        stock = await inventoryService.getItem(ngo.ngoId, request.assistanceType);
      } catch (err) {
        logger?.warn?.('Auto-dispatch NGO stock lookup failed', {
          error: err.message,
          ngoId: ngo.ngoId,
          requestId: request.requestId,
        });
        continue;
      }
      const availableQuantity = Number(stock?.availableQuantity || 0);
      if (availableQuantity < quantity) continue;

      candidates.push({
        ngoId: ngo.ngoId,
        name: ngo.name || 'NGO',
        region: ngo.region || request.region || '',
        latitude: pickup.latitude,
        longitude: pickup.longitude,
        distanceKm: ngoDistanceKm,
        availableQuantity,
      });
    }

    candidates.sort((a, b) => (
      compareNullableNumber(a.distanceKm, b.distanceKm)
      || b.availableQuantity - a.availableQuantity
      || a.name.localeCompare(b.name)
      || a.ngoId.localeCompare(b.ngoId)
    ));
    if (candidates.length === 0) {
      throw httpError(422, 'NO_ELIGIBLE_NGO', 'No verified NGO has enough stock for this request');
    }
    return candidates[0];
  }

  async function resolveNgo(request, ngoId) {
    if (!ngoId) return findNearestNgo(request);

    let ngo;
    try {
      ngo = await serviceClient.getNgo(ngoId);
    } catch (err) {
      logger?.warn?.('Auto-dispatch selected NGO lookup failed', {
        error: err.message,
        ngoId,
        requestId: request.requestId,
      });
      throw httpError(404, 'NGO_NOT_FOUND', 'NGO not found');
    }
    const pickup = pointFor(ngo);
    if (!pickup) {
      throw httpError(422, 'NGO_LOCATION_REQUIRED', 'NGO coordinates are required for auto-assignment');
    }
    if (ngo.verificationStatus !== 'VERIFIED' || !categoryMatches(ngo, request.assistanceType)) {
      throw httpError(422, 'NGO_NOT_ELIGIBLE', 'NGO is not verified or does not serve this request category');
    }
    const origin = pointFor(request);
    const ngoDistanceKm = distanceKm(origin, pickup);
    const coverageRadiusKm = Number(ngo.coverageRadiusKm ?? 50);
    if (ngoDistanceKm === null || ngoDistanceKm > coverageRadiusKm) {
      throw httpError(422, 'NGO_NOT_ELIGIBLE', 'Request is outside the NGO coverage area');
    }
    let stock;
    try {
      stock = await inventoryService.getItem(ngo.ngoId, request.assistanceType);
    } catch (err) {
      logger?.warn?.('Auto-dispatch selected NGO stock lookup failed', {
        error: err.message,
        ngoId: ngo.ngoId,
        requestId: request.requestId,
      });
      throw httpError(502, 'NGO_LOOKUP_FAILED', 'Could not load eligible NGO stock');
    }
    const availableQuantity = Number(stock?.availableQuantity || 0);
    if (availableQuantity < Number(request.quantity || 0)) {
      throw httpError(409, 'INSUFFICIENT_STOCK', 'Selected NGO does not have enough stock for this request');
    }
    return {
      ngoId: ngo.ngoId,
      name: ngo.name || 'NGO',
      region: ngo.region || request.region || '',
      latitude: pickup.latitude,
      longitude: pickup.longitude,
      distanceKm: ngoDistanceKm,
      availableQuantity,
    };
  }

  async function findVolunteerCandidates(request, ngo) {
    const pickup = pointFor(ngo);
    if (!pickup) {
      throw httpError(422, 'NGO_LOCATION_REQUIRED', 'NGO coordinates are required for auto-assignment');
    }

    let available;
    try {
      available = await serviceClient.getVolunteers(request.region, 'AVAILABLE');
    } catch (err) {
      logger?.warn?.('Auto-dispatch volunteer lookup failed', { error: err.message, requestId: request.requestId });
      throw httpError(502, 'VOLUNTEER_LOOKUP_FAILED', 'Could not load available volunteers');
    }

    const activeIds = await activeVolunteerIds();
    const dropoff = pointFor(request);
    const seen = new Set();
    const candidates = [];
    for (const volunteer of available || []) {
      if (!volunteer?.volunteerId) continue;
      if (volunteer.availability && volunteer.availability !== 'AVAILABLE') continue;
      if (volunteer.reservedForRequestId) continue;
      const volunteerId = normalizeVolunteerId(volunteer.volunteerId);
      if (seen.has(volunteerId) || activeIds.has(volunteerId)) continue;
      const location = pointFor(volunteer);
      if (!location) continue;
      seen.add(volunteerId);
      candidates.push({
        volunteerId,
        name: volunteer.name || 'Available volunteer',
        region: volunteer.region || request.region || '',
        distanceKm: distanceKm(location, pickup),
        dropoffDistanceKm: distanceKm(location, dropoff),
      });
    }

    candidates.sort((a, b) => (
      compareNullableNumber(a.distanceKm, b.distanceKm)
      || compareNullableNumber(a.dropoffDistanceKm, b.dropoffDistanceKm)
      || a.name.localeCompare(b.name)
      || a.volunteerId.localeCompare(b.volunteerId)
    ));
    return candidates;
  }

  async function autoAssign({ requestId, ngoId, actorId }) {
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (!APPROVABLE.includes(request.status)) {
      throw httpError(409, 'INVALID_STATE', `Cannot approve request in state ${request.status}`);
    }
    if (!pointFor(request)) {
      throw httpError(422, 'REQUEST_LOCATION_REQUIRED', 'Request coordinates are required for auto-assignment');
    }

    const ngo = await resolveNgo(request, ngoId);
    const candidates = await findVolunteerCandidates(request, ngo);
    if (candidates.length === 0) {
      throw httpError(422, 'NO_ELIGIBLE_VOLUNTEER', 'No available volunteer has coordinates for auto-assignment');
    }

    let lastConflict = null;
    for (const candidate of candidates) {
      try {
        const result = await approvalService.approve({
          requestId,
          ngoId: ngo.ngoId,
          volunteerId: candidate.volunteerId,
          volunteerName: candidate.name,
          actorId,
        });
        return {
          ...result,
          selection: {
            ngoId: ngo.ngoId,
            ngoName: ngo.name,
            ngoDistanceKm: ngo.distanceKm,
            availableQuantity: ngo.availableQuantity,
            volunteerId: candidate.volunteerId,
            volunteerName: candidate.name,
            volunteerDistanceKm: candidate.distanceKm,
            dropoffDistanceKm: candidate.dropoffDistanceKm,
          },
        };
      } catch (err) {
        if (isVolunteerConflict(err)) {
          lastConflict = err;
          continue;
        }
        throw err;
      }
    }

    const err = httpError(409, 'VOLUNTEER_ALREADY_ASSIGNED', 'No available volunteer could be reserved');
    if (lastConflict?.details) err.details = lastConflict.details;
    throw err;
  }

  return { autoAssign, findNearestNgo, findVolunteerCandidates };
}
