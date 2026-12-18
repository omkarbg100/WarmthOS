import express from 'express';
import {
  createRequestSchema,
  uploadUrlSchema,
  inventoryUpsertSchema,
  recommendationSchema,
  approvalSchema,
  rejectSchema,
  assignmentStatusSchema,
  requestIdParamsSchema,
  boardQuerySchema,
  parse,
} from '../validators/reliefValidator.js';
import { asyncHandler, identity, requireRole, requireUser, internalOnly, httpError } from '../lib/http.js';

export function createReliefRoutes({ config, services }) {
  const {
    requestService,
    inventoryService,
    recommendationService,
    assignmentService,
    approvalService,
    blanketRunService,
  } = services;
  const router = express.Router();
  const internal = internalOnly(config);

  // ── Blanket Run live board ────────────────────────────────────────────────
  router.get(
    '/api/relief/blanket-run',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const query = parse(boardQuerySchema, req.query);
      res.json(await blanketRunService.getBoard(req.user, query));
    }),
  );

  router.post(
    '/api/relief/blanket-run/:requestId/claim',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const { requestId } = parse(requestIdParamsSchema, req.params);
      res.json(await blanketRunService.claim(requestId, req.user));
    }),
  );

  router.post(
    '/api/relief/blanket-run/:requestId/withdraw',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const { requestId } = parse(requestIdParamsSchema, req.params);
      res.json(await blanketRunService.withdraw(requestId, req.user));
    }),
  );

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
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      res.json(await inventoryService.regionalSummary(req.query.region, req.query.category));
    }),
  );

  router.get(
    '/api/relief/inventory/:ngoId',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const scope = Array.isArray(req.user.ngoIds) ? req.user.ngoIds : [];
      if (req.user.role === 'NGO' && !scope.includes(req.params.ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'You can only view your own NGO inventory');
      }
      res.json({ items: await inventoryService.getNgoInventory(req.params.ngoId) });
    }),
  );

  router.post(
    '/api/relief/inventory/:ngoId',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const input = parse(inventoryUpsertSchema, req.body);
      const scope = Array.isArray(req.user.ngoIds) ? req.user.ngoIds : [];
      if (req.user.role === 'NGO' && !scope.includes(req.params.ngoId)) {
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
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const scope = Array.isArray(req.user.ngoIds) ? req.user.ngoIds : [];
      if (req.query.requestId) {
        const rows = await recommendationService.listByRequest(req.query.requestId);
        return res.json({
          recommendations: req.user.role === 'NGO'
            ? rows.filter((recommendation) => scope.includes(recommendation.ngoId))
            : rows,
        });
      }
      const ngoId = req.query.ngoId || (req.user.role === 'NGO' ? scope[0] : null);
      if (!ngoId) throw httpError(400, 'NGO_REQUIRED', 'ngoId is required');
      if (req.user.role === 'NGO' && !scope.includes(ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this scope');
      }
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
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const input = parse(approvalSchema, req.body);
      if (req.user.role === 'NGO') {
        const scope = Array.isArray(req.user.ngoIds) ? req.user.ngoIds : [];
        if (!scope.includes(input.ngoId)) {
          throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this NGO scope');
        }
        const rows = await recommendationService.listByRequest(input.requestId).catch(() => []);
        if (!rows.some((recommendation) => recommendation.ngoId === input.ngoId)) {
          throw httpError(403, 'FORBIDDEN', 'NGO is not an authorized recommended recipient for this request');
        }
      }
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
      res.json({ assignment: await assignmentService.getById(req.params.id, req.user) });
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
  router.post(
    '/internal/relief/validate-request',
    internal,
    asyncHandler(async (req, res) => {
      const requestId = String(req.body?.requestId || '');
      const request = await requestService.getRequest(requestId, null);
      const valid = Boolean(request.requestId) && Number(request.quantity) > 0 && Boolean(request.assistanceType) && request.status === 'SUBMITTED';
      res.json({ valid, requestId, request, checks: { requestExists: true, quantityPositive: Number(request.quantity) > 0, assistanceTypePresent: Boolean(request.assistanceType), requestStateValid: request.status === 'SUBMITTED' } });
    }),
  );

  router.post(
    '/internal/relief/check-inventory',
    internal,
    asyncHandler(async (req, res) => {
      const requestId = String(req.body?.requestId || '');
      const rawRecommendation = req.body?.recommendation;
      let recommendation = rawRecommendation?.Body ?? rawRecommendation?.body ?? rawRecommendation?.ResponseBody ?? rawRecommendation ?? null;
      if (typeof recommendation === 'string') { try { recommendation = JSON.parse(recommendation); } catch { recommendation = null; } }
      const request = await requestService.getRequest(requestId, null);
      if (recommendation) {
        await recommendationService.apply({ ...recommendation, requestId });
      }
      const storedRecommendation = await recommendationService.listByRequest(requestId);
      const summaryReq = await requestService.getRequest(requestId, null);
      const checkedRequest = summaryReq;
      const rankedNgoIds = [
        ...storedRecommendation.map((r) => r.ngoId),
        ...(summaryReq.aiRecommendation?.rankedNgoIds || []),
        ...((recommendation?.rankedNgos || []).map((n) => n.ngoId)),
      ].filter(Boolean);
      const uniqueNgoIds = [...new Set(rankedNgoIds)];
      const inventoryRepo = services.repositories?.inventory;
      const checkedNgos = [];
      for (const ngoId of uniqueNgoIds) {
        const item = inventoryRepo ? await inventoryRepo.get(ngoId, checkedRequest.assistanceType) : null;
        const availableQuantity = item?.availableQuantity || 0;
        checkedNgos.push({ ngoId, availableQuantity, sufficient: availableQuantity >= checkedRequest.quantity });
      }
      const eligibleNgoIds = checkedNgos.filter((n) => n.sufficient).map((n) => n.ngoId);
      res.json({
        requestId,
        inventoryChecked: true,
        inventorySufficient: checkedNgos.length === 0 ? false : eligibleNgoIds.length > 0,
        checkedNgos,
        eligibleNgoIds,
        recommendationApplied: Boolean(recommendation),
      });
    }),
  );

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

  router.post(
    '/internal/relief/checks/low-inventory',
    internal,
    asyncHandler(async (_req, res) => {
      res.json(await inventoryService.checkLowInventory());
    }),
  );

  router.post(
    '/internal/relief/checks/expired-assignments',
    internal,
    asyncHandler(async (_req, res) => {
      res.json(await assignmentService.checkExpiredAssignments());
    }),
  );

  return router;
}
