const crypto = require('crypto');
const database = require('../../database/pool');
const location = require('../riders/location.repository');
const {
  ConflictError,
  DuplicateRequestError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/errors');

const OFFER_TTL_SECONDS = 30;

const createOffers = async ({ orderId, candidates }) =>
  database.transaction(async (tx) => {
    const [order] = await tx.query(
      `SELECT id, status, rider_id
       FROM orders WHERE id = ? FOR UPDATE`,
      [orderId]
    );
    if (!order) throw new NotFoundError('Order not found');
    if (order.status !== 'READY') {
      return { created: [], activeOffer: null };
    }

    const [active] = await tx.query(
      `SELECT id FROM delivery_offers
       WHERE order_id = ? AND status = 'PENDING'
       AND expires_at > NOW(3)
       FOR UPDATE`,
      [orderId]
    );
    if (active) return { created: [], activeOffer: active };

    await tx.query(
      `UPDATE delivery_offers
       SET status = 'EXPIRED'
       WHERE order_id = ? AND status = 'PENDING' AND expires_at <= NOW(3)`,
      [orderId]
    );

    const unique = [];
    const offeredRows = await tx.query(
      `SELECT rider_id FROM delivery_offers WHERE order_id = ?`,
      [orderId]
    );
    const seen = new Set(offeredRows.map((row) => Number(row.rider_id)));
    for (const candidate of [...candidates].sort((a, b) =>
      Number(a.distanceKm) - Number(b.distanceKm)
    )) {
      const riderId = Number(candidate.riderId);
      if (!seen.has(riderId)) {
        seen.add(riderId);
        unique.push(candidate);
      }
    }

    const created = [];
    const [rankRow] = await tx.query(
      `SELECT COALESCE(MAX(rank_position), 0) AS max_rank
       FROM delivery_offers WHERE order_id = ?`,
      [orderId]
    );
    const nextRank = Number(rankRow.max_rank) + 1;
    for (let index = 0; index < unique.length; index += 1) {
      const candidate = unique[index];
      const [rider] = await tx.query(
        `SELECT capacity, current_workload, availability_status
         FROM rider_profiles WHERE user_id = ? FOR UPDATE`,
        [candidate.riderId]
      );
      if (!rider ||
          rider.availability_status !== 'AVAILABLE' ||
          rider.current_workload >= rider.capacity) {
        continue;
      }

      const offerId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + OFFER_TTL_SECONDS * 1000);
      await tx.query(
        `INSERT INTO delivery_offers
         (id, order_id, rider_id, status, rank_position, distance_km, expires_at)
         VALUES (?, ?, ?, 'PENDING', ?, ?, ?)`,
        [
          offerId,
          orderId,
          candidate.riderId,
          nextRank,
          candidate.distanceKm,
          expiresAt,
        ]
      );
      created.push({
        offer_id: offerId,
        order_id: String(orderId),
      });
      break;
    }
    return { created, activeOffer: created[0] || null };
  });

const listForRider = async (riderId) =>
  (
    await database.query(
      `SELECT id, order_id
       FROM delivery_offers
       WHERE rider_id = ? AND status = 'PENDING' AND expires_at > NOW(3)
       ORDER BY expires_at, created_at, id`,
      [riderId]
    )
  ).map((row) => ({
    offer_id: row.id,
    order_id: String(row.order_id),
  }));

const rejectExpiredOffers = async (tx, orderId) =>
  tx.query(
    `UPDATE delivery_offers
     SET status = 'EXPIRED'
     WHERE order_id = ? AND status = 'PENDING' AND expires_at <= NOW(3)`,
    [orderId]
  );

