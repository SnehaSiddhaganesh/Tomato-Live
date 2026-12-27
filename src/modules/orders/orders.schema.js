const { z } = require('zod');
const v = require('../../utils/validation');

const item = z.strictObject({
  menuItemId: v.bodyId(),
  quantity: z.number().int().min(1).max(100),
});

const createOrder = z
  .object({
    restaurantId: v.bodyId(),
    items: z.array(item).min(1).max(100),
    deliveryAddress: v.text({ max: 500 }).optional(),
    deliveryLatitude: v.latitude().optional(),
    deliveryLongitude: v.longitude().optional(),
  })
  .strict()
  .refine(
    (body) => (body.deliveryLatitude === undefined) === (body.deliveryLongitude === undefined),
    { message: 'deliveryLatitude and deliveryLongitude must be given together', path: ['deliveryLatitude'] }
  )
  .refine(
    (body) => new Set(body.items.map((entry) => entry.menuItemId)).size === body.items.length,
    { message: 'each menu item may appear only once', path: ['items'] }
  );

module.exports = {
  createOrder,
  orderParams: z.object({ id: v.idParam() }),
  updateStatus: z
    .object({
      status: z.enum(['ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED']),
      reason: v.text({ max: 255 }).optional(),
    })
    .strict(),
  idempotencyHeaders: z.object({
    'idempotency-key': z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/, 'must be 1 to 128 URL-safe characters'),
  }),
};
