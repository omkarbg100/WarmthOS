import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function configureXRay(app, serviceName) {
  if (process.env.ENABLE_XRAY !== 'true') return { app, xray: null };

  try {
    const XRay = require('aws-xray-sdk');
    XRay.configure({ serviceName });
    app.use(XRay.express.openSegment(serviceName));
    return { app, xray: XRay };
  } catch (err) {
    console.warn(JSON.stringify({ level: 'warn', service: serviceName, message: 'X-Ray unavailable', error: err.message }));
    return { app, xray: null };
  }
}

export function finalizeXRay(app, xray) {
  if (!xray) return app;
  app.use(xray.express.closeSegment());
  return app;
}
