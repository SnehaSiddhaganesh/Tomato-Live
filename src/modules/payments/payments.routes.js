const { Router } = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const validate = require('../../middleware/validate');
const authenticate = require('../../middleware/authenticate');
const requireActiveAccount = require('../../middleware/requireActiveAccount');
const {
  AuthorizationError,
  NotFoundError,
} = require('../../utils/errors');
const payments = require('./payments.repository');
const { verifyWebhookSignature } = require('./webhook');

const router = Router();

const webhookBody = z.strictObject({
  id: z.string().trim().min(1).max(128),
  type: z.enum(['payment.succeeded', 'payment.failed']),
  data: z.strictObject({
    order_id: z.string().trim().regex(/^[1-9]\d*$/, 'must be a positive numeric order id'),
    amount: z
      .number()
      .finite()
      .nonnegative()
      .safe()
      .refine((amount) => /^\d+(?:\.\d{1,2})?$/.test(String(amount)), 'must have at most 2 decimals'),
  }),
});

const verifySignature = (req, res, next) => {
  try {
    const verification = verifyWebhookSignature({
      secret: req.app.locals.webhookSecret,
      signatureHeader: req.get('x-signature'),
      rawBody: req.rawBody,
    });
    req.webhookTimestamp = verification.timestamp;
    return next();
  } catch (err) {
    return next(err);
  }
};

router.get(
  '/order/:orderId',
  authenticate,
  requireActiveAccount,
  validate({
    params: z.object({ orderId: z.coerce.number().int().positive() }),
  }),
  async (req, res) => {
    const payment = await payments.findByOrderId(req.validated.params.orderId);
    if (!payment) throw new NotFoundError('Payment not found');

    const allowed =
      req.user.role === 'ADMIN' ||
      (req.user.role === 'CUSTOMER' && String(payment.customer_id) === String(req.user.id)) ||
      (req.user.role === 'RESTAURANT' && String(payment.restaurant_owner_id) === String(req.user.id)) ||
      (req.user.role === 'RIDER' &&
        payment.rider_id !== null &&
        String(payment.rider_id) === String(req.user.id));
    if (!allowed) throw new AuthorizationError('You cannot access this payment');

    res.json({
      success: true,
      data: {
        id: payment.id,
        orderId: payment.order_id,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        orderStatus: payment.order_status,
        orderPaymentStatus: payment.payment_status,
        providerReference: payment.provider_reference,
        createdAt: payment.created_at,
        updatedAt: payment.updated_at,
        completedAt: payment.completed_at,
      },
    });
  }
);

router.post(
  '/webhook',
  verifySignature,
  validate({ body: webhookBody }),
  async (req, res) => {
    const event = req.validated.body;
    const payment = await payments.applyWebhookEvent({
      eventId: event.id,
      orderId: Number(event.data.order_id),
      amount: event.data.amount,
      type: event.type,
      providerTimestamp: new Date(req.webhookTimestamp * 1000),
      rawPayloadHash: crypto.createHash('sha256').update(req.rawBody).digest('hex'),
    });
    res.status(200).json({
      success: true,
      data: {
        id: event.id,
        status: payment.status,
      },
    });
  }
);

module.exports = router;
