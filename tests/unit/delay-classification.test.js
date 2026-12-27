const {
  CATEGORIES,
  classifyFromEvidence,
  minutes,
} = require('../../src/modules/operations/delay.service');

describe('operational delay classification', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');

  it('supports all documented categories', () => {
    expect(CATEGORIES).toEqual([
      'RESTAURANT_PREPARATION_DELAY',
      'RIDER_ASSIGNMENT_DELAY',
      'RIDER_TRAVEL_DELAY',
      'PAYMENT_DELAY',
      'CUSTOMER_SIDE_DELAY',
      'UNKNOWN',
    ]);
  });

  it('classifies payment delay before rider assignment', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'PLACED',
        payment_status: 'PENDING',
        rider_id: null,
        created_at: new Date('2026-12-26T11:50:00.000Z'),
        updated_at: new Date('2026-12-26T11:50:00.000Z'),
      },
      statusHistory: [],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('PAYMENT_DELAY');
    expect(result.evidence.paymentStatus).toBe('PENDING');
  });

  it('classifies rider assignment delay when ready with no rider', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'READY',
        payment_status: 'PAID',
        rider_id: null,
        created_at: new Date('2026-12-26T11:40:00.000Z'),
        updated_at: new Date('2026-12-26T11:40:00.000Z'),
      },
      statusHistory: [
        { to_status: 'READY', created_at: new Date('2026-12-26T11:40:00.000Z') },
      ],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('RIDER_ASSIGNMENT_DELAY');
    expect(result.evidence.waitingMinutes).toBe(20);
  });

  it('classifies restaurant preparation delay', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'ACCEPTED',
        payment_status: 'PAID',
        rider_id: null,
        created_at: new Date('2026-12-26T11:30:00.000Z'),
        updated_at: new Date('2026-12-26T11:30:00.000Z'),
      },
      statusHistory: [
        { to_status: 'ACCEPTED', created_at: new Date('2026-12-26T11:30:00.000Z') },
      ],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('RESTAURANT_PREPARATION_DELAY');
  });

  it('does not treat accepted status without a rider as an assignment delay', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'ACCEPTED',
        payment_status: 'PAID',
        rider_id: null,
        created_at: new Date('2026-12-26T11:30:00.000Z'),
        updated_at: new Date('2026-12-26T11:30:00.000Z'),
        delivery_latitude: 19.12,
        delivery_longitude: 74.72,
      },
      statusHistory: [
        { to_status: 'ACCEPTED', created_at: new Date('2026-12-26T11:30:00.000Z') },
      ],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('RESTAURANT_PREPARATION_DELAY');
  });

  it('classifies failed payment as a payment delay', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'PLACED',
        payment_status: 'FAILED',
        rider_id: null,
        created_at: new Date('2026-12-26T11:50:00.000Z'),
      },
      statusHistory: [],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('PAYMENT_DELAY');
    expect(result.evidence.paymentStatus).toBe('FAILED');
  });

  it('classifies stale picked-up rider location as travel delay', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'PICKED_UP',
        payment_status: 'PAID',
        rider_id: 7,
        created_at: new Date('2026-12-26T10:00:00.000Z'),
        updated_at: new Date('2026-12-26T11:50:00.000Z'),
      },
      statusHistory: [],
      riderLocation: {
        lastSeenAt: '2026-12-26T11:49:00.000Z',
      },
    }, now);
    expect(result.category).toBe('RIDER_TRAVEL_DELAY');
  });

  it('returns unknown for missing evidence', () => {
    const result = classifyFromEvidence(null, now);
    expect(result).toMatchObject({
      category: 'UNKNOWN',
      confidence: 'unknown',
    });
  });

  it('does not fabricate customer delay evidence', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'READY',
        payment_status: 'PAID',
        rider_id: 7,
        delivery_latitude: null,
        delivery_longitude: null,
      },
      statusHistory: [],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('CUSTOMER_SIDE_DELAY');
    expect(result.evidence).toEqual({
      orderStatus: 'READY',
      deliveryLatitude: null,
      deliveryLongitude: null,
    });
  });

  it('reports delivered orders as no active delay', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'DELIVERED',
        payment_status: 'PAID',
        rider_id: 7,
      },
      statusHistory: [
        { to_status: 'DELIVERED', created_at: new Date('2026-12-26T11:55:00.000Z') },
      ],
      riderLocation: null,
    }, now);
    expect(result.category).toBe('UNKNOWN');
  });

  it('returns unknown for cancelled and rejected orders', () => {
    for (const status of ['CANCELLED', 'REJECTED']) {
      const result = classifyFromEvidence({
        order: {
          status,
          payment_status: 'PENDING',
          rider_id: null,
          delivery_latitude: null,
          delivery_longitude: null,
        },
        statusHistory: [],
        riderLocation: null,
      }, now);
      expect(result.category).toBe('UNKNOWN');
    }
  });

  it('returns unknown for picked up status missing rider assignment', () => {
    const result = classifyFromEvidence({
      order: {
        status: 'PICKED_UP',
        payment_status: 'PAID',
        rider_id: null,
      },
      statusHistory: [],
      riderLocation: null,
    }, now);
    expect(result).toMatchObject({
      category: 'UNKNOWN',
      confidence: 'unknown',
    });
    expect(result.evidence.riderId).toBeNull();
  });

  it('converts milliseconds to whole minutes', () => {
    expect(minutes(30 * 60000)).toBe(30);
  });
});
