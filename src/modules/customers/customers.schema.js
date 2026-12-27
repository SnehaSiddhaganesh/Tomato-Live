const { z } = require('zod');
const v = require('../../utils/validation');

// Latitude and longitude only make sense together.
const paired = (body) => (body.latitude === undefined) === (body.longitude === undefined);
const pairMessage = { message: 'latitude and longitude must be given together', path: ['latitude'] };

const location = {
  latitude: v.latitude().optional(),
  longitude: v.longitude().optional(),
};

const createProfile = z
  .object({ defaultAddress: v.text({ max: 500 }), ...location })
  .refine(paired, pairMessage);

const updateProfile = z
  .object({ name: v.text({ max: 100 }).optional(), defaultAddress: v.text({ max: 500 }).optional(), ...location })
  .refine(paired, pairMessage)
  .refine((body) => Object.keys(body).length > 0, { message: 'provide at least one field to change' });

module.exports = { createProfile, updateProfile, userParams: z.object({ userId: v.idParam() }) };
