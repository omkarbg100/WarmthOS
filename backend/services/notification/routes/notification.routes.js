import express from 'express';
import { asyncHandler, identity, requireUser, internalOnly } from '../lib/http.js';
export function createNotificationRoutes({ service, config = {} }) {
  const router = express.Router();
  router.get('/api/notifications', identity, requireUser, asyncHandler(async (req,res)=> res.json({ notifications: await service.list(req.user.userId, [...(req.user.ngoIds || []), `vol_${req.user.userId}`, ...(req.user.role==='ADMIN' ? ['admins'] : [])]) })));
  router.patch('/api/notifications/:id/read', identity, requireUser, asyncHandler(async (req,res)=> res.json({ notification: await service.markRead(req.user.userId, req.params.id) })));
  router.post('/api/notifications/preferences', identity, requireUser, asyncHandler(async (req,res)=> {
    const body = req.body || {};
    const preferences = {
      email: body.email !== false,
      sms: body.sms === true,
      inApp: body.inApp !== false,
    };
    res.json({ preferences: await service.setPreferences(req.user.userId, preferences) }); }));
  router.post('/api/notifications/internal/publish', internalOnly(config), asyncHandler(async (req,res)=> { await service.handleMessage(req.body, `manual_${Date.now()}`); res.status(202).json({ accepted: true }); }));
  return router;
}
