const crypto = require('crypto');
const { toMinorUnits, formatMinorUnits } = require('./payment.money');

const STATUSES = Object.freeze(['PENDING', 'SUCCEEDED', 'FAILED']);

const generateReference = ({ orderId, randomBytes = crypto.randomBytes }) => {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new RangeError('orderId must be a positive integer');
  }
  const suffix = randomBytes(12).toString('hex');
  return `mock_order_${orderId}_${suffix}`;
};

const generateEvent = ({
  paymentId,
  orderId,
  providerReference,
  amount,
  status = 'SUCCEEDED',
  randomBytes = crypto.randomBytes,
  now = () => new Date(),
}) => {
  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    throw new RangeError('paymentId must be a positive integer');
  }
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new RangeError('orderId must be a positive integer');
  }
  if (typeof providerReference !== 'string' ||
      providerReference.length < 1 ||
      providerReference.length > 128) {
    throw new RangeError('providerReference must be 1 to 128 characters');
  }
  if (!STATUSES.includes(status)) throw new RangeError('Invalid mock payment status');

  const minor = toMinorUnits(amount);
  const timestamp = now();
  if (!(timestamp instanceof Date) || Number.isNaN(timestamp.getTime())) {
    throw new RangeError('Invalid event timestamp');
  }

  void randomBytes;
  return Object.freeze({
    eventId: crypto.randomUUID(),
    provider: 'MOCK',
    paymentId,
    orderId,
    providerReference,
    amount: formatMinorUnits(minor),
    currency: 'INR',
    status,
    occurredAt: timestamp.toISOString(),
  });
};

module.exports = { STATUSES, generateReference, generateEvent };
