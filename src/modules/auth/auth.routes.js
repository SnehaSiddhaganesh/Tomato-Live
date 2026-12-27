const { Router } = require('express');
const validate = require('../../middleware/validate');
const schemas = require('./auth.schema');
const service = require('./auth.service');

const router = Router();

router.post('/register', validate({ body: schemas.register }), async (req, res) => {
  res.status(201).json({ success: true, data: await service.register(req.validated.body) });
});

router.post('/login', validate({ body: schemas.login }), async (req, res) => {
  res.status(200).json({ success: true, data: await service.login(req.validated.body) });
});

module.exports = router;
