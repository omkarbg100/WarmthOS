import { haversineKm } from '../lib/geo.js';

export function createMatchingValidationService({ config, repositories, serviceClient, logger }) {
  const { inventory } = repositories;

  async function validate(request, { ngoId, volunteerId }) {
    const checks = [];
    let ngo = null;
    let distanceKm = null;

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
        distanceKm = haversineKm(
          { latitude: request.latitude, longitude: request.longitude },
          ngo,
        );
        const radius = ngo.coverageRadiusKm ?? 50;
        checks.push({
          name: 'within_coverage',
          passed: distanceKm !== null && distanceKm <= radius,
          detail: `${distanceKm}km <= ${radius}km`,
        });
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
      checks.push({ name: 'volunteer_available', passed: true, detail: volunteerId });
    } else {
      checks.push({ name: 'volunteer_available', passed: false, detail: 'No volunteer selected' });
    }

    const valid = checks.every((c) => c.passed);
    logger.info('Matching validation', { requestId: request.requestId, ngoId, valid });
    return { valid, checks, ngo, distanceKm };
  }

  return { validate };
}
