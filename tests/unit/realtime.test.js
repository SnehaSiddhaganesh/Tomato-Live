const jwt = require('../../src/utils/jwt');
const {
  parseUser,
  orderRoom,
  canJoinOrder,
  broadcastOrderStatus,
  broadcastRiderLocation,
  broadcastOrderEta,
} = require('../../src/modules/realtime/socket.gateway');

describe('Socket.IO realtime gateway', () => {
  it('creates order-specific rooms', () => {
    expect(orderRoom(42)).toBe('order:42');
  });

  it('parses JWT-backed socket users', () => {
    const user = { id: 12, role: 'CUSTOMER' };
    const token = jwt.signAccessToken(user);
    const socket = { handshake: { auth: { token }, headers: {} } };
    expect(parseUser(socket)).toEqual({ id: 12, role: 'CUSTOMER' });
  });

  it('allows only authorized order participants', () => {
    const order = {
      id: 7,
      customer_id: 10,
      rider_id: 20,
      restaurant_owner_id: 30,
    };
    expect(canJoinOrder({ id: 10, role: 'CUSTOMER' }, order)).toBe(true);
    expect(canJoinOrder({ id: 30, role: 'RESTAURANT' }, order)).toBe(true);
    expect(canJoinOrder({ id: 20, role: 'RIDER' }, order)).toBe(true);
    expect(canJoinOrder({ id: 40, role: 'RIDER' }, order)).toBe(false);
    expect(canJoinOrder({ id: 999, role: 'CUSTOMER' }, order)).toBe(false);
    expect(canJoinOrder({ id: 999, role: 'ADMIN' }, order)).toBe(true);
  });

  it('broadcast payloads contain no private rider fields', () => {
    const emitted = [];
    const io = {
      to: (room) => ({
        emit: (event, payload) => emitted.push({ room, event, payload }),
      }),
    };
    broadcastOrderStatus(io, { id: 7, status: 'READY' });
    broadcastRiderLocation(io, 7, {
      riderId: 20,
      latitude: 19.0948,
      longitude: 74.7496,
      lastSeenAt: '2026-12-26T00:00:00.000Z',
      secretProfileField: 'must-not-leak',
    });
    broadcastOrderEta(io, 7, {
      estimate: true,
      label: 'estimated',
      status: 'PICKED_UP',
      etaSeconds: 600,
      distanceKm: 5,
    });

    expect(emitted[0]).toEqual({
      room: 'order:7',
      event: 'order.status',
      payload: { orderId: 7, status: 'READY' },
    });
    expect(emitted[1].payload).not.toHaveProperty('secretProfileField');
    expect(emitted[2]).toEqual({
      room: 'order:7',
      event: 'order.eta',
      payload: {
        orderId: 7,
        estimate: true,
        label: 'estimated',
        status: 'PICKED_UP',
        etaSeconds: 600,
        distanceKm: 5,
      },
    });
  });
});
