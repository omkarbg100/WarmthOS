export function createServiceClient({ authService }) {
  return {
    getNgo(ngoId) {
      return authService.getNgo(ngoId);
    },
    getNearbyNgos(query) {
      return authService.findNearbyNgos(query);
    },
    getVolunteers(region, availability = 'AVAILABLE') {
      return authService.listAvailableVolunteers(region, availability);
    },
    async call() {
      return {};
    },
  };
}
