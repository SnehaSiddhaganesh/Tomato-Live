const crypto = require('crypto');
const {
  parseSignatureHeader,
  timingSafeEqualHex,
  verifyWebhookSignature,
} = require('../../src/modules/payments/webhook');

const secret = 'test-only-webhook-secret';
const sign = (timestamp, rawBody) => {
  const signed = Buffer.concat([
    Buffer.from(`${timestamp}.`, 'utf8'),
    rawBody,
  ]);
  return crypto.createHmac('sha256', secret).update(signed).digest('hex');
};

describe('payment webhook signatures', () => {
  it('accepts a valid signature over the exact raw body', () => {
    const timestamp = '1700000000';
    const rawBody = Buffer.from('{"id":"evt-1","type":"payment.succeeded","data":{"order_id":"12","amount":100}}');
    const signature = sign(timestamp, rawBody);

    expect(verifyWebhookSignature({
      secret,
      signatureHeader: `t=${timestamp},v1=${signature}`,
      rawBody,
      nowSeconds: Number(timestamp),
    })).toEqual({ timestamp: Number(timestamp) });
  });

  it('rejects a signature calculated over reserialized JSON', () => {
    const timestamp = '1700000000';
    const received = Buffer.from('{" id":"evt-1" }');
    const reserialized = Buffer.from('{"id":"evt-1"}');
    const signature = sign(timestamp, reserialized);

    expect(() => verifyWebhookSignature({
      secret,
      signatureHeader: `t=${timestamp},v1=${signature}`,
      rawBody: received,
      nowSeconds: Number(timestamp),
    })).toThrow();
  });

  it('uses timing-safe hex comparison', () => {
    const a = 'a'.repeat(64);
    const b = 'a'.repeat(63) + 'b';
    expect(timingSafeEqualHex(a, a)).toBe(true);
    expect(timingSafeEqualHex(a, b)).toBe(false);
  });

  it.each([
    '',
    'v1=bad',
    't=1700000000',
    't=1700000000,v1=xyz',
    't=not-a-time,v1=' + 'a'.repeat(64),
  ])('rejects malformed signature header %p', (header) => {
    expect(() => verifyWebhookSignature({
      secret,
      signatureHeader: header,
      rawBody: Buffer.from('{}'),
      nowSeconds: 1700000000,
    })).toThrow();
  });

  it('rejects stale and too-far-future timestamps', () => {
    const rawBody = Buffer.from('{}');
    for (const timestamp of [1699999699, 1700000301]) {
      const signature = sign(String(timestamp), rawBody);
      expect(() => verifyWebhookSignature({
        secret,
        signatureHeader: `t=${timestamp},v1=${signature}`,
        rawBody,
        nowSeconds: 1700000000,
        toleranceSeconds: 300,
      })).toThrow();
    }
  });

  it('rejects forged signatures', () => {
    const timestamp = '1700000000';
    expect(() => verifyWebhookSignature({
      secret,
      signatureHeader: `t=${timestamp},v1=${'0'.repeat(64)}`,
      rawBody: Buffer.from('{}'),
      nowSeconds: Number(timestamp),
    })).toThrow();
  });

  it('does not accept a signature from a different secret', () => {
    const timestamp = '1700000000';
    const rawBody = Buffer.from('{}');
    const wrongSignature = crypto
      .createHmac('sha256', 'wrong-deployment-secret')
      .update(Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]))
      .digest('hex');

    expect(() => verifyWebhookSignature({
      secret,
      signatureHeader: `t=${timestamp},v1=${wrongSignature}`,
      rawBody,
      nowSeconds: Number(timestamp),
    })).toThrow();
  });

  it('parses only the documented signature format', () => {
    expect(parseSignatureHeader(`t=1700000000,v1=${'A'.repeat(64)}`)).toEqual({
      timestamp: '1700000000',
      signature: 'a'.repeat(64),
    });
    expect(parseSignatureHeader(`v1=${'a'.repeat(64)},t=1700000000`)).toBeNull();
  });
});
