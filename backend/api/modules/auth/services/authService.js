import { randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signLocalJwt } from '../lib/jwt.js';
import { haversineKm } from '../lib/geo.js';

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function publicUser(user) {
  if (!user) return null;
  const { passwordHash, ...rest } = user;
  return rest;
}

export function createAuthService({ config, repositories, s3, publicS3, logger }) {
  const { users, ngos, volunteers } = repositories;
  const now = () => new Date().toISOString();

  async function registerUser(input) {
    const email = input.email.toLowerCase();
    const existing = await users.getByEmail(email);
    if (existing) throw httpError(409, 'EMAIL_EXISTS', 'An account with this email already exists');

    const role = input.role || 'CITIZEN';
    if (role === 'ADMIN') {
      throw httpError(403, 'ADMIN_REGISTRATION_DISABLED', 'Admin accounts cannot be self-registered');
    }

    const userId = `usr_${randomUUID()}`;
    const user = {
      userId,
      email,
      name: input.name,
      role,
      phone: input.phone || '',
      region: input.region || '',
      ngoIds: input.ngoIds || [],
      passwordHash: hashPassword(input.password),
      preferences: { inApp: true },
      createdAt: now(),
      updatedAt: now(),
    };
    await users.put(user);
    logger.info('User registered', { userId, role: user.role });

    // In aws mode authentication is Cognito's job; registration here is profile sync only.
    const token = config.isLocal ? await signLocalJwt(config, user) : null;
    return { user: publicUser(user), token };
  }

  async function loginUser(input) {
    const user = await users.getByEmail(input.email.toLowerCase());
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw httpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    const token = await signLocalJwt(config, user);
    return { user: publicUser(user), token };
  }

  async function syncUser(identity) {
    let user = identity.userId ? await users.getById(identity.userId) : null;
    if (!user && identity.email) user = await users.getByEmail(identity.email);

    if (user) {
      const patch = {};
      if (identity.role && identity.role !== user.role) patch.role = identity.role;
      if (identity.ngoIds?.length) patch.ngoIds = identity.ngoIds;
      if (identity.email && identity.email !== user.email) patch.email = identity.email.toLowerCase();
      if (Object.keys(patch).length) user = await users.update(user.userId, patch);
      return publicUser(user);
    }

    const userId = identity.userId || `usr_${randomUUID()}`;
    user = {
      userId,
      email: (identity.email || '').toLowerCase(),
      name: identity.name || identity.email || 'WarmthOS User',
      role: identity.role || 'CITIZEN',
      phone: '',
      region: '',
      ngoIds: identity.ngoIds || [],
      preferences: { inApp: true },
      createdAt: now(),
      updatedAt: now(),
    };
    await users.put(user);
    logger.info('User synced from identity provider', { userId, role: user.role });
    return publicUser(user);
  }

  async function getProfile(userId) {
    const user = await users.getById(userId);
    if (!user) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
    return publicUser(user);
  }

  async function refreshSession(userId) {
    const user = await getProfile(userId);
    if (!config.isLocal) return { user };
    return { user, token: await signLocalJwt(config, user) };
  }

  async function listUserNgos(userId) {
    const user = await users.getById(userId);
    const ngoIds = Array.isArray(user?.ngoIds) ? user.ngoIds : [];
    const items = await Promise.all(ngoIds.map((ngoId) => ngos.getById(ngoId)));
    return items
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  async function updateProfile(userId, patch) {
    const updated = await users.update(userId, patch);
    if (!updated) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
    return publicUser(updated);
  }

  async function registerNgo(userId, input) {
    const ngoId = `ngo_${randomUUID()}`;
    const ngo = {
      ngoId,
      ownerUserId: userId,
      name: input.name,
      region: input.region,
      address: input.address || '',
      latitude: input.latitude,
      longitude: input.longitude,
      coverageRadiusKm: input.coverageRadiusKm ?? 25,
      categories: input.categories || [],
      contactEmail: input.contactEmail || '',
      contactPhone: input.contactPhone || '',
      verificationStatus: 'PENDING',
      documents: [],
      createdAt: now(),
      updatedAt: now(),
    };
    await ngos.put(ngo);
    const user = await users.getById(userId);
    let updatedUser = user;
    if (user) {
      const ngoIds = Array.from(new Set([...(user.ngoIds || []), ngoId]));
      updatedUser = await users.update(userId, { ngoIds });
    }
    logger.info('NGO registered', { ngoId, userId });
    const publicProfile = publicUser(updatedUser);
    const token = config.isLocal && publicProfile ? await signLocalJwt(config, publicProfile) : null;
    return { ngo, user: publicProfile, ...(token ? { token } : {}) };
  }

  async function getNgo(ngoId) {
    const ngo = await ngos.getById(ngoId);
    if (!ngo) throw httpError(404, 'NGO_NOT_FOUND', 'NGO not found');
    return ngo;
  }

  async function listNgos(status) {
    return status ? ngos.listByStatus(status) : ngos.scanAll();
  }

  async function createNgoUploadUrl(userId, ngoId, { fileName, contentType }) {
    const ngo = await getNgo(ngoId);
    if (ngo.ownerUserId !== userId) {
      throw httpError(403, 'FORBIDDEN', 'Only the NGO owner can upload documents');
    }
    const safeName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `ngo-documents/${ngoId}/${Date.now()}-${safeName}`;
    const command = new PutObjectCommand({
      Bucket: config.buckets.ngoDocuments,
      Key: key,
      ContentType: contentType,
    });
    const uploadUrl = await getSignedUrl(publicS3 || s3, command, {
      expiresIn: config.presignExpiresSec,
    });
    const documents = [...(ngo.documents || []), { key, fileName: safeName, uploadedAt: now() }];
    await ngos.update(ngoId, { documents });
    return { uploadUrl, key, bucket: config.buckets.ngoDocuments, expiresIn: config.presignExpiresSec };
  }

  async function upsertVolunteer(userId, input) {
    const volunteerId = `vol_${userId}`;
    const existing = await volunteers.getById(volunteerId);
    const base = {
      volunteerId,
      userId,
      name: input.name,
      region: input.region,
      latitude: input.latitude,
      longitude: input.longitude,
      skills: input.skills || [],
      vehicle: input.vehicle || '',
      availability: input.availability || 'AVAILABLE',
      updatedAt: now(),
    };
    if (existing) {
      return volunteers.update(volunteerId, base);
    }
    const volunteer = { ...base, createdAt: now() };
    await volunteers.put(volunteer);
    logger.info('Volunteer profile created', { volunteerId, userId });
    return volunteer;
  }

  async function setAvailability(userId, availability) {
    const volunteerId = `vol_${userId}`;
    const volunteer = await volunteers.getById(volunteerId);
    if (!volunteer) throw httpError(404, 'VOLUNTEER_NOT_FOUND', 'Volunteer profile not found');
    return volunteers.update(volunteerId, { availability });
  }

  async function verifyNgo(ngoId, { status, reason }, actorId) {
    const ngo = await getNgo(ngoId);
    const updated = await ngos.update(ngoId, {
      verificationStatus: status,
      verifiedBy: actorId || 'system',
      verifiedAt: now(),
      rejectionReason: status === 'REJECTED' ? reason || '' : '',
    });
    logger.info('NGO verification updated', { ngoId, status, actorId });
    return updated;
  }

  async function findNearbyNgos(query) {
    const all = await ngos.listByStatus(query.status || 'VERIFIED');
    const origin = { latitude: query.latitude, longitude: query.longitude };
    return all
      .filter((n) => {
        if (query.category && Array.isArray(n.categories) && n.categories.length) {
          if (!n.categories.includes(query.category)) return false;
        }
        return true;
      })
      .map((n) => ({ ...n, distanceKm: haversineKm(origin, n) }))
      .filter((n) => n.distanceKm !== null)
      .filter((n) => n.distanceKm <= (query.radiusKm ?? 50))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 20);
  }

  async function listAvailableVolunteers(region, availability = 'AVAILABLE') {
    if (!region) return [];
    return volunteers.listByRegionAvailability(region, availability);
  }

  return {
    registerUser,
    loginUser,
    syncUser,
    getProfile,
    refreshSession,
    listUserNgos,
    updateProfile,
    registerNgo,
    getNgo,
    listNgos,
    createNgoUploadUrl,
    upsertVolunteer,
    setAvailability,
    verifyNgo,
    findNearbyNgos,
    listAvailableVolunteers,
  };
}
