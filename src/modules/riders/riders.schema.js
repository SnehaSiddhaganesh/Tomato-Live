const { z } = require('zod');
const v = require('../../utils/validation');

const createProfile = z.strictObject({
  vehicleType: v.text({ max: 50 }),
  capacity: z.number().int().min(1).max(100),
});

const updateProfile = z
  .strictObject({
    vehicleType: v.text({ max: 50 }).optional(),
    capacity: z.number().int().min(1).max(100).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'provide at least one field to change',
  });

const availabilityStatuses = z.enum(['AVAILABLE', 'UNAVAILABLE']);
const updateAvailability = z
  .strictObject({
    availabilityStatus: availabilityStatuses.optional(),
    isAvailable: z.boolean().optional(),
    available: z.boolean().optional(),
  })
  .refine((body) => {
    const provided = [body.availabilityStatus, body.isAvailable, body.available]
      .filter((value) => value !== undefined);
    return provided.length === 1;
  }, {
    message: 'provide exactly one availability field',
  });

const locationBody = z
  .strictObject({
    latitude: v.latitude().optional(),
    longitude: v.longitude().optional(),
    lat: v.latitude().optional(),
    lng: v.longitude().optional(),
  })
  .refine((body) => {
    const hasCanonical = body.latitude !== undefined || body.longitude !== undefined;
    const hasAlias = body.lat !== undefined || body.lng !== undefined;
    return hasCanonical !== hasAlias &&
      (body.latitude !== undefined) === (body.longitude !== undefined) &&
      (body.lat !== undefined) === (body.lng !== undefined);
  }, { message: 'provide latitude and longitude together' });

const locationParams = z.object({ id: v.idParam() });

const nearbyQuery = z
  .object({
    latitude: z.string().regex(/^-?(?:\d+(?:\.\d*)?|\.\d+)$/, 'must be a latitude')
      .transform(Number)
      .pipe(v.latitude())
      .optional(),
    longitude: z.string().regex(/^-?(?:\d+(?:\.\d*)?|\.\d+)$/, 'must be a longitude')
      .transform(Number)
      .pipe(v.longitude())
      .optional(),
    lat: z.string().regex(/^-?(?:\d+(?:\.\d*)?|\.\d+)$/, 'must be a latitude')
      .transform(Number)
      .pipe(v.latitude())
      .optional(),
    lng: z.string().regex(/^-?(?:\d+(?:\.\d*)?|\.\d+)$/, 'must be a longitude')
      .transform(Number)
      .pipe(v.longitude())
      .optional(),
    radius: v.integerString({ min: 1, max: 1000 }).optional(),
    radiusKm: v.integerString({ min: 1, max: 1000 }).optional(),
    limit: v.integerString({ min: 1, max: 100 }).default(20),
  })
  .refine((body) => {
    const latitude = body.latitude ?? body.lat;
    const longitude = body.longitude ?? body.lng;
    return latitude !== undefined && longitude !== undefined;
  }, { message: 'latitude and longitude are required', path: ['latitude'] });

module.exports = {
  createProfile,
  updateProfile,
  updateAvailability,
  locationBody,
  locationParams,
  nearbyQuery,
};
