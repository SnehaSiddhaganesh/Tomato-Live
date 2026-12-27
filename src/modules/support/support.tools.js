const database = require('../../database/pool');
const redis = require('../../database/redis');
const { AuthorizationError, NotFoundError } = require('../../utils/errors');
const { calculateOrderEta } = require('../delivery/eta.repository');

const findCustomerOrder = async (customerId, orderId) => {
  let order;
  if (orderId !== undefined) {
    [order] = await database.query(
      `SELECT id, customer_id, status, payment_status, rider_id, created_at, updated_at
       FROM orders WHERE id = ?`,
      [orderId]
    );
    if (!order) throw new NotFoundError('Order not found');
    if (String(order.customer_id) !== String(customerId)) {
      throw new AuthorizationError('You cannot access this order');
    }
  } else {
    [order] = await database.query(
      `SELECT id, customer_id, status, payment_status, rider_id, created_at, updated_at
       FROM orders WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
      [customerId]
    );
  }
  return order || null;
};

const getRiderLocation = async (riderId) => {
  if (!riderId) return null;
  const client = redis.getClient();
  const seen = await client.get(redis.key('riders', 'seen', String(riderId)));
  if (!seen) return null;
  const position = await client.geopos(redis.key('riders', 'geo'), String(riderId));
  if (!position || !position[0]) return null;
  const [longitude, latitude] = position[0].map(Number);
  return { riderId, latitude, longitude, lastSeenAt: seen };
};

const buildOrderContext = async (customerId, orderId) => {
  const toolCalls = [];
  toolCalls.push('findCustomerOrder');
  const order = await findCustomerOrder(customerId, orderId);
  if (!order) return { toolCalls, order: null, facts: null };

  toolCalls.push('getOrderStatus');
  toolCalls.push('getPaymentStatus');
  toolCalls.push('getRiderAssignment');
  const rider = order.rider_id
    ? await database.query(
        `SELECT id FROM users WHERE id = ? AND role = 'RIDER'`,
        [order.rider_id]
      ).then((rows) => rows[0] || null)
    : null;

  toolCalls.push('getLatestRiderLocation');
  let location = null;
  try {
    location = await getRiderLocation(order.rider_id);
  } catch {
    location = null;
  }
  let eta = null;
  try {
    eta = await calculateOrderEta(order.id);
  } catch {
    eta = null;
  }

  return {
    toolCalls,
    order,
    facts: {
      orderId: String(order.id),
      status: order.status,
      paymentStatus: order.payment_status,
      riderAssigned: Boolean(rider),
      riderId: rider ? String(rider.id) : null,
      latestLocation: location,
      estimatedEta: eta
        ? {
            label: 'estimated',
            etaSeconds: eta.etaSeconds,
            distanceKm: eta.distanceKm,
            status: eta.status,
          }
        : null,
    },
  };
};

module.exports = {
  findCustomerOrder,
  getRiderLocation,
  buildOrderContext,
};
