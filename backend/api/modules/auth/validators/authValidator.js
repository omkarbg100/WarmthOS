import { z } from 'zod';

export const ROLES = ['CITIZEN', 'NGO', 'VOLUNTEER', 'ADMIN'];
export const PUBLIC_ROLES = ['CITIZEN', 'NGO', 'VOLUNTEER'];
export const ASSISTANCE_CATEGORIES = ['BLANKETS', 'CLOTHES', 'FOOD', 'MEDICINES', 'SHELTER'];
export const AVAILABILITY = ['AVAILABLE', 'BUSY', 'OFFLINE'];

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(1),
  role: z.enum(PUBLIC_ROLES).default('CITIZEN'),
  phone: z.string().optional(),
  region: z.string().optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
  region: z.string().optional(),
  preferences: z
    .object({ inApp: z.boolean().optional(), in_app: z.boolean().optional() })
    .transform((prefs) => {
      const { in_app, ...rest } = prefs;
      return in_app === undefined ? rest : { ...rest, inApp: rest.inApp ?? in_app };
    })
    .optional(),
});

export const ngoRegistrationSchema = z.object({
  name: z.string().min(1),
  region: z.string().min(1),
  address: z.string().optional(),
  ...locationSchema.shape,
  coverageRadiusKm: z.number().min(1).max(500).default(25),
  categories: z.array(z.enum(ASSISTANCE_CATEGORIES)).default([]),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().optional(),
});

export const ngoUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  region: z.string().min(1).optional(),
  address: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  coverageRadiusKm: z.number().min(1).max(500).optional(),
  categories: z.array(z.enum(ASSISTANCE_CATEGORIES)).optional(),
  contactEmail: z.union([z.string().email(), z.literal('')]).optional(),
  contactPhone: z.string().optional(),
});

export const ngoTeamMemberSchema = z.object({
  email: z.string().email(),
});

export const uploadUrlSchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().min(1).default('application/octet-stream'),
});

export const volunteerProfileSchema = z.object({
  name: z.string().min(1),
  region: z.string().min(1),
  ...locationSchema.shape,
  skills: z.array(z.string()).default([]),
  vehicle: z.string().optional(),
  availability: z.enum(AVAILABILITY).default('AVAILABLE'),
});

export const availabilitySchema = z.object({
  availability: z.enum(AVAILABILITY),
});

export const nearbyNgoQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.1).max(500).default(50),
  category: z.enum(ASSISTANCE_CATEGORIES).optional(),
  status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']).default('VERIFIED'),
});

export const verifyNgoSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  reason: z.string().optional(),
});

export function formatZodError(error) {
  return error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
}
