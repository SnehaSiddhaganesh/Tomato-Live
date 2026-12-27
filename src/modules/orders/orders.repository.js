const crypto = require('crypto');
const database = require('../../database/pool');
const { generateReference } = require('../payments/mockPaymentProvider');
const {
  ConflictError,
  DuplicateRequestError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/errors');

const requestHash = (body) => crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

const toCents = (price) => {
  const [whole, fraction = ''] = String(price).split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
};

const formatCents = (cents) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

const replayBody = (body) => {
  if (body && typeof body === 'object') return body;
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return null;
};

const create = async ({ customerId, body, idempotencyKey }) => {
  const hash = requestHash(body);
  const method = 'POST';
  const path = '/api/orders';

  return database.transaction(async (tx) => {
    const [record] = await tx.query(
      `SELECT status, response_status, response_body, request_method, request_path, request_hash
       FROM idempotency_records
       WHERE user_id = ? AND idempotency_key = ?
       FOR UPDATE`,
      [customerId, idempotencyKey]
    );

    if (record) {
      if (
        record.request_method !== method ||
        record.request_path !== path ||
        record.request_hash !== hash
      ) {
        throw new DuplicateRequestError('The idempotency key was already used with a different request');
      }
      if (record.status === 'COMPLETED') {
        return {
          replay: true,
          status: record.response_status,
          body: replayBody(record.response_body),
        };
      }
      throw new DuplicateRequestError('The original request is still being processed');
    }

    const [restaurant] = await tx.query(
      `SELECT r.id, r.is_open, u.status AS owner_status
       FROM restaurants r
       JOIN users u ON u.id = r.owner_user_id
       WHERE r.id = ?
       FOR UPDATE`,
      [body.restaurantId]
    );
    if (!restaurant) throw new NotFoundError('Restaurant not found');
    if (restaurant.owner_status !== 'ACTIVE') {
      throw new ConflictError('The restaurant is not approved');
    }
    if (!restaurant.is_open) throw new ConflictError('The restaurant is not accepting orders');

    const lines = [];
    let totalCents = 0;
    for (const entry of body.items) {
      const [menuItem] = await tx.query(
        `SELECT id, name, price, is_available
         FROM menu_items
         WHERE id = ? AND restaurant_id = ?
         FOR UPDATE`,
        [entry.menuItemId, body.restaurantId]
      );
      if (!menuItem) throw new NotFoundError('One or more menu items were not found');
      if (!menuItem.is_available) throw new ConflictError('One or more menu items are unavailable');

      const lineCents = toCents(menuItem.price) * entry.quantity;
      if (!Number.isSafeInteger(lineCents)) {
        throw new ConflictError('The order total exceeds the supported amount');
      }
      totalCents += lineCents;
      if (!Number.isSafeInteger(totalCents)) {
        throw new ConflictError('The order total exceeds the supported amount');
      }
      lines.push({ menuItem, quantity: entry.quantity });
    }

    const total = formatCents(totalCents);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    try {
      await tx.query(
        `INSERT INTO idempotency_records
         (user_id, idempotency_key, request_method, request_path, request_hash, status, expires_at)
         VALUES (?, ?, ?, ?, ?, 'IN_PROGRESS', ?)`,
        [customerId, idempotencyKey, method, path, hash, expiresAt]
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      const [concurrent] = await tx.query(
        `SELECT status, response_status, response_body, request_method, request_path, request_hash
         FROM idempotency_records
         WHERE user_id = ? AND idempotency_key = ?
         FOR UPDATE`,
        [customerId, idempotencyKey]
      );
      if (!concurrent) throw err;
      if (
        concurrent.request_method !== method ||
        concurrent.request_path !== path ||
        concurrent.request_hash !== hash
      ) {
        throw new DuplicateRequestError('The idempotency key was already used with a different request');
      }
      if (concurrent.status === 'COMPLETED') {
        return {
          replay: true,
          status: concurrent.response_status,
          body: replayBody(concurrent.response_body),
        };
      }
      throw new DuplicateRequestError('The original request is still being processed');
    }

    const deliveryAddress = body.deliveryAddress ?? null;
    const deliveryLatitude = body.deliveryLatitude ?? null;
    const deliveryLongitude = body.deliveryLongitude ?? null;
    const orderResult = await tx.query(
      `INSERT INTO orders
       (customer_id, restaurant_id, status, payment_status, currency, total_amount,
        delivery_address, delivery_latitude, delivery_longitude)
       VALUES (?, ?, 'PLACED', 'PENDING', 'INR', ?, ?, ?, ?)`,
      [
        customerId,
        body.restaurantId,
        total,
        deliveryAddress,
        deliveryLatitude,
        deliveryLongitude,
      ]
    );
    const orderId = orderResult.insertId;

    await tx.query(
      `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
       VALUES (?, NULL, 'PLACED', ?)`,
      [orderId, customerId]
    );

    await tx.query(
      `INSERT INTO payments
       (order_id, amount, currency, status, provider_reference)
       VALUES (?, ?, 'INR', 'PENDING', ?)`,
      [orderId, total, generateReference({ orderId })]
    );

    for (const line of lines) {
      await tx.query(
        `INSERT INTO order_items
         (order_id, restaurant_id, menu_item_id, item_name, unit_price, quantity)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          body.restaurantId,
          line.menuItem.id,
          line.menuItem.name,
          formatCents(toCents(line.menuItem.price)),
          line.quantity,
        ]
      );
    }

    const responseBody = { success: true, data: { id: orderId, status: 'PLACED', total } };
    await tx.query(
      `UPDATE idempotency_records
       SET status = 'COMPLETED', response_status = 201, response_body = ?, order_id = ?
       WHERE user_id = ? AND idempotency_key = ?`,
      [JSON.stringify(responseBody), orderId, customerId, idempotencyKey]
    );

    return { replay: false, status: 201, body: responseBody };
  });
};

const findById = async (id) => {
  const [row] = await database.query(
    `SELECT o.id, o.customer_id, o.restaurant_id, o.rider_id, o.status,
            o.payment_status, o.currency, o.total_amount,
            o.delivery_address, o.delivery_latitude, o.delivery_longitude,
            o.created_at, o.updated_at,
            r.owner_user_id AS restaurant_owner_id
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = ?`,
    [id]
  );
  return row || null;
};

const findDetailById = async (id) => {
  const order = await findById(id);
  if (!order) return null;
  const items = await database.query(
    `SELECT menu_item_id, item_name, unit_price, quantity, line_total
     FROM order_items WHERE order_id = ? ORDER BY id`,
    [id]
  );
  const history = await database.query(
    `SELECT from_status, to_status, changed_by, reason, created_at
     FROM order_status_history WHERE order_id = ? ORDER BY id`,
    [id]
  );
  return {
    ...presentOrder(order),
    items: items.map((item) => ({
      menuItemId: item.menu_item_id,
      name: item.item_name,
      unitPrice: item.unit_price,
      quantity: item.quantity,
      lineTotal: item.line_total,
    })),
    statusHistory: history.map((entry) => ({
      fromStatus: entry.from_status,
      toStatus: entry.to_status,
      changedBy: entry.changed_by,
      reason: entry.reason,
      createdAt: entry.created_at,
    })),
  };
};

const presentOrder = (row) => ({
  id: row.id,
  customerId: row.customer_id,
  restaurantId: row.restaurant_id,
  riderId: row.rider_id,
  status: row.status,
  paymentStatus: row.payment_status,
  currency: row.currency,
  total: row.total_amount,
  deliveryAddress: row.delivery_address,
  deliveryLatitude: row.delivery_latitude === null ? null : Number(row.delivery_latitude),
  deliveryLongitude: row.delivery_longitude === null ? null : Number(row.delivery_longitude),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const canReadOrder = (user, order) => {
  if (!user || !order) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'CUSTOMER') return String(order.customer_id) === String(user.id);
  if (user.role === 'RESTAURANT') return String(order.restaurant_owner_id) === String(user.id);
  if (user.role === 'RIDER') return order.rider_id !== null && String(order.rider_id) === String(user.id);
  return false;
};

const allowedTransition = ({ role, from, to, userId, order }) => {
  if (to === 'CANCELLED') {
    if (role === 'CUSTOMER') return ['PLACED', 'ACCEPTED'].includes(from);
    if (role === 'RESTAURANT') return ['PLACED', 'ACCEPTED', 'READY'].includes(from);
    if (role === 'ADMIN') return ['PLACED', 'ACCEPTED', 'READY'].includes(from);
  }
  if (role === 'ADMIN') {
    if (to === 'PICKED_UP') return from === 'READY' && order.rider_id !== null;
  }
  if (role === 'RESTAURANT') {
    if (to === 'ACCEPTED') return from === 'PLACED';
    if (to === 'REJECTED') return from === 'PLACED';
    if (to === 'READY') return from === 'ACCEPTED';
  }
  if (role === 'RIDER') {
    if (to === 'PICKED_UP') return from === 'READY' && String(order.rider_id) === String(userId);
    if (to === 'DELIVERED') return from === 'PICKED_UP' && String(order.rider_id) === String(userId);
  }
  if (role === 'ADMIN') {
    if (to === 'ACCEPTED') return from === 'PLACED';
    if (to === 'REJECTED') return from === 'PLACED';
    if (to === 'READY') return from === 'ACCEPTED';
    if (to === 'DELIVERED') return from === 'PICKED_UP';
  }
  return false;
};

const updateStatus = async ({ user, orderId, status, reason }) => {
  const updated = await database.transaction(async (tx) => {
    const [order] = await tx.query(
      `SELECT o.id, o.customer_id, o.restaurant_id, o.rider_id, o.status, o.payment_status,
              r.owner_user_id AS restaurant_owner_id
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = ?
       FOR UPDATE`,
      [orderId]
    );
    if (!order) throw new NotFoundError('Order not found');

    const allowedOwner =
      user.role === 'ADMIN' ||
      (user.role === 'CUSTOMER' && String(order.customer_id) === String(user.id)) ||
      (user.role === 'RESTAURANT' && String(order.restaurant_owner_id) === String(user.id)) ||
      (user.role === 'RIDER' &&
        order.rider_id !== null &&
        String(order.rider_id) === String(user.id));
    if (!allowedOwner) throw new AuthorizationError('You cannot update this order');

    if (
      !allowedTransition({
        role: user.role,
        from: order.status,
        to: status,
        userId: user.id,
        order,
      })
    ) {
      throw new ConflictError(`Cannot change order status from ${order.status} to ${status}`);
    }

    if (status === 'ACCEPTED' && order.payment_status !== 'PAID') {
      throw new ConflictError('The order cannot be accepted until payment succeeds');
    }

    await tx.query(
      'UPDATE orders SET status = ? WHERE id = ?',
      [status, orderId]
    );
    await tx.query(
      `INSERT INTO order_status_history
       (order_id, from_status, to_status, changed_by, reason)
       VALUES (?, ?, ?, ?, ?)`,
      [orderId, order.status, status, user.id, reason ?? null]
    );

    if (['DELIVERED', 'CANCELLED'].includes(status) && order.rider_id !== null) {
      const { releaseCapacity } = require('../riders/riders.repository');
      await releaseCapacity(tx, order.rider_id);
    }

    const [updated] = await tx.query(
      `SELECT o.id, o.customer_id, o.restaurant_id, o.rider_id, o.status,
              o.payment_status, o.currency, o.total_amount,
              o.delivery_address, o.delivery_latitude, o.delivery_longitude,
              o.created_at, o.updated_at,
              r.owner_user_id AS restaurant_owner_id
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = ?`,
      [orderId]
    );
    return presentOrder(updated);
  });

  if (status === 'READY') {
    const { enqueueOrderDispatch } = require('../dispatch/dispatch.queue');
    await enqueueOrderDispatch(orderId);
  }
  const { broadcastOrderStatus } = require('../realtime/socket.gateway');
  broadcastOrderStatus(null, updated);
  try {
    const { calculateOrderEta } = require('../delivery/eta.repository');
    const eta = await calculateOrderEta(orderId);
    if (eta) {
      const { broadcastOrderEta } = require('../realtime/socket.gateway');
      broadcastOrderEta(null, orderId, eta);
    }
  } catch (err) {
    const logger = require('../../utils/logger');
    logger.error('ETA recalculation failed', {
      orderId,
      error: err.message,
    });
  }
  return updated;
};

module.exports = {
  create,
  requestHash,
  findById,
  findDetailById,
  presentOrder,
  canReadOrder,
  allowedTransition,
  updateStatus,
};
