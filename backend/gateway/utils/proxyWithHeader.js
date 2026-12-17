import crypto from 'node:crypto';
import proxy from 'express-http-proxy';

export function proxyWithHeader(targetUrl, config) {
  return proxy(targetUrl, {
    proxyReqPathResolver: (req) => req.originalUrl,
    proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
      proxyReqOpts.headers['x-correlation-id'] = srcReq.correlationId || '';
      proxyReqOpts.headers['x-internal-secret'] = config.internalServiceSecret;
      if (srcReq.headers['x-amzn-trace-id']) proxyReqOpts.headers['x-amzn-trace-id'] = srcReq.headers['x-amzn-trace-id'];
      if (process.env.ENABLE_XRAY === 'true' && !srcReq.headers['x-amzn-trace-id']) {
        const root = `1-${Math.floor(Date.now() / 1000).toString(16)}-${crypto.randomBytes(12).toString('hex')}`;
        proxyReqOpts.headers['x-amzn-trace-id'] = `Root=${root};Sampled=1`;
      }
      if (srcReq.user) {
        proxyReqOpts.headers['x-user-id'] = srcReq.user.userId || '';
        proxyReqOpts.headers['x-user-role'] = srcReq.user.role || '';
        proxyReqOpts.headers['x-user-email'] = srcReq.user.email || '';
        proxyReqOpts.headers['x-ngo-ids'] = (srcReq.user.ngoIds || []).join(',');
      }
      return proxyReqOpts;
    },
    proxyErrorHandler: (err, res, next) => {
      if (res.headersSent) return next(err);
      return res.status(502).json({
        error: { code: 'BAD_GATEWAY', message: `Upstream error: ${err.message}` },
      });
    },
  });
}
