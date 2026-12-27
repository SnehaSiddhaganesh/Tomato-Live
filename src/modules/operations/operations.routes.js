const { Router } = require('express');
const authenticate = require('../../middleware/authenticate');
const requireActiveAccount = require('../../middleware/requireActiveAccount');
const { requireRole } = require('../../middleware/authorize');
const validate = require('../../middleware/validate');
const { z } = require('zod');
const v = require('../../utils/validation');
const evidence = require('./delay.repository');
const { classifyFromEvidence } = require('./delay.service');

const router = Router();

router.get(
  '/orders/:orderId/delay-classification',
  authenticate,
  requireActiveAccount,
  requireRole('ADMIN'),
  validate({
    params: z.object({ orderId: v.idParam() }),
  }),
  async (req, res) => {
    const source = await evidence.getOrderEvidence(req.validated.params.orderId);
    const result = classifyFromEvidence(source);
    res.json({
      success: true,
      data: result,
    });
  }
);

module.exports = router;
