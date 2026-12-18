import express from 'express';
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  ngoRegistrationSchema,
  ngoUpdateSchema,
  ngoTeamMemberSchema,
  uploadUrlSchema,
  volunteerProfileSchema,
  availabilitySchema,
  nearbyNgoQuerySchema,
  verifyNgoSchema,
  formatZodError,
} from '../validators/authValidator.js';
import { asyncHandler, identity, requireUser, requireRole, internalOnly } from '../lib/http.js';

function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const err = new Error(formatZodError(result.error));
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return result.data;
}

export function createAuthRoutes({ config, service }) {
  const router = express.Router();
  const internal = internalOnly(config);

  // ── Protected ────────────────────────────────────────────────────────────
  router.get(
    '/api/public/shelters',
    asyncHandler(async (_req, res) => {
      res.json({ shelters: await service.listPublicShelters() });
    }),
  );

  router.get(
    '/api/auth/volunteers',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      res.json({ volunteers: await service.listVolunteers({ region: req.query.region, availability: req.query.availability }) });
    }),
  );

  router.post(
    '/api/auth/register',
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.registerUser(parse(registerSchema, req.body)));
    }),
  );

  router.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      res.json(await service.loginUser(parse(loginSchema, req.body)));
    }),
  );

  router.post(
    '/api/auth/sync',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const identityInput = {
        userId: req.user.userId,
        email: req.user.email,
        role: req.user.role || req.body?.role,
        name: req.body?.name,
        ngoIds: req.user.ngoIds,
      };
      res.json({ user: await service.syncUser(identityInput) });
    }),
  );

  router.get(
    '/api/auth/me',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ user: await service.getProfile(req.user.userId) });
    }),
  );

  router.post(
    '/api/auth/refresh',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json(await service.refreshSession(req.user.userId));
    }),
  );

  router.get(
    '/api/auth/me/ngos',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      res.json({ ngos: await service.listUserNgos(req.user.userId) });
    }),
  );

  router.patch(
    '/api/auth/me',
    identity,
    requireUser,
    asyncHandler(async (req, res) => {
      const patch = parse(updateProfileSchema, req.body);
      res.json({ user: await service.updateProfile(req.user.userId, patch) });
    }),
  );

  router.post(
    '/api/auth/ngos',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const input = parse(ngoRegistrationSchema, req.body);
      res.status(201).json(await service.registerNgo(req.user.userId, input));
    }),
  );

  router.get(
    '/api/auth/ngos',
    identity,
    requireUser,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      res.json({ ngos: await service.listNgos(req.query.status) });
    }),
  );

  router.get(
    '/api/auth/ngos/:ngoId',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      res.json({ ngo: await service.getNgoForUser(req.user, req.params.ngoId) });
    }),
  );

  router.patch(
    '/api/auth/ngos/:ngoId',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const patch = parse(ngoUpdateSchema, req.body);
      res.json({ ngo: await service.updateNgo(req.user, req.params.ngoId, patch) });
    }),
  );

  router.get(
    '/api/auth/ngos/:ngoId/team',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      res.json({ members: await service.listNgoTeam(req.user, req.params.ngoId) });
    }),
  );

  router.post(
    '/api/auth/ngos/:ngoId/team',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const { email } = parse(ngoTeamMemberSchema, req.body);
      res.status(201).json({ member: await service.addNgoTeamMember(req.user, req.params.ngoId, email) });
    }),
  );

  router.delete(
    '/api/auth/ngos/:ngoId/team/:userId',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      res.json({ member: await service.removeNgoTeamMember(req.user, req.params.ngoId, req.params.userId) });
    }),
  );

  router.get(
    '/api/auth/volunteers/me',
    identity,
    requireUser,
    requireRole('VOLUNTEER'),
    asyncHandler(async (req, res) => {
      res.json({ volunteer: await service.getVolunteerProfile(req.user.userId) });
    }),
  );

  router.post(
    '/api/auth/ngos/:ngoId/documents/upload-url',
    identity,
    requireUser,
    requireRole('NGO', 'ADMIN'),
    asyncHandler(async (req, res) => {
      const input = parse(uploadUrlSchema, req.body);
      res.json(await service.createNgoUploadUrl(req.user.userId, req.params.ngoId, input));
    }),
  );

  router.post(
    '/api/auth/volunteers/profile',
    identity,
    requireUser,
    requireRole('VOLUNTEER'),
    asyncHandler(async (req, res) => {
      const input = parse(volunteerProfileSchema, req.body);
      res.status(201).json({ volunteer: await service.upsertVolunteer(req.user.userId, input) });
    }),
  );

  router.patch(
    '/api/auth/volunteers/availability',
    identity,
    requireUser,
    requireRole('VOLUNTEER'),
    asyncHandler(async (req, res) => {
      const { availability } = parse(availabilitySchema, req.body);
      res.json({ volunteer: await service.setAvailability(req.user.userId, availability) });
    }),
  );

  // ── Internal (service-to-service) ──────────────────────────────────────────
  router.get(
    '/internal/auth/ngos',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ ngos: await service.listNgos(req.query.status) });
    }),
  );

  router.get(
    '/internal/auth/ngos/nearby',
    internal,
    asyncHandler(async (req, res) => {
      const query = parse(nearbyNgoQuerySchema, req.query);
      res.json({ ngos: await service.findNearbyNgos(query) });
    }),
  );

  router.get(
    '/internal/auth/ngos/:ngoId',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ ngo: await service.getNgo(req.params.ngoId) });
    }),
  );

  router.post(
    '/internal/auth/ngos/:ngoId/verify',
    internal,
    asyncHandler(async (req, res) => {
      const { status, reason } = parse(verifyNgoSchema, req.body);
      const actorId = req.headers['x-user-id'] || 'system';
      res.json({ ngo: await service.verifyNgo(req.params.ngoId, { status, reason }, actorId) });
    }),
  );

  router.get(
    '/internal/auth/users/:userId',
    internal,
    asyncHandler(async (req, res) => {
      res.json({ user: await service.getProfile(req.params.userId) });
    }),
  );

  router.get(
    '/internal/auth/volunteers',
    internal,
    asyncHandler(async (req, res) => {
      const { region, availability } = req.query;
      res.json({ volunteers: await service.listAvailableVolunteers(region, availability || 'AVAILABLE') });
    }),
  );

  return router;
}
