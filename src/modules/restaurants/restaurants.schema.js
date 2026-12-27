const { z } = require('zod');
const v = require('../../utils/validation');

const phone = () =>
  z.string().trim().regex(/^\+[1-9]\d{7,14}$/, 'must include the country code, e.g. +919800000001');

// Kept as a string so that no floating point rounding happens on the way to DECIMAL(10,2).
const price = () =>
  z
    .union([z.string(), z.number()], { error: 'must be an amount such as "149.90"' })
    .transform(String)
    .pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, 'must be 0 or more with at most 2 decimals'));

const nonEmpty = (schema) =>
  schema.refine((body) => Object.keys(body).length > 0, {
    message: 'provide at least one field to change',
  });

const restaurantFields = {
  name: v.text({ max: 150 }),
  phone: phone().nullable(),
  address: v.text({ max: 500 }),
  latitude: v.latitude(),
  longitude: v.longitude(),
};

const createRestaurant = z.object({ ...restaurantFields, phone: restaurantFields.phone.optional() });

const updateRestaurant = nonEmpty(
  z.object({ ...restaurantFields, isOpen: z.boolean() }).partial()
);

const itemFields = {
  name: v.text({ max: 150 }),
  description: v.text({ max: 500 }).nullable(),
  price: price(),
  isAvailable: z.boolean(),
};

const createItem = z.object({
  ...itemFields,
  description: itemFields.description.optional(),
  isAvailable: itemFields.isAvailable.optional(),
});

const updateItem = nonEmpty(z.object(itemFields).partial());

module.exports = {
  createRestaurant,
  updateRestaurant,
  createItem,
  updateItem,
  restaurantParams: z.object({ restaurantId: v.idParam() }),
  itemParams: z.object({ restaurantId: v.idParam(), itemId: v.idParam() }),
  listQuery: z.object({ ...v.pagination }),
};
