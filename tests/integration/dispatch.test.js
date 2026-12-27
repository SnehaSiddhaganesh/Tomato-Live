const { Queue, QueueEvents, Worker } = require('bullmq');
const env = require('../../src/config/env');
const { createRedisManager } = require('../../src/database/redis');
const { QUEUE_NAME, dispatchJobId, dispatchJobOptions } = require('../../src/modules/dispatch/dispatch.queue');

describe('BullMQ order dispatch worker', () => {
  let redis;
  let queue;
  let events;
  let worker;

  beforeAll(async () => {
    const config = {
      ...env.redis,
      keyPrefix: `${env.redis.keyPrefix}:dispatch-test:${process.pid}`,
    };
    redis = createRedisManager(config, { logger: { log() {}, warn() {}, error() {} } });
    expect((await redis.checkHealth()).ok).toBe(true);
  });

  afterEach(async () => {
    if (worker) await worker.close();
    if (events) await events.close();
    if (queue) await queue.close();
    worker = null;
    events = null;
    queue = null;
  });

  afterAll(async () => {
    if (redis) await redis.close();
  });

  it('runs one worker job once for a stable order job ID', async () => {
    const options = { prefix: redis.queuePrefix, connection: redis.createBullConnection('producer') };
    queue = new Queue(QUEUE_NAME, options);
    events = new QueueEvents(QUEUE_NAME, {
      prefix: redis.queuePrefix,
      connection: redis.createBullConnection('worker'),
    });
    await events.waitUntilReady();

    let attempts = 0;
    worker = new Worker(
      QUEUE_NAME,
      async (job) => {
        attempts += 1;
        return { orderId: job.data.orderId };
      },
      {
        prefix: redis.queuePrefix,
        connection: redis.createBullConnection('worker'),
      }
    );

    const first = await queue.add(
      'dispatch-order',
      { orderId: 42 },
      { jobId: dispatchJobId(42), ...dispatchJobOptions }
    );
    const duplicate = await queue.add(
      'dispatch-order',
      { orderId: 42 },
      { jobId: dispatchJobId(42), ...dispatchJobOptions }
    );

    expect(await first.waitUntilFinished(events, 5000)).toEqual({ orderId: 42 });
    expect(duplicate.id).toBe(first.id);
    expect(attempts).toBe(1);
  });

  it('retries a failed job with exponential backoff', async () => {
    queue = new Queue(QUEUE_NAME, {
      prefix: redis.queuePrefix,
      connection: redis.createBullConnection('producer'),
    });
    worker = new Worker(
      QUEUE_NAME,
      async () => {
        throw new Error('No eligible rider available');
      },
      {
        prefix: redis.queuePrefix,
        connection: redis.createBullConnection('worker'),
      }
    );

    await worker.waitUntilReady();
    const job = await queue.add(
      'dispatch-order',
      { orderId: 43 },
      {
        jobId: dispatchJobId(43),
        attempts: 3,
        backoff: { type: 'exponential', delay: 20 },
      }
    );

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('job did not fail')), 5000);
      worker.on('failed', (failedJob) => {
        if (failedJob.id !== job.id || failedJob.attemptsMade < 3) return;
        clearTimeout(timeout);
        resolve();
      });
    });

    expect(job.attemptsMade).toBeGreaterThanOrEqual(3);
  });
});
