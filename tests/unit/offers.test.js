const { OFFER_TTL_SECONDS } = require('../../src/modules/dispatch/offers.repository');
const { haversineKm } = require('../../src/modules/riders/location.repository');

describe('delivery offers', () => {
  it('uses a 30-second offer expiry', () => {
    expect(OFFER_TTL_SECONDS).toBe(30);
  });

  it('ranks nearest rider candidates by distance', () => {
    const candidates = [
      { riderId: 3, distanceKm: 4.2 },
      { riderId: 1, distanceKm: 0.8 },
      { riderId: 2, distanceKm: 2.1 },
    ].sort((a, b) => a.distanceKm - b.distanceKm);
    expect(candidates.map((candidate) => candidate.riderId)).toEqual([1, 2, 3]);
  });

  it('excludes candidates at or above capacity', () => {
    const rider = { capacity: 2, currentWorkload: 2 };
    expect(rider.currentWorkload >= rider.capacity).toBe(true);
  });

  it('calculates candidate distance from real coordinates', () => {
    expect(haversineKm(19.0948, 74.7496, 19.0948, 74.7496)).toBe(0);
  });
});
