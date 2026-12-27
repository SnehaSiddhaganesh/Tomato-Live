const { Server } = require('socket.io');
const env = require('../../config/env');
const { verifyAccessToken } = require('../../utils/jwt');
const database = require('../../database/pool');

const orderRoom = (orderId) => `order:${orderId}`;
const riderRoom = (riderId) => `rider:${riderId}`;
let activeGateway = null;

const parseUser = (socket) => {
  const token =
    socket.handshake.auth?.token ||
    socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '') ||
    null;
  if (!token) throw new Error('Authentication required');
  const claims = verifyAccessToken(token);
  const id = /^[1-9]\d*$/.test(claims.sub) ? Number(claims.sub) : NaN;
  if (!Number.isSafeInteger(id)) throw new Error('Invalid or expired token');
  if (!['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'].includes(claims.role)) {
    throw new Error('Invalid or expired token');
  }
  return { id, role: claims.role };
};

const loadOrderAccess = async (orderId) =>
  (
    await database.query(
      `SELECT o.id, o.customer_id, o.rider_id, r.owner_user_id AS restaurant_owner_id
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = ?`,
      [orderId]
    )
  )[0] || null;

const canJoinOrder = (user, order) => {
  if (!order) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'CUSTOMER') return String(order.customer_id) === String(user.id);
  if (user.role === 'RESTAURANT') {
    return String(order.restaurant_owner_id) === String(user.id);
  }
  if (user.role === 'RIDER') {
    return order.rider_id !== null && String(order.rider_id) === String(user.id);
  }
  return false;
};

const attachRealtimeGateway = (httpServer) => {
  const io = new Server(httpServer, {
    cors: env.corsOrigins.length
      ? { origin: env.corsOrigins, methods: ['GET', 'POST'] }
      : { origin: false },
  });

  io.use((socket, next) => {
    try {
      socket.data.user = parseUser(socket);
      next();
    } catch (err) {
      next(new Error(err.message || 'Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;

    socket.on('order.subscribe', async ({ orderId } = {}, ack) => {
      try {
        const id = Number(orderId);
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid order ID');
        const order = await loadOrderAccess(id);
        if (!canJoinOrder(user, order)) {
          throw new Error('Forbidden');
        }
        await socket.join(orderRoom(id));
        if (typeof ack === 'function') ack({ success: true, orderId: id });
      } catch (err) {
        if (typeof ack === 'function') {
          ack({ success: false, message: err.message });
        }
      }
    });

    socket.on('order.unsubscribe', async ({ orderId } = {}, ack) => {
      const id = Number(orderId);
      if (Number.isSafeInteger(id) && id > 0) {
        await socket.leave(orderRoom(id));
      }
      if (typeof ack === 'function') ack({ success: true });
    });

    socket.on('disconnect', () => {
      for (const room of socket.rooms) {
        if (room !== socket.id) socket.leave(room);
      }
    });
  });

  activeGateway = io;
  return io;
};

const broadcastOrderStatus = (io, order) => {
  const gateway = io || activeGateway;
  if (!gateway) return;
  gateway.to(orderRoom(order.id)).emit('order.status', {
    orderId: order.id,
    status: order.status,
  });
};

const broadcastRiderLocation = (io, orderId, location) => {
  const gateway = io || activeGateway;
  if (!gateway) return;
  gateway.to(orderRoom(orderId)).emit('rider.location', {
    orderId,
    riderId: location.riderId,
    latitude: location.latitude,
    longitude: location.longitude,
    lastSeenAt: location.lastSeenAt,
  });
};

const broadcastOrderEta = (io, orderId, eta) => {
  const gateway = io || activeGateway;
  if (!gateway) return;
  gateway.to(orderRoom(orderId)).emit('order.eta', {
    orderId,
    ...eta,
  });
};

module.exports = {
  orderRoom,
  riderRoom,
  parseUser,
  loadOrderAccess,
  canJoinOrder,
  attachRealtimeGateway,
  broadcastOrderStatus,
  broadcastRiderLocation,
  broadcastOrderEta,
};
