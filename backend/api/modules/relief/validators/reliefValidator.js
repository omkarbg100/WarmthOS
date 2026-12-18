import { z } from 'zod';

export const CATEGORIES = ['BLANKETS', 'CLOTHES', 'FOOD', 'MEDICINES', 'SHELTER'];
export const URGENCIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const ASSIGNMENT_STATUSES = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];

const coords = {
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
};

export const createRequestSchema = z.object({
  citizenName: z.string().min(1).optional(),
  contactPhone: z.string().optional(),
  region: z.string().min(1),
  assistanceType: z.enum(CATEGORIES),
  quantity: z.number().int().min(1).max(1000),
  urgency: z.enum(URGENCIES).default('MEDIUM'),
  description: z.string().min(1).max(2000),
  ...coords,
});

export const uploadUrlSchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().min(1).default('application/octet-stream'),
});

export const inventoryUpsertSchema = z.object({
  category: z.enum(CATEGORIES),
  availableQuantity: z.number().int().min(0),
  region: z.string().optional(),
  mode: z.enum(['SET', 'ADD']).default('SET'),
});

export const recommendationSchema = z.object({
  requestId: z.string().min(1),
  assistanceType: z.enum(CATEGORIES),
  urgency: z.enum(URGENCIES),
  priorityScore: z.number().min(0).max(100),
  reasoning: z.string().default(''),
  rankedNgos: z
    .array(
      z.object({
        ngoId: z.string().min(1),
        distanceKm: z.number().nullable().optional(),
        reasoning: z.string().optional(),
      }),
    )
    .default([]),
  candidateVolunteers: z
    .array(
      z.object({
        volunteerId: z.string().min(1),
        name: z.string().optional(),
        distanceKm: z.number().nullable().optional(),
      }),
    )
    .default([]),
  model: z.string().optional(),
});

export const approvalSchema = z.object({
  requestId: z.string().min(1),
  ngoId: z.string().min(1),
  volunteerId: z.string().min(1),
  volunteerName: z.string().optional(),
  actorId: z.string().optional(),
});

export const rejectSchema = z.object({
  requestId: z.string().min(1),
  reason: z.string().default(''),
  actorId: z.string().optional(),
});

export const assignmentStatusSchema = z.object({
  status: z.enum(ASSIGNMENT_STATUSES),
});

export const requestIdParamsSchema = z.object({
  requestId: z.string().trim().min(1),
});

export const boardQuerySchema = z.object({
  region: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
});

export const createAssignmentSchema = z.object({
  requestId: z.string().min(1),
  ngoId: z.string().min(1),
  volunteerId: z.string().min(1),
  volunteerName: z.string().optional(),
  actorId: z.string().optional(),
});

export function formatZodError(error) {
  return error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
}

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const err = new Error(formatZodError(result.error));
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return result.data;
}
