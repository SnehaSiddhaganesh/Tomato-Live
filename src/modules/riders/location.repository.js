const env = require('../../config/env');
const redis = require('../../database/redis');
const database = require('../../database/pool');
const { NotFoundError } = require('../../utils/errors');

const ONLINE_TTL_SECONDS = 60;

const geoKey = () => redis.key('riders', 'geo');
const seenKey = (riderId) => redis.key('riders', 'seen', String(riderId));

const updateLocation = async ({ riderId, latitude, longitude, at = new Date() }) => {
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) {
    throw new RangeError('Invalid location timestamp');
  }

  const [profile] = await database.query(
    'SELECT user_id FROM rider_profiles WHERE user_id = ?',
    [riderId]
  );
  if (!profile) throw new NotFoundError('Rider profile not found');

  await database.query(
    'UPDATE rider_profiles SET last_location_timestamp = ? WHERE user_id = ?',
    [at, riderId]
  );

  const client = redis.getClient();
  const pipeline = client.pipeline();
  pipeline.geoadd(geoKey(), longitude, latitude, String(riderId));
  pipeline.set(seenKey(riderId), at.toISOString(), 'EX', ONLINE_TTL_SECONDS);
  await pipeline.exec();

  const [activeOrder] = await database.query(
    'SELECT id FROM orders WHERE rider_id = ? AND status IN (?, ?, ?, ?) LIMIT 1',
    [riderId, 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED']
  );
  if (activeOrder) {
    const { broadcastRiderLocation } = require('../realtime/socket.gateway');
    broadcastRiderLocation(null, activeOrder.id, {
      riderId,
      latitude,
      longitude,
      lastSeenAt: at.toISOString(),
    });
    try {
      const { calculateOrderEta } = require('../delivery/eta.repository');
      const eta = await calculateOrderEta(activeOrder.id);
      if (eta) {
        const { broadcastOrderEta } = require('../realtime/socket.gateway');
        broadcastOrderEta(null, activeOrder.id, eta);
      }
    } catch (err) {
      const logger = require('../../utils/logger');
      logger.error('ETA recalculation failed', {
        riderId,
        orderId: activeOrder.id,
        error: err.message,
      });
    }
  }

  return {
    riderId,
    latitude,
    longitude,
    lastSeenAt: at.toISOString(),
  };
};

const isOnline = async (riderId) => {
  const client = redis.getClient();
  return (await client.exists(seenKey(riderId))) === 1;
};

const isSeenFresh = ({ lastSeenAt, now = new Date(), ttlSeconds = ONLINE_TTL_SECONDS }) => {
  if (!(lastSeenAt instanceof Date) || Number.isNaN(lastSeenAt.getTime())) return false;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return false;
  const ageSeconds = (now.getTime() - lastSeenAt.getTime()) / 1000;
  return ageSeconds >= 0 && ageSeconds < ttlSeconds;
};

const markOffline = async (riderId) => {
  const client = redis.getClient();
  await client.pipeline()
    .zrem(geoKey(), String(riderId))
    .del(seenKey(riderId))
    .exec();
  return false;
};

const refreshOnlineStatus = async (riderId) => {
  if (await isOnline(riderId)) return true;
  await markOffline(riderId);
  return false;
};

const isDispatchable = async (riderId) => {
  if (!(await isOnline(riderId))) {
    await markOffline(riderId);
    return false;
  }
  const [profile] = await database.query(
    `SELECT availability_status, capacity, current_workload
     FROM rider_profiles WHERE user_id = ?`,
    [riderId]
  );
  return Boolean(
    profile &&
    profile.availability_status === 'AVAILABLE' &&
    profile.current_workload < profile.capacity
  );
};

const nearby = async ({
  latitude,
  longitude,
  radiusKm = env.riderNearbyRadiusKm,
  limit = 20,
}) => {
  const client = redis.getClient();
  const ids = await client.geosearch(
    geoKey(),
    'FROMLONLAT', longitude, latitude,
    'BYRADIUS', radiusKm, 'km',
    'ASC'
  );
  if (ids.length === 0) return [];

  const liveIds = [];
  const staleIds = [];
  for (const riderId of ids) {
    if (await isOnline(riderId)) liveIds.push(riderId);
    else staleIds.push(riderId);
  }
  for (const riderId of staleIds) await markOffline(riderId);
  if (liveIds.length === 0) return [];

  const placeholders = liveIds.map(() => '?').join(',');
  const profiles = await database.query(
    `SELECT user_id, availability_status, capacity, current_workload
     FROM rider_profiles
     WHERE user_id IN (${placeholders})
       AND availability_status = 'AVAILABLE'
       AND current_workload < capacity`,
    liveIds
  );
  const available = new Set(profiles.map((row) => String(row.user_id)));

  const result = [];
  for (const riderId of liveIds) {
    if (!available.has(String(riderId))) continue;
    const seen = await client.get(seenKey(riderId));
    if (!seen) continue;
    const position = await client.geopos(geoKey(), riderId);
    if (!position || !position[0]) continue;
    const [lon, lat] = position[0].map(Number);
    const distanceKm = haversineKm(latitude, longitude, lat, lon);
    result.push({
      riderId: Number(riderId),
      latitude: lat,
      longitude: lon,
      distanceKm: Number(distanceKm.toFixed(3)),
      lastSeenAt: seen,
    });
    if (result.length >= limit) break;
  }
  return result;
};

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
    Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

module.exports = {
  geoKey,
  seenKey,
  updateLocation,
  nearby,
  haversineKm,
  ONLINE_TTL_SECONDS,
  isOnline,
  markOffline,
  refreshOnlineStatus,
  isDispatchable,
  isSeenFresh,
};
