const { Worker } = require('bullmq');
const env = require('../../config/env');
const redis = require('../../database/redis');
const database = require('../../database/pool');
const orders = require('../orders/orders.repository');
const location = require('../riders/location.repository');
const logger = require('../../utils/logger');
const { QUEUE_NAME } = require('./dispatch.queue');
const offers = require('./offers.repository');

const loadDispatchOrigin = async (order) => {
  if (order.deliveryLatitude !== null && order.deliveryLongitude !== null) {
    return {
      latitude: order.deliveryLatitude,
      longitude: order.deliveryLongitude,
    };
  }
  const [restaurant] = await database.query(
    'SELECT latitude, longitude FROM restaurants WHERE id = ?',
    [order.restaurantId]
  );
  if (!restaurant) throw new Error('Restaurant not found for dispatch');
  return {
    latitude: Number(restaurant.latitude),
    longitude: Number(restaurant.longitude),
  };
};

const processDispatchJob = async ({
  orderId,
  loadOrder = orders.findById,
  findNearby = location.nearby,
  createOffers = offers.createOffers,
} = {}) => {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new RangeError('Invalid dispatch order ID');
  }
  const order = await loadOrder(orderId);
  if (!order) throw new Error('Order not found');
  if (order.status !== 'READY') return { orderId, dispatched: false, reason: 'order-not-ready' };

  const origin = await loadDispatchOrigin(order);
  const candidates = await findNearby({
    latitude: origin.latitude,
    longitude: origin.longitude,
    radiusKm: env.riderNearbyRadiusKm,
    limit: 20,
  });
  if (candidates.length === 0) {
    throw new Error('No eligible rider available');
  }

  const assignment = await createOffers({
    orderId,
    candidates,
  });
  return {
    orderId,
    dispatched: Boolean(assignment.activeOffer),
    candidates: candidates.map((candidate) => candidate.riderId),
    offer: assignment.activeOffer,
  };
};

const createDispatchWorker = ({ processor = processDispatchJob, logger: log = logger } = {}) => {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => processor(job.data),
    {
      connection: redis.createBullConnection('worker'),
      prefix: redis.queuePrefix,
      concurrency: 5,
    }
  );

  worker.on('failed', (job, err) => {
    log.error('Dispatch job failed', {
      jobId: job?.id,
      orderId: job?.data?.orderId,
      attemptsMade: job?.attemptsMade,
      error: err?.message,
    });
  });
  worker.on('completed', (job, result) => {
    if (log.log) {
      log.log('Dispatch job completed', {
        jobId: job?.id,
        orderId: job?.data?.orderId,
        result,
      });
    }
  });
  return worker;
};

module.exports = {
  loadDispatchOrigin,
  processDispatchJob,
  createDispatchWorker,
};
