const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middleware/validate');
const { NotFoundError } = require('../../utils/errors');
const { createActors } = require('./eval.service');

const router = Router();

const actorSchema = z.object({
  riders: z.number().int().min(1).max(100),
  restaurants: z.number().int().min(1).max(20),
  customers: z.number().int().min(1).max(100),
  near: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  rider_capacity: z.number().int().min(1).max(100),
});

router.post(
  '/actors',
  (req, res, next) => {
    if (!req.app.locals.evalEnabled) {
      return next(new NotFoundError('Evaluation mode is disabled'));
    }
    return next();
  },
  validate({ body: actorSchema }),
  async (req, res) => {
    const actors = await createActors(req.validated.body);
    res.json(actors);
  }
);

module.exports = router;