const acceptOffer = async ({ riderId, offerId }) =>
  database.transaction(async (tx) => {
    const [offer] = await tx.query(
      `SELECT id, order_id, rider_id, status, expires_at
       FROM delivery_offers WHERE id = ? FOR UPDATE`,
      [offerId]
    );
    if (!offer) throw new NotFoundError('Offer not found');
    if (String(offer.rider_id) !== String(riderId)) {
      throw new AuthorizationError('You cannot accept this offer');
    }
    if (offer.status !== 'PENDING') throw new ConflictError('Offer is no longer pending');
    const [expiry] = await tx.query(
      'SELECT ? <= NOW(3) AS expired',
      [offer.expires_at]
    );
    if (expiry.expired === 1) {
      await tx.query(
        `UPDATE delivery_offers SET status = 'EXPIRED', responded_at = NOW(3)
         WHERE id = ?`,
        [offerId]
      );
      return { offerId, orderId: offer.order_id, riderId, expired: true };
    }

    await rejectExpiredOffers(tx, offer.order_id);

    const [order] = await tx.query(
      `SELECT id, status, rider_id
       FROM orders WHERE id = ? FOR UPDATE`,
      [offer.order_id]
    );
    if (!order) throw new NotFoundError('Order not found');
    if (order.status !== 'READY') throw new ConflictError('Order is no longer dispatchable');
    if (order.rider_id !== null) throw new DuplicateRequestError('Order already has a rider');

    const [rider] = await tx.query(
      `SELECT capacity, current_workload, availability_status
       FROM rider_profiles WHERE user_id = ? FOR UPDATE`,
      [riderId]
    );
    const riderOnline = await location.isOnline(riderId);
    if (!riderOnline) {
      await tx.query(
        `UPDATE rider_profiles
         SET availability_status = 'UNAVAILABLE'
         WHERE user_id = ?`,
        [riderId]
      );
    }
    if (!rider ||
        !riderOnline ||
        rider.availability_status !== 'AVAILABLE' ||
        rider.current_workload >= rider.capacity) {
      throw new ConflictError('Rider capacity is unavailable');
    }

    await tx.query(
      `UPDATE delivery_offers
       SET status = 'ACCEPTED', responded_at = NOW(3)
       WHERE id = ?`,
      [offerId]
    );
    await tx.query(
      `UPDATE delivery_offers
       SET status = 'REJECTED', responded_at = NOW(3)
       WHERE order_id = ? AND id <> ? AND status = 'PENDING'`,
      [offer.order_id, offerId]
    );
    await tx.query(
      'UPDATE orders SET rider_id = ? WHERE id = ?',
      [riderId, offer.order_id]
    );
    await tx.query(
      'UPDATE rider_profiles SET current_workload = current_workload + 1 WHERE user_id = ?',
      [riderId]
    );

    return {
      offerId,
      orderId: offer.order_id,
      riderId,
    };
  });

const rejectOffer = async ({ riderId, offerId }) =>
  database.transaction(async (tx) => {
    const [offer] = await tx.query(
      `SELECT id, order_id, rider_id, status
       FROM delivery_offers WHERE id = ? FOR UPDATE`,
      [offerId]
    );
    if (!offer) throw new NotFoundError('Offer not found');
    if (String(offer.rider_id) !== String(riderId)) {
      throw new AuthorizationError('You cannot reject this offer');
    }
    if (offer.status !== 'PENDING') throw new ConflictError('Offer is no longer pending');

    await tx.query(
      `UPDATE delivery_offers
       SET status = 'REJECTED', responded_at = NOW(3)
       WHERE id = ?`,
      [offerId]
    );
    return { offerId, orderId: offer.order_id, riderId };
  });

const advanceNextOffer = async (orderId) => {
  const [order] = await database.query(
    `SELECT id, delivery_latitude, delivery_longitude, restaurant_id, status
     FROM orders WHERE id = ?`,
    [orderId]
  );
  if (!order || order.status !== 'READY') return null;
  let latitude = order.delivery_latitude === null ? null : Number(order.delivery_latitude);
  let longitude = order.delivery_longitude === null ? null : Number(order.delivery_longitude);
  if (latitude === null || longitude === null) {
    const [restaurant] = await database.query(
      'SELECT latitude, longitude FROM restaurants WHERE id = ?',
      [order.restaurant_id]
    );
    if (!restaurant) return null;
    latitude = Number(restaurant.latitude);
    longitude = Number(restaurant.longitude);
  }
  const candidates = await location.nearby({
    latitude,
    longitude,
    radiusKm: 100,
    limit: 100,
  });
  return createOffers({ orderId, candidates });
};

module.exports = {
  OFFER_TTL_SECONDS,
  createOffers,
  listForRider,
  acceptOffer,
  rejectOffer,
  advanceNextOffer,
};
