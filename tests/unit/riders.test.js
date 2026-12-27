const schemas = require('../../src/modules/riders/riders.schema');
const {
  haversineKm,
  isSeenFresh,
  ONLINE_TTL_SECONDS,
} = require('../../src/modules/riders/location.repository');
const { releaseCapacity } = require('../../src/modules/riders/riders.repository');

describe('rider profile validation', () => {
  it('accepts a valid rider profile', () => {
    expect(schemas.createProfile.parse({
      vehicleType: 'Motorcycle',
      capacity: 3,
    })).toEqual({ vehicleType: 'Motorcycle', capacity: 3 });
  });

  it.each([
    [{ vehicleType: ' ', capacity: 2 }],
    [{ vehicleType: 'Bike', capacity: 0 }],
    [{ vehicleType: 'Bike', capacity: 101 }],
  ])('rejects invalid profile %p', (body) => {
    expect(schemas.createProfile.safeParse(body).success).toBe(false);
  });

  it('accepts documented availability status and boolean alias', () => {
    expect(schemas.updateAvailability.parse({ availabilityStatus: 'AVAILABLE' }))
      .toEqual({ availabilityStatus: 'AVAILABLE' });
    expect(schemas.updateAvailability.parse({ isAvailable: false }))
      .toEqual({ isAvailable: false });
    expect(schemas.updateAvailability.parse({ available: true }))
      .toEqual({ available: true });
  });

  it('rejects missing, conflicting or unknown availability input', () => {
    expect(schemas.updateAvailability.safeParse({}).success).toBe(false);
    expect(schemas.updateAvailability.safeParse({
      availabilityStatus: 'AVAILABLE',
      isAvailable: true,
    }).success).toBe(false);
    expect(schemas.updateAvailability.safeParse({ unknown: true }).success).toBe(false);
  });

  it('rejects an empty profile update', () => {
    expect(schemas.updateProfile.safeParse({}).success).toBe(false);
  });

  it('accepts valid location coordinates', () => {
    expect(schemas.locationBody.parse({
      latitude: 19.0948,
      longitude: 74.7496,
    })).toEqual({ latitude: 19.0948, longitude: 74.7496 });
    expect(schemas.locationBody.parse({
      lat: 19.0948,
      lng: 74.7496,
    })).toEqual({ lat: 19.0948, lng: 74.7496 });
  });

  it.each([
    [{ latitude: 91, longitude: 74 }],
    [{ latitude: 19, longitude: 181 }],
  ])('rejects invalid location coordinates %p', (body) => {
    expect(schemas.locationBody.safeParse(body).success).toBe(false);
  });

  it('accepts nearby query coordinates and a configurable radius', () => {
    expect(schemas.nearbyQuery.parse({
      latitude: '19.0948',
      longitude: '74.7496',
      radiusKm: '10',
      limit: '20',
    })).toEqual({
      latitude: 19.0948,
      longitude: 74.7496,
      radiusKm: 10,
      limit: 20,
    });
  });

  describe('rider online detection', () => {
    it('uses 60 seconds as the online TTL', () => {
      expect(ONLINE_TTL_SECONDS).toBe(60);
    });

    it('treats a fresh ping as online', () => {
      const now = new Date('2026-12-26T00:00:30.000Z');
      const lastSeen = new Date('2026-12-26T00:00:00.000Z');
      expect(isSeenFresh({ lastSeenAt: lastSeen, now, ttlSeconds: 60 })).toBe(true);
    });

    it('treats a ping older than 60 seconds as stale', () => {
      const now = new Date('2026-12-26T00:01:01.000Z');
      const lastSeen = new Date('2026-12-26T00:00:00.000Z');
      expect(isSeenFresh({ lastSeenAt: lastSeen, now })).toBe(false);
    });

    it('recovers online after a fresh ping', () => {
      const now = new Date('2026-12-26T00:00:00.000Z');
      expect(isSeenFresh({
        lastSeenAt: new Date('2026-12-26T00:00:00.000Z'),
        now,
      })).toBe(true);
    });
  });

  it('calculates nearby distances without float metadata loss', () => {
    expect(haversineKm(19.0948, 74.7496, 19.0948, 74.7496)).toBe(0);
    expect(haversineKm(19.0948, 74.7496, 18.5204, 73.8567)).toBeGreaterThan(100);
  });

  it('releases rider workload through a bounded SQL decrement', async () => {
    const calls = [];
    const tx = {
      query: async (sql, params) => {
        calls.push({ sql, params });
        return [];
      },
    };
    await releaseCapacity(tx, 7);
    expect(calls).toEqual([{
      sql: expect.stringContaining('GREATEST(current_workload - 1, 0)'),
      params: [7],
    }]);
  });
});
