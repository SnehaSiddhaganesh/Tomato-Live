const crypto = require('crypto');
const { AuthenticationError } = require('../../utils/errors');

const DEFAULT_TOLERANCE_SECONDS = 300;

const parseSignatureHeader = (header) => {
  if (typeof header !== 'string') return null;
  const match = /^t=(\d+),v1=([0-9a-fA-F]{64})$/.exec(header.trim());
  if (!match) return null;
  return { timestamp: match[1], signature: match[2].toLowerCase() };
};

const timingSafeEqualHex = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string' ||
      left.length !== 64 || right.length !== 64) {
    return false;
  }
  try {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return leftBuffer.length === rightBuffer.length &&
      crypto.timingSafeEqual(leftBuffer, rightBuffer);
  } catch {
    return false;
  }
};

const verifyWebhookSignature = ({
  secret,
  signatureHeader,
  rawBody,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
}) => {
  if (typeof secret !== 'string' || secret.length === 0 ||
      !Buffer.isBuffer(rawBody)) {
    throw new AuthenticationError('Invalid webhook signature');
  }

  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) throw new AuthenticationError('Malformed webhook signature');

  const timestamp = Number(parsed.timestamp);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new AuthenticationError('Malformed webhook signature');
  }
  if (!Number.isSafeInteger(nowSeconds) ||
      Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    throw new AuthenticationError('Webhook event timestamp is stale');
  }

  const signedPayload = Buffer.concat([
    Buffer.from(`${parsed.timestamp}.`, 'utf8'),
    rawBody,
  ]);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');

  if (!timingSafeEqualHex(parsed.signature, expected)) {
    throw new AuthenticationError('Invalid webhook signature');
  }
  return { timestamp };
};

module.exports = {
  DEFAULT_TOLERANCE_SECONDS,
  parseSignatureHeader,
  timingSafeEqualHex,
  verifyWebhookSignature,
};
