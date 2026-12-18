import { CalculateRouteCommand } from '@aws-sdk/client-location';
import { haversineKm } from '../lib/geo.js';

const APPROVABLE_REQUEST_STATES = ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL'];

export function createMatchingValidationService({ config, repositories, serviceClient, logger, locationClient }) {
  const { inventory } = repositories;

  async function calculateDistanceKm(a, b) {
    const fallback = haversineKm(a, b);
    if (config.isLocal || !locationClient || !config.locationRouteCalculator || fallback === null) return fallback;
    try {
      const resp = await locationClient.send(
        new CalculateRouteCommand({
          CalculatorName: config.locationRouteCalculator,
          DeparturePosition: [a.longitude, a.latitude],
          DestinationPosition: [b.longitude, b.latitude],
          TravelMode: 'Car',
        }),
      );
      const routeKm = resp?.Legs?.[0]?.Distance ?? resp?.Summary?.Distance ?? null;
      return typeof routeKm === 'number' ? Math.round(routeKm * 100) / 100 : fallback;
    } catch (err) {
      logger.warn('Location route calculation failed; using Haversine fallback', { error: err.message });
      return fallback;
    }
  }

  async function validate(request, {
    ngoId,
    volunteerId,
    requireVolunteer = true,
    allowedStatuses = APPROVABLE_REQUEST_STATES,
  }) {
    const checks = [];
    let ngo = null;
    let distanceKm = null;

    checks.push({
      name: 'request_eligible',
      passed: allowedStatuses.includes(request.status) && Number(request.quantity) > 0,
      detail: `status=${request.status} quantity=${request.quantity}`,
    });

    try {
      ngo = await serviceClient.getNgo(ngoId);
      checks.push({ name: 'ngo_exists', passed: true, detail: ngo.name });
    } catch (err) {
      checks.push({ name: 'ngo_exists', passed: false, detail: err.message });
    }

    if (ngo) {
      checks.push({
        name: 'ngo_verified',
        passed: ngo.verificationStatus === 'VERIFIED',
        detail: ngo.verificationStatus,
      });
      if (ngo.latitude != null && request.latitude != null) {
        distanceKm = await calculateDistanceKm(
          { latitude: request.latitude, longitude: request.longitude },
          ngo,
        );
        const radius = ngo.coverageRadiusKm ?? 50;
        checks.push({
          name: 'within_coverage',
          passed: distanceKm !== null && distanceKm <= radius,
          detail: `${distanceKm}km <= ${radius}km`,
        });
      } else {
        checks.push({ name: 'within_coverage', passed: false, detail: 'Missing coordinates' });
      }
    }

    const stock = await inventory.get(ngoId, request.assistanceType);
    const available = stock?.availableQuantity || 0;
    checks.push({
      name: 'inventory_sufficient',
      passed: available >= request.quantity,
      detail: `${available} >= ${request.quantity}`,
    });

    if (volunteerId) {
      let volunteerAvailable = false;
      let volunteerDetail = volunteerId;
      try {
        const volunteers = await serviceClient.getVolunteers(request.region);
        volunteerAvailable = volunteers.some(
          (v) => v.volunteerId === volunteerId || v.volunteerId === `vol_${volunteerId}` || `vol_${v.userId}` === volunteerId,
        );
        volunteerDetail = `${volunteerId}: ${volunteers.length} available volunteer(s) in region`;
      } catch (err) {
        volunteerDetail = `${volunteerId}: volunteer check failed (${err.message})`;
      }
      checks.push({ name: 'volunteer_available', passed: volunteerAvailable, detail: volunteerDetail });
    } else if (requireVolunteer) {
      checks.push({ name: 'volunteer_available', passed: false, detail: 'No volunteer selected' });
    }

    const valid = checks.every((c) => c.passed);
    logger.info('Matching validation', { requestId: request.requestId, ngoId, valid });
    return { valid, checks, ngo, distanceKm };
  }

  return { validate };
}
