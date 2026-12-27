const { dispatchJobId, dispatchJobOptions } = require('../../src/modules/dispatch/dispatch.queue');
const {
  processDispatchJob,
  loadDispatchOrigin,
} = require('../../src/modules/dispatch/dispatch.worker');

describe('order dispatch queue', () => {
  it('uses one stable job ID for an order', () => {
    expect(dispatchJobId(42)).toBe('dispatch-order-42');
    expect(dispatchJobId(42)).toBe(dispatchJobId(42));
  });

  it('configures retries and exponential backoff', () => {
    expect(dispatchJobOptions.attempts).toBeGreaterThan(1);
    expect(dispatchJobOptions.backoff).toEqual({
      type: 'exponential',
      delay: expect.any(Number),
    });
  });
});

describe('order dispatch worker', () => {
  it('does not dispatch an order unless it is READY', async () => {
    const result = await processDispatchJob({
      orderId: 7,
      loadOrder: async () => ({ id: 7, status: 'ACCEPTED' }),
      findNearby: async () => {
        throw new Error('must not search');
      },
      createOffers: async () => ({ created: [], activeOffer: null }),
    });
    expect(result).toEqual({ orderId: 7, dispatched: false, reason: 'order-not-ready' });
  });

  it('loads real order and rider candidates and reports them', async () => {
    const candidates = [
      { riderId: 11, distanceKm: 1.2 },
      { riderId: 12, distanceKm: 2.1 },
    ];
    const result = await processDispatchJob({
      orderId: 7,
      loadOrder: async () => ({
        id: 7,
        status: 'READY',
        restaurantId: 3,
        deliveryLatitude: 19.12,
        deliveryLongitude: 74.72,
      }),
      findNearby: async (query) => {
        expect(query).toMatchObject({
          latitude: 19.12,
          longitude: 74.72,
          limit: 20,
        });
        return candidates;
      },
      createOffers: async () => ({
        created: [{ offer_id: 'offer-1', order_id: '7' }],
        activeOffer: { offer_id: 'offer-1', order_id: '7' },
      }),
    });
    expect(result).toEqual({
      orderId: 7,
      dispatched: true,
      candidates: [11, 12],
      offer: { offer_id: 'offer-1', order_id: '7' },
    });
  });

  it('fails with a retryable error when no eligible rider exists', async () => {
    await expect(processDispatchJob({
      orderId: 7,
      loadOrder: async () => ({
        id: 7,
        status: 'READY',
        restaurantId: 3,
        deliveryLatitude: 19.12,
        deliveryLongitude: 74.72,
      }),
      findNearby: async () => [],
    })).rejects.toThrow('No eligible rider available');
  });

  it('uses restaurant coordinates when delivery coordinates are absent', async () => {
    const originalQuery = require('../../src/database/pool').query;
    const database = require('../../src/database/pool');
    database.query = async (sql, params) => {
      expect(params).toEqual([3]);
      return [{ latitude: '19.090000', longitude: '74.740000' }];
    };
    await expect(loadDispatchOrigin({
      restaurantId: 3,
      deliveryLatitude: null,
      deliveryLongitude: null,
    })).resolves.toEqual({ latitude: 19.09, longitude: 74.74 });
    database.query = originalQuery;
  });
});
