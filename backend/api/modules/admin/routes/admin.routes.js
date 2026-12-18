import express from 'express';
import { z } from 'zod';
import { asyncHandler, identity, requireUser, requireRole } from '../lib/http.js';
const verifySchema = z.object({ status: z.enum(['VERIFIED','REJECTED']), reason: z.string().optional() });
const approveSchema = z.object({ requestId: z.string().min(1), ngoId: z.string().min(1), volunteerId: z.string().min(1), volunteerName: z.string().optional(), taskToken: z.string().optional() });
const rejectSchema = z.object({ requestId: z.string().min(1), reason: z.string().optional(), taskToken: z.string().optional() });
const openForClaimSchema = z.object({ ngoId: z.string().min(1) });
const autoAssignSchema = z.object({ ngoId: z.string().min(1).optional() });
const userRoleSchema = z.object({ role: z.enum(['CITIZEN', 'VOLUNTEER', 'NGO', 'ADMIN']) });
const parse = (schema, data) => { const r = schema.safeParse(data); if(!r.success){ const e=new Error(r.error.issues.map(i=>i.message).join('; ')); e.status=400; e.code='VALIDATION_ERROR'; throw e;} return r.data; };

function internalOnly(config) {
  return (req,res,next)=>{ if(req.headers['x-internal-secret']!==config.internalServiceSecret) return res.status(403).json({error:{code:'FORBIDDEN',message:'Invalid internal secret',correlationId:req.correlationId}}); return next(); };
}

export function createAdminRoutes({ service, config = {} }) {
  const router = express.Router();
  const adminOnly = [identity, requireUser, requireRole('ADMIN','NGO')];
  const adminStrict = [identity, requireUser, requireRole('ADMIN')];

  router.get('/api/admin/users', ...adminStrict, asyncHandler(async (_req,res)=> res.json({ users: await service.listUsers() })));
  router.patch('/api/admin/users/:userId/role', ...adminStrict, asyncHandler(async (req,res)=> {
    const body = parse(userRoleSchema, req.body);
    res.json({ user: await service.updateUserRole(req.params.userId, body, req.user) });
  }));
  router.get('/api/admin/intelligence', ...adminStrict, asyncHandler(async (req,res)=> res.json(await service.platformIntelligence(req.user))));

  router.get('/api/admin/ngos/pending', ...adminStrict, asyncHandler(async (req,res)=> res.json({ ngos: await service.pendingNgos() })));
  router.post('/api/admin/ngos/:ngoId/verify', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json({ ngo: await service.verifyNgo(req.params.ngoId, parse(verifySchema, req.body), req.user) })));
  router.get('/api/admin/ngos/:ngoId/documents/download-url', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json(await service.ngoDocumentDownloadUrl(req.params.ngoId, req.query.key, req.user))));
  router.get('/api/admin/recommendations/pending', ...adminOnly, asyncHandler(async (req,res)=> res.json({ requests: await service.pendingRecommendations(req.user) })));
  router.post('/api/admin/recommendations/:requestId/approve', ...adminOnly, asyncHandler(async (req,res)=> res.json(await service.approve({ ...parse(approveSchema,{...req.body, requestId:req.params.requestId}), }, req.user))));
  router.post('/api/admin/recommendations/:requestId/open-for-claim', ...adminOnly, asyncHandler(async (req,res)=> {
    const body = parse(openForClaimSchema, req.body);
    res.json(await service.openForClaim({ requestId: req.params.requestId, ngoId: body.ngoId }, req.user));
  }));
  router.post('/api/admin/recommendations/:requestId/auto-assign', ...adminOnly, asyncHandler(async (req,res)=> {
    const body = parse(autoAssignSchema, req.body);
    res.json(await service.autoAssign({ requestId: req.params.requestId, ...body }, req.user));
  }));
  router.post('/api/admin/recommendations/:requestId/reject', ...adminOnly, asyncHandler(async (req,res)=> res.json({ request: await service.reject({ ...parse(rejectSchema,{...req.body, requestId:req.params.requestId}) }, req.user) })));
  router.get('/api/admin/operations/overview', ...adminStrict, asyncHandler(async (req,res)=> res.json(await service.overview())));
  router.get('/api/admin/system/health', ...adminStrict, asyncHandler(async (_req,res)=> {
    let aiProbe = { configured: Boolean(config.aiServiceUrl), url: config.aiServiceUrl || null, reachable: false, status: config.aiServiceUrl ? 'unreachable' : 'not_configured', mode: null, error: null };
    if (config.aiServiceUrl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const response = await fetch(`${String(config.aiServiceUrl).replace(/\/$/, '')}/health`, { signal: controller.signal });
        const body = await response.json().catch(() => ({}));
        aiProbe = {
          configured: true,
          url: config.aiServiceUrl,
          reachable: response.ok && body?.status === 'ok',
          status: response.ok ? (body?.status || 'unknown') : `http_${response.status}`,
          mode: body?.aiMode || null,
          appEnv: body?.appEnv || null,
          error: response.ok ? null : `AI service responded with HTTP ${response.status}`,
        };
      } catch (err) {
        aiProbe.error = err.name === 'AbortError' ? 'Health probe timed out after 2.5s' : (err.message || 'AI service unreachable');
      } finally {
        clearTimeout(timer);
      }
    }
    res.json({
      api: {
        status: 'UP',
        service: config.serviceName || 'warmthos-api',
        appEnv: config.appEnv || 'unknown',
        authMode: config.authMode || (config.isLocal ? 'local' : 'aws'),
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
      },
      ai: aiProbe,
      services: { auth: 'in-process', relief: 'in-process', admin: 'in-process', notifications: 'in-process', audit: 'in-process' },
      tables: Object.keys(config.tables || {}),
      buckets: Object.keys(config.buckets || {}),
    });
  }));
  router.get('/api/admin/audit-logs', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json({ logs: await service.listAudit({ limit: Number(req.query.limit)||100, action: req.query.action, entityType: req.query.entityType, actorId: req.query.actorId, entityId: req.query.entityId, from: req.query.from, to: req.query.to }) })));
  router.post('/api/admin/reports/export', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json(await service.exportReport(req.user))));

  router.post('/internal/admin/checks/pending-sla', internalOnly(config), asyncHandler(async (_req,res)=> res.json(await service.checkPendingSla())));

  return router;
}
