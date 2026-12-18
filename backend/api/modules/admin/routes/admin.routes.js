import express from 'express';
import { z } from 'zod';
import { asyncHandler, identity, requireUser, requireRole } from '../lib/http.js';
const verifySchema = z.object({ status: z.enum(['VERIFIED','REJECTED']), reason: z.string().optional() });
const approveSchema = z.object({ requestId: z.string().min(1), ngoId: z.string().min(1), volunteerId: z.string().min(1), volunteerName: z.string().optional(), taskToken: z.string().optional() });
const rejectSchema = z.object({ requestId: z.string().min(1), reason: z.string().optional(), taskToken: z.string().optional() });
const openForClaimSchema = z.object({ ngoId: z.string().min(1) });
const parse = (schema, data) => { const r = schema.safeParse(data); if(!r.success){ const e=new Error(r.error.issues.map(i=>i.message).join('; ')); e.status=400; e.code='VALIDATION_ERROR'; throw e;} return r.data; };

function internalOnly(config) {
  return (req,res,next)=>{ if(req.headers['x-internal-secret']!==config.internalServiceSecret) return res.status(403).json({error:{code:'FORBIDDEN',message:'Invalid internal secret',correlationId:req.correlationId}}); return next(); };
}

export function createAdminRoutes({ service, config = {} }) {
  const router = express.Router();
  const adminOnly = [identity, requireUser, requireRole('ADMIN','NGO')];

  router.get('/api/admin/ngos/pending', ...adminOnly, asyncHandler(async (req,res)=> res.json({ ngos: await service.pendingNgos() })));
  router.post('/api/admin/ngos/:ngoId/verify', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json({ ngo: await service.verifyNgo(req.params.ngoId, parse(verifySchema, req.body), req.user) })));
  router.get('/api/admin/ngos/:ngoId/documents/download-url', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json(await service.ngoDocumentDownloadUrl(req.params.ngoId, req.query.key, req.user))));
  router.get('/api/admin/recommendations/pending', ...adminOnly, asyncHandler(async (req,res)=> res.json({ requests: await service.pendingRecommendations(req.user) })));
  router.post('/api/admin/recommendations/:requestId/approve', ...adminOnly, asyncHandler(async (req,res)=> res.json(await service.approve({ ...parse(approveSchema,{...req.body, requestId:req.params.requestId}), }, req.user))));
  router.post('/api/admin/recommendations/:requestId/open-for-claim', ...adminOnly, asyncHandler(async (req,res)=> {
    const body = parse(openForClaimSchema, req.body);
    res.json(await service.openForClaim({ requestId: req.params.requestId, ngoId: body.ngoId }, req.user));
  }));
  router.post('/api/admin/recommendations/:requestId/reject', ...adminOnly, asyncHandler(async (req,res)=> res.json({ request: await service.reject({ ...parse(rejectSchema,{...req.body, requestId:req.params.requestId}) }, req.user) })));
  router.get('/api/admin/operations/overview', ...adminOnly, asyncHandler(async (req,res)=> res.json(await service.overview())));
  router.get('/api/admin/audit-logs', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json({ logs: await service.listAudit({ limit: Number(req.query.limit)||100, action: req.query.action, entityType: req.query.entityType, actorId: req.query.actorId, entityId: req.query.entityId, from: req.query.from, to: req.query.to }) })));
  router.post('/api/admin/reports/export', identity, requireUser, requireRole('ADMIN'), asyncHandler(async (req,res)=> res.json(await service.exportReport(req.user))));

  router.post('/internal/admin/checks/pending-sla', internalOnly(config), asyncHandler(async (_req,res)=> res.json(await service.checkPendingSla())));

  return router;
}
