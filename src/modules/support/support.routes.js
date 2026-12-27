const { Router } = require('express');
const authenticate = require('../../middleware/authenticate');
const requireActiveAccount = require('../../middleware/requireActiveAccount');
const { requireRole } = require('../../middleware/authorize');
const validate = require('../../middleware/validate');
const schemas = require('./support.schema');
const support = require('./support.service');

const router = Router();

router.post(
  '/ask',
  authenticate,
  requireActiveAccount,
  requireRole('CUSTOMER'),
  validate({ body: schemas.ask }),
  async (req, res) => {
    const result = await support.ask({
      customerId: req.user.id,
      question: req.validated.body.question,
      orderId: req.validated.body.orderId,
    });
    res.json({ success: true, data: result });
  }
);

module.exports = router;
