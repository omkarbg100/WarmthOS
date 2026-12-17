import { createRemoteJWKSet, jwtVerify } from 'jose';

const STRIPPED_HEADERS = [
  'x-user-id',
  'x-user-role',
  'x-user-email',
  'x-ngo-ids',
  'x-internal-secret',
];

export function stripIdentityHeaders(req, _res, next) {
  for (const header of STRIPPED_HEADERS) {
    delete req.headers[header];
  }
  next();
}

export function createRequireAuth(config) {
  const jwks =
    config.authMode === 'aws' && config.cognitoIssuer
      ? createRemoteJWKSet(new URL(`${config.cognitoIssuer.replace(/\/$/, '')}/.well-known/jwks.json`))
      : null;
  const secretKey = new TextEncoder().encode(config.jwtSecret);

  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Missing Bearer token', correlationId: req.correlationId },
      });
    }

    const token = authHeader.slice(7).trim();
    try {
      const { payload } = jwks
        ? await jwtVerify(token, jwks, { issuer: config.cognitoIssuer })
        : await jwtVerify(token, secretKey);

      const groups = payload['cognito:groups'];
      req.user = {
        userId: payload.sub || payload.userId,
        role: payload.role || payload['custom:role'] || (Array.isArray(groups) ? groups[0] : 'CITIZEN'),
        email: payload.email || '',
        ngoIds: Array.isArray(payload.ngoIds) ? payload.ngoIds : [],
      };
      return next();
    } catch {
      return res.status(401).json({
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired token', correlationId: req.correlationId },
      });
    }
  };
}
