const { z } = require('zod');
const v = require('../../utils/validation');

const ask = z.strictObject({
  question: z.string().trim().min(1).max(1000),
  orderId: v.bodyId().optional(),
});

module.exports = { ask };
