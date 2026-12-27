const database = require('../../database/pool');
const { toMinorUnits, formatMinorUnits } = require('./payment.money');
const {
  ConflictError,
  DuplicateRequestError,
  NotFoundError,
} = require('../../utils/errors');

const createPending = async ({ orderId, amount, providerReference }) => {
  const minor = toMinorUnits(amount);
  if (typeof providerReference !== 'string' ||
      providerReference.length < 1 ||
      providerReference.length > 128) {
    throw new RangeError('providerReference must be 1 to 128 characters');
  }

  return database.transaction(async (tx) => {
    const [order] = await tx.query(
      'SELECT id, total_amount FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );
    if (!order) throw new NotFoundError('Order not found');
    if (toMinorUnits(order.total_amount) !== minor) {
      throw new RangeError('Payment amount must equal the order total');
    }

    const result = await tx.query(
      `INSERT INTO payments
       (order_id, amount, currency, status, provider_reference)
       VALUES (?, ?, 'INR', 'PENDING', ?)`,
      [orderId, formatMinorUnits(minor), providerReference]
    );
    const [payment] = await tx.query(
      `SELECT id, order_id, amount, currency, status, provider_reference,
              created_at, updated_at, completed_at
       FROM payments WHERE id = ?`,
      [result.insertId]
    );
    return payment;
  });
};

const findById = async (id) =>
  (
    await database.query(
      `SELECT id, order_id, amount, currency, status, provider_reference,
              created_at, updated_at, completed_at
       FROM payments WHERE id = ?`,
      [id]
    )
  )[0] || null;

const findByProviderReference = async (providerReference) =>
  (
    await database.query(
      `SELECT id, order_id, amount, currency, status, provider_reference,
              created_at, updated_at, completed_at
       FROM payments WHERE provider_reference = ?`,
      [providerReference]
    )
  )[0] || null;

const findByOrderId = async (orderId) =>
  (
    await database.query(
      `SELECT p.id, p.order_id, p.amount, p.currency, p.status,
              p.provider_reference, p.created_at, p.updated_at, p.completed_at,
              o.status AS order_status, o.payment_status, o.customer_id,
              o.rider_id, r.owner_user_id AS restaurant_owner_id
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE p.order_id = ?`,
      [orderId]
    )
  )[0] || null;

const orderPaymentStatusForEvent = (status) => {
  if (status === 'SUCCEEDED') return 'PAID';
  if (status === 'FAILED') return 'FAILED';
  return null;
};

const applyEvent = async (event) => {
  if (!event || event.provider !== 'MOCK') throw new RangeError('Unsupported payment provider');
  if (!['PENDING', 'SUCCEEDED', 'FAILED'].includes(event.status)) {
    throw new RangeError('Invalid payment status');
  }
  if (typeof event.occurredAt !== 'string' ||
      Number.isNaN(new Date(event.occurredAt).getTime())) {
    throw new RangeError('Invalid event timestamp');
  }

  return database.transaction(async (tx) => {
    const [payment] = await tx.query(
      `SELECT id, order_id, amount, status
       FROM payments
       WHERE id = ? AND provider_reference = ?
       FOR UPDATE`,
      [event.paymentId, event.providerReference]
    );
    if (!payment) throw new RangeError('Unknown payment');
    if (String(payment.order_id) !== String(event.orderId)) {
      throw new RangeError('Payment event order mismatch');
    }

    const receivedMinor = toMinorUnits(event.amount);
    const storedMinor = toMinorUnits(payment.amount);
    if (receivedMinor !== storedMinor) throw new RangeError('Payment event amount mismatch');

    const [order] = await tx.query(
      'SELECT id, status, payment_status FROM orders WHERE id = ? FOR UPDATE',
      [payment.order_id]
    );
    if (!order) throw new NotFoundError('Order not found');
    if (payment.status === 'SUCCEEDED' && event.status === 'FAILED') {
      throw new ConflictError('A succeeded payment cannot be marked failed');
    }
    if (payment.status === 'FAILED' && event.status === 'SUCCEEDED') {
      throw new ConflictError('A failed payment cannot be marked succeeded');
    }

    if (payment.status !== event.status) {
      const completedAt = event.status === 'PENDING' ? null : new Date(event.occurredAt);
      await tx.query(
        `UPDATE payments SET status = ?, completed_at = ? WHERE id = ?`,
        [event.status, completedAt, payment.id]
      );

      const orderPaymentStatus = orderPaymentStatusForEvent(event.status);
      if (orderPaymentStatus) {
        await tx.query(
          'UPDATE orders SET payment_status = ? WHERE id = ?',
          [orderPaymentStatus, payment.order_id]
        );
      }
    }

    if (event.status === 'SUCCEEDED' && order.status === 'PLACED') {
      await tx.query(
        'UPDATE orders SET status = ? WHERE id = ?',
        ['ACCEPTED', payment.order_id]
      );
      await tx.query(
        `INSERT INTO order_status_history
         (order_id, from_status, to_status, changed_by, reason)
         VALUES (?, 'PLACED', 'ACCEPTED', NULL, ?)`,
        [payment.order_id, 'Accepted automatically after verified mock payment']
      );
    }

    const [updated] = await tx.query(
      `SELECT id, order_id, amount, currency, status, provider_reference,
              created_at, updated_at, completed_at
       FROM payments WHERE id = ?`,
      [payment.id]
    );
    return updated;
  });
};

const applyWebhookEvent = async ({
  eventId,
  orderId,
  amount,
  type,
  providerTimestamp,
  rawPayloadHash,
}) =>
  database.transaction(async (tx) => {
    if (typeof eventId !== 'string' || eventId.length < 1 || eventId.length > 128) {
      throw new RangeError('Invalid provider event ID');
    }
    if (!['payment.succeeded', 'payment.failed'].includes(type)) {
      throw new RangeError('Invalid payment state');
    }
    if (!(providerTimestamp instanceof Date) || Number.isNaN(providerTimestamp.getTime())) {
      throw new RangeError('Invalid provider timestamp');
    }

    const expiresAt = new Date(providerTimestamp.getTime() + 5 * 60 * 1000);
    if (expiresAt.getTime() <= Date.now()) {
      throw new ConflictError('The webhook event has expired');
    }

    const [order] = await tx.query(
      'SELECT id, status, total_amount FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );
    if (!order) throw new NotFoundError('Order not found');

    const [payment] = await tx.query(
      `SELECT id, order_id, amount, status, provider_reference
       FROM payments
       WHERE order_id = ?
       FOR UPDATE`,
      [orderId]
    );
    if (!payment) throw new NotFoundError('Payment not found');

    const receivedMinor = toMinorUnits(typeof amount === 'number' ? String(amount) : amount);
    const orderMinor = toMinorUnits(order.total_amount);
    const storedMinor = toMinorUnits(payment.amount);
    if (receivedMinor !== orderMinor || receivedMinor !== storedMinor) {
      throw new ConflictError('Payment webhook amount mismatch');
    }

    if (payment.status === 'SUCCEEDED' && type === 'payment.failed') {
      throw new ConflictError('A succeeded payment cannot be marked failed');
    }
    if (payment.status === 'FAILED' && type === 'payment.succeeded') {
      throw new ConflictError('A failed payment cannot be marked succeeded');
    }

    try {
      await tx.query(
        `INSERT INTO webhook_events
         (provider_event_id, payment_id, order_id, event_type, amount,
          provider_timestamp, expires_at, payload_hash, status, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PROCESSED', NOW(3))`,
        [
          eventId,
          payment.id,
          orderId,
          type,
          formatMinorUnits(receivedMinor),
          providerTimestamp,
          expiresAt,
          rawPayloadHash,
        ]
      );
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        throw new DuplicateRequestError('The webhook event has already been processed');
      }
      throw err;
    }

    const status = type === 'payment.succeeded' ? 'SUCCEEDED' : 'FAILED';
    const completedAt = providerTimestamp;
    await tx.query(
      'UPDATE payments SET status = ?, completed_at = ? WHERE id = ?',
      [status, completedAt, payment.id]
    );

    const orderPaymentStatus = status === 'SUCCEEDED' ? 'PAID' : 'FAILED';
    await tx.query(
      'UPDATE orders SET payment_status = ? WHERE id = ?',
      [orderPaymentStatus, orderId]
    );

    if (status === 'SUCCEEDED' && order.status === 'PLACED') {
      await tx.query(
        'UPDATE orders SET status = ? WHERE id = ?',
        ['ACCEPTED', orderId]
      );
      await tx.query(
        `INSERT INTO order_status_history
         (order_id, from_status, to_status, changed_by, reason)
         VALUES (?, 'PLACED', 'ACCEPTED', NULL, ?)`,
        [orderId, 'Accepted automatically after verified payment']
      );
    }

    const [updated] = await tx.query(
      `SELECT id, order_id, amount, currency, status, provider_reference,
              created_at, updated_at, completed_at
       FROM payments WHERE id = ?`,
      [payment.id]
    );
    return updated;
  });

module.exports = {
  createPending,
  findById,
  findByProviderReference,
  findByOrderId,
  applyEvent,
  applyWebhookEvent,
  orderPaymentStatusForEvent,
};
