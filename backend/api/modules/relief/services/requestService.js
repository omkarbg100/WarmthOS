import { randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  SearchPlaceIndexForTextCommand,
} from '@aws-sdk/client-location';
import { httpError } from '../lib/http.js';
import { regionFallback } from '../lib/geo.js';

export function createRequestService({ config, repositories, publicS3, events, locationClient, logger }) {
  const { requests } = repositories;
  const now = () => new Date().toISOString();

  async function resolveLocation(input) {
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      return { latitude: input.latitude, longitude: input.longitude };
    }
    if (!config.isLocal && locationClient && config.locationPlaceIndex) {
      try {
        const resp = await locationClient.send(
          new SearchPlaceIndexForTextCommand({
            IndexName: config.locationPlaceIndex,
            Text: input.region,
            MaxResults: 1,
          }),
        );
        const point = resp?.Results?.[0]?.Place?.Geometry?.Point;
        if (Array.isArray(point) && point.length === 2) {
          return { longitude: point[0], latitude: point[1] };
        }
      } catch (err) {
        logger.warn('Location lookup failed; using region fallback', { error: err.message });
      }
    }
    return regionFallback(input.region);
  }

  async function createRequest(user, input) {
    const loc = await resolveLocation(input);
    const requestId = `req_${randomUUID()}`;
    const request = {
      requestId,
      citizenId: user.userId,
      citizenEmail: user.email || '',
      citizenName: input.citizenName || '',
      contactPhone: input.contactPhone || '',
      region: input.region,
      assistanceType: input.assistanceType,
      quantity: input.quantity,
      urgency: input.urgency,
      description: input.description,
      latitude: loc?.latitude ?? null,
      longitude: loc?.longitude ?? null,
      status: 'SUBMITTED',
      photos: [],
      aiRecommendation: null,
      createdAt: now(),
      updatedAt: now(),
    };
    await requests.put(request);
    await events.publishNotification({
      event: 'REQUEST_SUBMITTED',
      recipientId: user.userId,
      recipientRole: 'CITIZEN',
      requestId,
      message: 'Your relief request was submitted',
    });
    await events.publishAiAnalysis({
      requestId,
      region: request.region,
      assistanceType: request.assistanceType,
      urgency: request.urgency,
      createdAt: request.createdAt,
    });
    logger.info('Relief request created', { requestId, citizenId: user.userId });
    return request;
  }

  async function getRequest(requestId, user) {
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (user && user.role === 'CITIZEN' && request.citizenId !== user.userId) {
      throw httpError(403, 'FORBIDDEN', 'You can only view your own requests');
    }
    return request;
  }

  async function listRequests(user, query = {}) {
    if (query.status) return requests.queryByStatus(query.status);
    if (query.region) return requests.queryByRegionStatus(query.region, query.status || 'SUBMITTED');
    if (user?.role === 'ADMIN' || user?.role === 'NGO') return requests.queryByStatus(query.status || 'PENDING_APPROVAL');
    return requests.queryByCitizen(user.userId);
  }

  async function listByStatus(status) {
    return requests.queryByStatus(status);
  }

  async function createUploadUrl(requestId, user, { fileName, contentType }) {
    const request = await getRequest(requestId, user);
    const safe = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `relief-attachments/${requestId}/${Date.now()}-${safe}`;
    const command = new PutObjectCommand({
      Bucket: config.buckets.attachments,
      Key: key,
      ContentType: contentType,
    });
    const uploadUrl = await getSignedUrl(publicS3, command, { expiresIn: config.presignExpiresSec });
    await requests.update(requestId, {
      photos: [...(request.photos || []), { key, fileName: safe, uploadedAt: now() }],
    });
    return { uploadUrl, key, bucket: config.buckets.attachments, expiresIn: config.presignExpiresSec };
  }

  return { createRequest, getRequest, listRequests, listByStatus, createUploadUrl, resolveLocation };
}
