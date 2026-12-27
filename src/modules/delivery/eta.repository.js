const env = require('../../config/env');
const database = require('../../database/pool');
const redis = require('../../database/redis');
const { estimateEta } = require('./eta.service');

const getRiderPosition = async (riderId) => {
  if (!riderId) return null;
  const client = redis.getClient();
  const seen = await client.get(redis.key('riders', 'seen', String(riderId)));
  if (!seen) return null;
  const position = await client.geopos(redis.key('riders', 'geo'), String(riderId));
  if (!position || !position[0]) return null;
  const [longitude, latitude] = position[0].map(Number);
  return { latitude, longitude };
};

const calculateOrderEta = async (orderId) => {
  const [order] = await database.query(
    `SELECT o.id, o.status, o.rider_id,
            o.delivery_latitude, o.delivery_longitude,
            r.latitude AS restaurant_latitude,
            r.longitude AS restaurant_longitude
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = ?`,
    [orderId]
  );
  if (!order) return null;

  const rider = await getRiderPosition(order.rider_id);
  const restaurant =
    order.restaurant_latitude === null || order.restaurant_longitude === null
      ? null
      : {
          latitude: Number(order.restaurant_latitude),
          longitude: Number(order.restaurant_longitude),
        };
  const customer =
    order.delivery_latitude === null || order.delivery_longitude === null
      ? null
      : {
          latitude: Number(order.delivery_latitude),
          longitude: Number(order.delivery_longitude),
        };

  return estimateEta({
    status: order.status,
    rider,
    restaurant,
    customer,
    averageSpeedKph: env.etaAverageSpeedKph,
    preparationSeconds: env.etaPreparationSeconds,
  });
};

module.exports = { getRiderPosition, calculateOrderEta };
