const database = require('../../database/pool');
const redis = require('../../database/redis');
const { NotFoundError } = require('../../utils/errors');
const logger = require('../../utils/logger');

const getOrderEvidence = async (orderId) => {
  const [order] = await database.query(
    `SELECT o.id, o.customer_id, o.restaurant_id, o.rider_id,
            o.status, o.payment_status, o.delivery_latitude, o.delivery_longitude,
            o.created_at, o.updated_at
     FROM orders o WHERE o.id = ?`,
    [orderId]
  );
  if (!order) throw new NotFoundError('Order not found');

  const statusHistory = await database.query(
    `SELECT from_status, to_status, changed_by, reason, created_at
     FROM order_status_history
     WHERE order_id = ? ORDER BY created_at, id`,
    [orderId]
  );

  let riderLocation = null;
  let profile = null;
  if (order.rider_id) {
    [profile] = await database.query(
      `SELECT last_location_timestamp
       FROM rider_profiles WHERE user_id = ?`,
      [order.rider_id]
    );
    try {
      const client = redis.getClient();
      const seen = await client.get(redis.key('riders', 'seen', String(order.rider_id)));
      const position = seen
        ? await client.geopos(redis.key('riders', 'geo'), String(order.rider_id))
        : null;
      if (seen && position?.[0]) {
        const [longitude, latitude] = position[0].map(Number);
        riderLocation = {
          latitude,
          longitude,
          lastSeenAt: seen,
        };
      }
    } catch (err) {
      logger.warn('Rider location unavailable for delay classification', {
        riderId: order.rider_id,
        error: err.message,
      });
    }
    if (!riderLocation && profile?.last_location_timestamp) {
      riderLocation = {
        latitude: null,
        longitude: null,
        lastSeenAt: profile.last_location_timestamp,
      };
    }
  }

  return { order, statusHistory, riderLocation };
};

module.exports = { getOrderEvidence };
