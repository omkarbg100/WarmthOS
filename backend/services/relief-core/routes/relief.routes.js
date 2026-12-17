import express from 'express';
import {
  createRequestSchema,
  uploadUrlSchema,
  inventoryUpsertSchema,
  recommendationSchema,
  approvalSchema,
  rejectSchema,
  assignmentStatusSchema,
  parse,
} from '../validators/reliefValidator.js';
import { asyncHandler, identity, requireUser, internalOnly, httpError } from '../lib/http.js';

export function createReliefRoutes({ config, services }) {
  const {
    requestService,
    inventoryService,
    recommendationService,
    assignmentService,
    approvalService,
  } = services;
  const router = express.Router();
  const internal = internalOnly(config);

  // ── Requests ───────────────────────────────────────────────────────────────
  router.post(
    '/api/relief/requests',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const input = parse(createRequestSchema, req.body);
      res.status(201).json({ request: await requestService.createRequest(req.user, input) });
    }),
  );

  router.get(
    '/api/relief/requests',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ requests: await requestService.listRequests(req.user, req.query) });
    }),
  );

  router.get(
    '/api/relief/requests/:id',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ request: await requestService.getRequest(req.params.id, req.user) });
    }),
  );

  router.post(
    '/api/relief/requests/:id/upload-url',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const input = parse(uploadUrlSchema, req.body);
      res.json(await requestService.createUploadUrl(req.params.id, req.user, input));
    }),
  );

  // ── Inventory ──────────────────────────────────────────────────────────────
  router.get(
    '/api/relief/inventory/summary/regional',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json(await inventoryService.regionalSummary(req.query.region, req.query.category));
    }),
  );

  router.get(
    '/api/relief/inventory/:ngoId',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ items: await inventoryService.getNgoInventory(req.params.ngoId) });
    }),
  );

  router.post(
    '/api/relief/inventory/:ngoId',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const input = parse(inventoryUpsertSchema, req.body);
      if (
        req.user.role === 'NGO' &&
        !req.user.ngoIds.includes(req.params.ngoId)
      ) {
        throw httpError(403, 'FORBIDDEN', 'You can only manage your own NGO inventory');
      }
      const item = await inventoryService.upsert(req.params.ngoId, input, req.user.userId);
      res.status(201).json({ item });
    }),
  );

  // ── Recommendations ────────────────────────────────────────────────────────
  router.get(
    '/api/relief/recommendations',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      if (req.query.requestId) {
        return res.json({ recommendations: await recommendationService.listByRequest(req.query.requestId) });
      }
      const ngoId = req.query.ngoId || req.user.ngoIds[0];
      if (!ngoId) throw httpError(400, 'NGO_REQUIRED', 'ngoId is required');
      return res.json({
        recommendations: await recommendationService.listByNgo(ngoId, req.query.status || 'PENDING_APPROVAL'),
      });
    }),
  );

  // ── Assignments ────────────────────────────────────────────────────────────
  router.post(
    '/api/relief/assignments',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const input = parse(approvalSchema, req.body);
      const result = await approvalService.approve({ ...input, actorId: req.user.userId });
      res.status(201).json(result);
    }),
  );

  router.get(
    '/api/relief/assignments',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ assignments: await assignmentService.list(req.user, req.query) });
    }),
  );

  router.get(
    '/api/relief/assignments/:id',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ assignment: await assignmentService.getById(req.params.id) });
    }),
  );

  router.patch(
    '/api/relief/assignments/:id/status',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const { status } = parse(assignmentStatusSchema, req.body);
      res.json({ assignment: await assignmentService.updateStatus(req.params.id, status, req.user) });
    }),
  );

  router.post(
    '/api/relief/assignments/:id/proof-url',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const input = parse(uploadUrlSchema, req.body);
      res.json(await assignmentService.proofUrl(req.params.id, req.user, input));
    }),
  );

  // ── Internal (AI tools / workflow / admin callbacks) ───────────────────────
  router.get(
    '/internal/relief/requests',
    internal,
    asyncHandler(async (req, res) => {
      const status = req.query.status || 'PENDING_APPROVAL';
      res.json({ requests: await services.requestService.listByStatus(status) });
    }),
  );

  router.get(
    '/internal/relief/requests/:id',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ request: await requestService.getRequest(req.params.id, null) });
    }),
  );

  router.get(
    '/internal/relief/inventory/summary/regional',
    internal,
    asyncHandler(async (req, res) => {
      res.json(await inventoryService.regionalSummary(req.query.region, req.query.category));
    }),
  );

  router.get(
    '/internal/relief/inventory/:ngoId',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ items: await inventoryService.getNgoInventory(req.params.ngoId) });
    }),
  );

  router.get(
    '/internal/relief/inventory/:ngoId/:category',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ item: await inventoryService.getItem(req.params.ngoId, req.params.category) });
    }),
  );

  router.post(
    '/internal/relief/recommendations',
    internal,
    asyncHandler(async (req, res) => {
      const input = parse(recommendationSchema, req.body);
      res.status(201).json({ request: await recommendationService.apply(input) });
    }),
  );

  router.get(
    '/internal/relief/recommendations/:requestId',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ recommendations: await recommendationService.listByRequest(req.params.requestId) });
    }),
  );

  router.post(
    '/internal/relief/approve',
    internal,
    asyncHandler(async (req, res) => {
      const input = parse(approvalSchema, req.body);
      res.json(await approvalService.approve(input));
    }),
  );

  router.post(
    '/internal/relief/reject',
    internal,
    asyncHandler(async (req, res) => {
      const input = parse(rejectSchema, req.body);
      res.json({ request: await approvalService.reject(input) });
    }),
  );

  return router;
}
