// Reusable Zod building blocks. Messages are fixed text and never repeat the received value.
const { z } = require('zod');

const text = ({ min = 1, max = 255 } = {}) => z.string().trim().min(min).max(max);

// URL parameters, query values and headers arrive as strings. z.coerce is avoided
// because it turns "" into 0 and any non-empty string into true.
const integerString = ({ min = 0, max = Number.MAX_SAFE_INTEGER } = {}) =>
  z
    .string()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

const booleanString = () =>
  z
    .enum(['true', 'false'], { error: "must be 'true' or 'false'" })
    .transform((value) => value === 'true');

// Database ids from a URL or query string. For numeric ids in a JSON body use bodyId.
const idParam = () => integerString({ min: 1 });
const bodyId = () => z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const latitude = () => z.number().min(-90).max(90);
const longitude = () => z.number().min(-180).max(180);

// Spread into a query schema: z.object({ ...pagination, status: ... })
const pagination = {
  page: integerString({ min: 1, max: 100000 }).default(1),
  limit: integerString({ min: 1, max: 100 }).default(20),
};

module.exports = {
  text,
  integerString,
  booleanString,
  idParam,
  bodyId,
  latitude,
  longitude,
  pagination,
};
