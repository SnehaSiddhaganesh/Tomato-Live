const {
  toMinorUnits,
  formatMinorUnits,
} = require('../../src/modules/payments/payment.money');
const {
  generateReference,
  generateEvent,
} = require('../../src/modules/payments/mockPaymentProvider');
const {
  orderPaymentStatusForEvent,
} = require('../../src/modules/payments/payments.repository');

describe('payment money', () => {
  it('calculates decimal amounts exactly in paise', () => {
    expect(toMinorUnits('149.90')).toBe(14990n);
    expect(toMinorUnits('0.10')).toBe(10n);
    expect(formatMinorUnits(14990n)).toBe('149.90');
  });

  it('rejects floating point, negative and malformed amounts', () => {
    expect(() => toMinorUnits(149.9)).toThrow(RangeError);
    expect(() => toMinorUnits('149.999')).toThrow(RangeError);
    expect(() => toMinorUnits('-1.00')).toThrow(RangeError);
    expect(() => toMinorUnits('1.')).toThrow(RangeError);
  });
});

describe('mock payment provider', () => {
  it('generates a unique provider reference for each order', () => {
    const fixed = (length) => Buffer.alloc(length, 7);
    const different = (length) => Buffer.alloc(length, 8);
    expect(generateReference({ orderId: 12, randomBytes: fixed }))
      .toMatch(/^mock_order_12_[0-9a-f]{24}$/);
    expect(generateReference({ orderId: 12, randomBytes: fixed }))
      .not.toBe(generateReference({ orderId: 12, randomBytes: different }));
  });

  it.each(['PENDING', 'SUCCEEDED', 'FAILED'])('generates a %s event', (status) => {
    const event = generateEvent({
      paymentId: 44,
      orderId: 12,
      providerReference: 'mock_order_12_test',
      amount: '149.90',
      status,
      now: () => new Date('2026-12-26T00:00:00.000Z'),
    });

    expect(event).toMatchObject({
      provider: 'MOCK',
      paymentId: 44,
      orderId: 12,
      providerReference: 'mock_order_12_test',
      amount: '149.90',
      currency: 'INR',
      status,
      occurredAt: '2026-12-26T00:00:00.000Z',
    });
    expect(event.eventId).toEqual(expect.any(String));
  });

  it('rejects invalid event values', () => {
    expect(() => generateEvent({
      paymentId: 0,
      orderId: 12,
      providerReference: 'ref',
      amount: '1.00',
    })).toThrow(RangeError);
    expect(() => generateEvent({
      paymentId: 44,
      orderId: 12,
      providerReference: '',
      amount: '1.00',
    })).toThrow(RangeError);
    expect(() => generateEvent({
      paymentId: 44,
      orderId: 12,
      providerReference: 'ref',
      amount: '1.00',
      status: 'UNKNOWN',
    })).toThrow(RangeError);
  });
});

describe('payment event state mapping', () => {
  it('maps successful and failed events to order payment status only', () => {
    expect(orderPaymentStatusForEvent('SUCCEEDED')).toBe('PAID');
    expect(orderPaymentStatusForEvent('FAILED')).toBe('FAILED');
    expect(orderPaymentStatusForEvent('PENDING')).toBeNull();
  });

  it('never maps a payment event to an accepted order status', () => {
    expect(orderPaymentStatusForEvent('SUCCEEDED')).not.toBe('ACCEPTED');
  });
});
