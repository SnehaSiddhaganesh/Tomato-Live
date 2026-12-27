const schemas = require('../../src/modules/orders/orders.schema');
const { allowedTransition } = require('../../src/modules/orders/orders.repository');

describe('order request validation', () => {
  it('accepts a valid order and normalizes text', () => {
    const result = schemas.createOrder.parse({
      restaurantId: 1,
      items: [{ menuItemId: 2, quantity: 1 }],
      deliveryAddress: '  Savedi Road  ',
      deliveryLatitude: 19.12,
      deliveryLongitude: 74.72,
    });

    expect(result).toEqual({
      restaurantId: 1,
      items: [{ menuItemId: 2, quantity: 1 }],
      deliveryAddress: 'Savedi Road',
      deliveryLatitude: 19.12,
      deliveryLongitude: 74.72,
    });
  });

  it.each([
    [{ restaurantId: 1, items: [] }],
    [{ restaurantId: 1, items: [{ menuItemId: 2, quantity: 0 }] }],
    [{ restaurantId: 1, items: [{ menuItemId: 2, quantity: 1 }], deliveryLatitude: 19 }],
    [{
      restaurantId: 1,
      items: [
        { menuItemId: 2, quantity: 1 },
        { menuItemId: 2, quantity: 2 },
      ],
    }],
  ])('rejects invalid order %p', (body) => {
    expect(schemas.createOrder.safeParse(body).success).toBe(false);
  });

  it('requires a valid Idempotency-Key header', () => {
    expect(schemas.idempotencyHeaders.safeParse({ 'idempotency-key': '' }).success).toBe(false);
    expect(schemas.idempotencyHeaders.safeParse({ 'idempotency-key': 'order-123_test~1' }).success).toBe(true);
  });
});

describe('order status transitions', () => {
  it('allows the main restaurant and rider chain', () => {
    expect(allowedTransition({
      role: 'RESTAURANT', from: 'PLACED', to: 'ACCEPTED', userId: 1,
    })).toBe(true);
    expect(allowedTransition({
      role: 'RESTAURANT', from: 'ACCEPTED', to: 'READY', userId: 1,
    })).toBe(true);
    expect(allowedTransition({
      role: 'RIDER', from: 'READY', to: 'PICKED_UP', userId: 7,
      order: { rider_id: 7 },
    })).toBe(true);
    expect(allowedTransition({
      role: 'RIDER', from: 'PICKED_UP', to: 'DELIVERED', userId: 7,
      order: { rider_id: 7 },
    })).toBe(true);
  });

  it('rejects pickup without assignment and delivery before pickup', () => {
    expect(allowedTransition({
      role: 'RIDER', from: 'READY', to: 'PICKED_UP', userId: 7,
      order: { rider_id: null },
    })).toBe(false);
    expect(allowedTransition({
      role: 'RIDER', from: 'ACCEPTED', to: 'DELIVERED', userId: 7,
      order: { rider_id: 7 },
    })).toBe(false);
  });

  it('documents permitted cancellation transitions', () => {
    expect(allowedTransition({
      role: 'CUSTOMER', from: 'PLACED', to: 'CANCELLED', userId: 1,
    })).toBe(true);
    expect(allowedTransition({
      role: 'CUSTOMER', from: 'ACCEPTED', to: 'CANCELLED', userId: 1,
    })).toBe(true);
    expect(allowedTransition({
      role: 'CUSTOMER', from: 'READY', to: 'CANCELLED', userId: 1,
    })).toBe(false);
    expect(allowedTransition({
      role: 'RESTAURANT', from: 'READY', to: 'CANCELLED', userId: 2,
    })).toBe(true);
  });

  it('validates status update payloads', () => {
    expect(schemas.updateStatus.safeParse({ status: 'READY' }).success).toBe(true);
    expect(schemas.updateStatus.safeParse({ status: 'PREPARING' }).success).toBe(false);
    expect(schemas.updateStatus.safeParse({ status: 'READY', extra: true }).success).toBe(false);
  });
});
