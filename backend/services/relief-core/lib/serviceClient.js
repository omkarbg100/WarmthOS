export function createServiceClient({ config, logger }) {
  async function call(baseUrl, path, { method = 'GET', body } = {}) {
    const url = `${baseUrl.replace(/\/$/, '')}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(url, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': config.internalServiceSecret,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await resp.text();
      const data = text ? JSON.parse(text) : {};
      if (!resp.ok) {
        const message = data?.error?.message || `Upstream ${resp.status}`;
        const err = new Error(message);
        err.status = resp.status >= 500 ? 502 : resp.status;
        err.code = 'UPSTREAM_ERROR';
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getNgo: (ngoId) => call(config.services.auth, `/internal/auth/ngos/${ngoId}`).then((d) => d.ngo),
    getNearbyNgos: (query) =>
      call(config.services.auth, `/internal/auth/ngos/nearby?${new URLSearchParams(query)}`).then(
        (d) => d.ngos || [],
      ),
    getVolunteers: (region) =>
      call(
        config.services.auth,
        `/internal/auth/volunteers?${new URLSearchParams({ region, availability: 'AVAILABLE' })}`,
      ).then((d) => d.volunteers || []),
    call,
  };
}
