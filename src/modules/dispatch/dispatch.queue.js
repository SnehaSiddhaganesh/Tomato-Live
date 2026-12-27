const { Queue } = require('bullmq');
const env = require('../../config/env');
const redis = require('../../database/redis');

const QUEUE_NAME = 'order-dispatch';
const dispatchJobId = (orderId) => `dispatch-order-${orderId}`;

const createDispatchQueue = () =>
  new Queue(QUEUE_NAME, {
    connection: redis.createBullConnection('producer'),
    prefix: redis.queuePrefix,
  });

const enqueueOrderDispatch = async (orderId) => {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new RangeError('Invalid order ID');
  }
  const queue = createDispatchQueue();
  try {
    return await queue.add(
      'dispatch-order',
      { orderId },
      {
        jobId: dispatchJobId(orderId),
        attempts: env.dispatchQueue.attempts,
        backoff: { type: 'exponential', delay: env.dispatchQueue.backoffMs },
        removeOnComplete: 100,
        removeOnFail: false,
      }
    );
  } finally {
    await queue.close();
  }
};

module.exports = {
  QUEUE_NAME,
  dispatchJobId,
  createDispatchQueue,
  enqueueOrderDispatch,
  dispatchJobOptions: {
    attempts: env.dispatchQueue.attempts,
    backoff: { type: 'exponential', delay: env.dispatchQueue.backoffMs },
  },
};
