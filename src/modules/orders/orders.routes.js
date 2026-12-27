const { Router } = require('express');
const authenticate = require('../../middleware/authenticate');
const requireActiveAccount = require('../../middleware/requireActiveAccount');
const { requireRole } = require('../../middleware/authorize');
const validate = require('../../middleware/validate');
const { AuthorizationError, NotFoundError } = require('../../utils/errors');
const schemas = require('./orders.schema');
const orders = require('./orders.repository');

const router = Router();

router.post(
  '/',
  authenticate,
  requireActiveAccount,
  requireRole('CUSTOMER'),
  validate({
    headers: schemas.idempotencyHeaders,
    body: schemas.createOrder,
  }),
  async (req, res) => {
    const result = await orders.create({
      customerId: req.user.id,
      body: req.validated.body,
      idempotencyKey: req.validated.headers['idempotency-key'],
    });
    res.status(result.status).json(result.body);
  }
);

router.get(
  '/:id',
  authenticate,
  requireActiveAccount,
  validate({ params: schemas.orderParams }),
  async (req, res) => {
    const order = await orders.findById(req.validated.params.id);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (!orders.canReadOrder(req.user, order)) {
      throw new AuthorizationError('You cannot access this order');
    }
    res.json({ success: true, data: await orders.findDetailById(order.id) });
  }
);

router.post(
  '/:id/status',
  authenticate,
  requireActiveAccount,
  validate({ params: schemas.orderParams, body: schemas.updateStatus }),
  async (req, res) => {
    const updated = await orders.updateStatus({
      user: req.user,
      orderId: req.validated.params.id,
      status: req.validated.body.status,
      reason: req.validated.body.reason,
    });
    res.json({ success: true, data: { id: updated.id, status: updated.status } });
  }
);

module.exports = router;
