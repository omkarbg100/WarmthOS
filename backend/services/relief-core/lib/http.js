import crypto from 'node:crypto';

export function correlation(req, res, next) {
  const id = req.headers['x-correlation-id'] || `corr_${crypto.randomUUID()}`;
  req.correlationId = id;
  req.headers['x-correlation-id'] = id;
  res.setHeader('x-correlation-id', id);
  next();
}

export function identity(req, _res, next) {
  const ngoHeader = req.headers['x-ngo-ids'] || '';
  req.user = {
    userId: req.headers['x-user-id'] || '',
    role: req.headers['x-user-role'] || '',
    email: req.headers['x-user-email'] || '',
    ngoIds: ngoHeader ? String(ngoHeader).split(',').filter(Boolean) : [],
  };
  next();
}

export function requireUser(req, res, next) {
  if (!req.user?.userId) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Missing user identity', correlationId: req.correlationId },
    });
  }
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Insufficient role', correlationId: req.correlationId },
      });
    }
    return next();
  };
}

export function internalOnly(config) {
  return (req, res, next) => {
    if (req.headers['x-internal-secret'] !== config.internalServiceSecret) {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Invalid internal secret', correlationId: req.correlationId },
      });
    }
    return next();
  };
}

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) logger.error(err.message, { stack: err.stack, correlationId: req.correlationId });
    const error = {
      code: err.code || (status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
      message: status === 500 ? 'Internal server error' : err.message,
      correlationId: req.correlationId,
    };
    if (err.details !== undefined) error.details = err.details;
    res.status(status).json({ error });
  };
}

export function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}
