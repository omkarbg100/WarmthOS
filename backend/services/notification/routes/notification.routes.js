import express from 'express';
import { asyncHandler, identity, requireUser } from '../lib/http.js';
export function createNotificationRoutes({ service }) {
  const router = express.Router();
  router.get('/api/notifications', identity, requireUser, asyncHandler(async (req,res)=> res.json({ notifications: await service.list(req.user.userId) })));
  router.patch('/api/notifications/:id/read', identity, requireUser, asyncHandler(async (req,res)=> res.json({ notification: await service.markRead(req.user.userId, req.params.id) })));
  router.post('/api/notifications/internal/publish', asyncHandler(async (req,res)=> { await service.handleMessage(req.body, `manual_${Date.now()}`); res.status(202).json({ accepted: true }); }));
  return router;
}
