const env = require('../../config/env');
const database = require('../../database/pool');
const redis = require('../../database/redis');

const CATEGORIES = [
  'RESTAURANT_PREPARATION_DELAY',
  'RIDER_ASSIGNMENT_DELAY',
  'RIDER_TRAVEL_DELAY',
  'PAYMENT_DELAY',
  'CUSTOMER_SIDE_DELAY',
  'UNKNOWN',
];

const minutes = (milliseconds) => Math.round(milliseconds / 60000);

const classifyFromEvidence = (evidence, now = new Date()) => {
  if (!evidence || !evidence.order) {
    return {
      category: 'UNKNOWN',
      confidence: 'unknown',
      explanation: 'Required order evidence is unavailable.',
      evidence,
    };
  }

  const order = evidence.order;
  const statusHistory = evidence.statusHistory || [];
  const riderLocation = evidence.riderLocation;

  if (order.payment_status !== 'PAID' && ['PLACED', 'ACCEPTED'].includes(order.status)) {
    return {
      category: 'PAYMENT_DELAY',
      confidence: 'high',
      explanation: 'The order remains in a pre-dispatch state while payment has not succeeded.',
      evidence: {
        orderStatus: order.status,
        paymentStatus: order.payment_status,
        createdAt: order.created_at,
      },
    };
  }

  if (!order.rider_id && ['READY', 'ACCEPTED'].includes(order.status)) {
    const accepted = statusHistory.find((row) => row.to_status === 'ACCEPTED');
    const ready = statusHistory.find((row) => row.to_status === 'READY');
    const baseTime = ready?.created_at || accepted?.created_at || order.updated_at;
    const waitingMinutes =
      baseTime ? minutes(now.getTime() - new Date(baseTime).getTime()) : null;
    return {
      category: 'RIDER_ASSIGNMENT_DELAY',
      confidence: waitingMinutes !== null && waitingMinutes >= 5 ? 'high' : 'medium',
      explanation: 'The order is ready for dispatch but no rider has been assigned.',
      evidence: {
        orderStatus: order.status,
        riderId: null,
        waitingMinutes,
        readyAt: ready?.created_at || null,
        acceptedAt: accepted?.created_at || null,
      },
    };
  }

  if (order.status === 'PICKED_UP') {
    if (riderLocation && riderLocation.lastSeenAt) {
      const seenAgeMinutes = minutes(
        now.getTime() - new Date(riderLocation.lastSeenAt).getTime()
      );
      if (seenAgeMinutes > 10) {
        return {
          category: 'RIDER_TRAVEL_DELAY',
          confidence: 'medium',
          explanation: 'The rider location is stale after pickup, so travel progress cannot be confirmed.',
          evidence: {
            orderStatus: order.status,
            riderId: order.rider_id,
            latestLocationTimestamp: riderLocation.lastSeenAt,
            locationAgeMinutes: seenAgeMinutes,
          },
        };
      }
    }
    return {
      category: 'RIDER_TRAVEL_DELAY',
      confidence: riderLocation ? 'medium' : 'unknown',
      explanation: riderLocation
        ? 'The order is picked up and remains in rider travel.'
        : 'The order is picked up, but live rider location is unavailable.',
      evidence: {
        orderStatus: order.status,
        riderId: order.rider_id,
        latestLocationTimestamp: riderLocation?.lastSeenAt || null,
      },
    };
  }

  if (['PLACED', 'ACCEPTED', 'READY'].includes(order.status)) {
    const accepted = statusHistory.find((row) => row.to_status === 'ACCEPTED');
    const ready = statusHistory.find((row) => row.to_status === 'READY');
    if (!ready && accepted) {
      const acceptedAge = minutes(
        now.getTime() - new Date(accepted.created_at).getTime()
      );
      return {
        category: 'RESTAURANT_PREPARATION_DELAY',
        confidence: acceptedAge >= 15 ? 'high' : 'medium',
        explanation: 'The restaurant accepted the order but has not recorded it as ready.',
        evidence: {
          orderStatus: order.status,
          acceptedAt: accepted.created_at,
          acceptedAgeMinutes: acceptedAge,
        },
      };
    }
  }

  if (order.status === 'DELIVERED') {
    return {
      category: 'UNKNOWN',
      confidence: 'unknown',
      explanation: 'The order is delivered, so no active delivery delay is present.',
      evidence: {
        orderStatus: order.status,
        deliveredAt:
          statusHistory.find((row) => row.to_status === 'DELIVERED')?.created_at || null,
      },
    };
  }

  if (!order.delivery_latitude || !order.delivery_longitude) {
    return {
      category: 'CUSTOMER_SIDE_DELAY',
      confidence: 'medium',
      explanation: 'Customer delivery coordinates are missing, which may prevent dispatch completion.',
      evidence: {
        orderStatus: order.status,
        deliveryLatitude: order.delivery_latitude,
        deliveryLongitude: order.delivery_longitude,
      },
    };
  }

  return {
    category: 'UNKNOWN',
    confidence: 'unknown',
    explanation: 'Available evidence does not support a specific delay category.',
    evidence: {
      orderStatus: order.status,
      paymentStatus: order.payment_status,
      riderId: order.rider_id,
    },
  };
};

module.exports = { CATEGORIES, classifyFromEvidence, minutes };
