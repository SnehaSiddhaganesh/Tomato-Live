const {
  haversineKm,
  estimateEta,
} = require('../../src/modules/delivery/eta.service');

describe('delivery ETA calculations', () => {
  it('returns exact zero distance for identical coordinates', () => {
    expect(haversineKm(
      { latitude: 19.0948, longitude: 74.7496 },
      { latitude: 19.0948, longitude: 74.7496 }
    )).toBe(0);
  });

  it('calculates a positive Haversine distance', () => {
    const distance = haversineKm(
      { latitude: 19.0948, longitude: 74.7496 },
      { latitude: 18.5204, longitude: 73.8567 }
    );
    expect(distance).toBeGreaterThan(100);
    expect(distance).toBeLessThan(150);
  });

  it('labels the result as an estimate', () => {
    const eta = estimateEta({
      status: 'PICKED_UP',
      rider: { latitude: 19.0948, longitude: 74.7496 },
      restaurant: { latitude: 19.0900, longitude: 74.7400 },
      customer: { latitude: 19.1200, longitude: 74.7200 },
      averageSpeedKph: 30,
      preparationSeconds: 900,
    });
    expect(eta).toMatchObject({
      estimate: true,
      label: 'estimated',
      status: 'PICKED_UP',
      preparationSeconds: 0,
    });
    expect(eta.etaSeconds).toBeGreaterThan(0);
  });

  it('adds preparation to rider-to-restaurant and restaurant-to-customer time', () => {
    const eta = estimateEta({
      status: 'READY',
      rider: { latitude: 19.0948, longitude: 74.7496 },
      restaurant: { latitude: 19.0900, longitude: 74.7400 },
      customer: { latitude: 19.1200, longitude: 74.7200 },
      averageSpeedKph: 30,
      preparationSeconds: 900,
    });
    expect(eta.pickupDistanceKm).not.toBeNull();
    expect(eta.deliveryDistanceKm).not.toBeNull();
    expect(eta.preparationSeconds).toBe(900);
  });

  it('does not invent ETA segments without real coordinates', () => {
    const eta = estimateEta({
      status: 'PICKED_UP',
      rider: null,
      restaurant: { latitude: 19.0900, longitude: 74.7400 },
      customer: { latitude: 19.1200, longitude: 74.7200 },
      averageSpeedKph: 30,
      preparationSeconds: 900,
    });
    expect(eta.deliveryDistanceKm).toBeNull();
    expect(eta.etaSeconds).toBeNull();
    expect(eta.distanceKm).toBeNull();
  });

  it('returns zero ETA for delivered orders', () => {
    const eta = estimateEta({
      status: 'DELIVERED',
      rider: null,
      restaurant: null,
      customer: null,
      averageSpeedKph: 30,
      preparationSeconds: 900,
    });
    expect(eta).toMatchObject({
      estimate: true,
      label: 'estimated',
      status: 'DELIVERED',
      etaSeconds: 0,
      distanceKm: 0,
    });
  });

  it('rejects invalid speed and preparation values', () => {
    expect(() => estimateEta({
      status: 'READY',
      averageSpeedKph: 0,
      preparationSeconds: 900,
    })).toThrow(RangeError);
    expect(() => estimateEta({
      status: 'READY',
      averageSpeedKph: 30,
      preparationSeconds: -1,
    })).toThrow(RangeError);
  });
});
