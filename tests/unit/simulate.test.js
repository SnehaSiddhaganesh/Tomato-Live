const {
  parseArgs,
  createMetrics,
  signedWebhook,
  summarize,
  workerPool,
} = require('../../scripts/simulate');

describe('load simulator', () => {
  it('uses documented defaults and a configurable base URL', () => {
    const options = parseArgs([], {});
    expect(options.riders).toBe(100);
    expect(options.restaurants).toBe(2);
    expect(options.customers).toBe(5);
    expect(options.orders).toBeGreaterThanOrEqual(200);
    expect(options.orders).toBeLessThanOrEqual(300);
    expect(options.concurrency).toBe(10);
    expect(options.durationMs).toBe(180000);
    expect(options.gpsIntervalMs).toBe(5000);
  });

  it('parses CLI overrides', () => {
    const options = parseArgs([
      '--orders', '250',
      '--riders', '40',
      '--concurrency', '12',
      '--duration', '60000',
      '--gps-interval', '5000',
      '--lat', '20',
      '--lng', '74',
    ], {});
    expect(options).toMatchObject({
      orders: 250,
      riders: 40,
      concurrency: 12,
      durationMs: 60000,
      gpsIntervalMs: 5000,
      nearLat: 20,
      nearLng: 74,
    });
  });

  it('rejects invalid counts and limits', () => {
    expect(() => parseArgs(['--riders', '101'], {})).toThrow('Invalid numeric option');
    expect(() => parseArgs(['--restaurants', '21'], {})).toThrow('Invalid numeric option');
    expect(() => parseArgs(['--capacity', '101'], {})).toThrow('Invalid numeric option');
  });

  it('creates a signed real payment webhook payload', () => {
    const payment = signedWebhook({
      webhookSecret: 'test-only-webhook-secret',
      orderId: 123,
      amount: '149.90',
    });
    expect(JSON.parse(payment.body)).toEqual({
      id: expect.stringMatching(/^simulation-payment-/),
      type: 'payment.succeeded',
      data: { order_id: '123', amount: 149.9 },
    });
    expect(payment.signatureHeader).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
  });

  it('summarizes latency percentiles and collected counters', () => {
    const metrics = createMetrics();
    metrics.dispatchLatencyMs = [100, 300, 200];
    metrics.successfulAssignments = 3;
    metrics.failedAssignments = 1;
    metrics.doubleAssignments = 0;
    metrics.capacityViolations = 0;
    metrics.expiredOffers = 2;
    metrics.apiErrors = 4;
    metrics.createdOrders = 4;
    metrics.completedOrders = 3;

    expect(summarize(metrics)).toMatchObject({
      dispatchLatencyMs: { count: 3, min: 100, average: 200, p95: 300, max: 300 },
      successfulAssignments: 3,
      failedAssignments: 1,
      doubleAssignments: 0,
      capacityViolations: 0,
      expiredOffers: 2,
      apiErrors: 4,
      createdOrders: 4,
      completedOrders: 3,
    });
  });

  it('runs a bounded worker pool over all items', async () => {
    const seen = [];
    await workerPool([1, 2, 3, 4, 5], 2, async (value) => {
      seen.push(value);
    });
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
