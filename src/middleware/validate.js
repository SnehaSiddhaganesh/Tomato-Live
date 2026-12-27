const { ValidationError } = require('../utils/errors');

/*
 * Request validation with mass-assignment protection.
 *
 *   validate({ params, query, headers, body })   each a z.object schema
 *
 * Handlers read only req.validated, never the raw input.
 * - body, query, params: unknown top-level fields are rejected. Unknown nested fields are
 *   dropped by Zod (use z.strictObject to reject those too).
 * - headers: requests always carry extra headers, so unlisted ones are ignored and left out.
 *   Schema keys must be lower case, as Node lower-cases header names.
 * All problems from all parts are returned together.
 */
const PARTS = ['params', 'query', 'headers', 'body'];
const MAX_DETAILS = 20;
const clip = (value, length) => String(value).slice(0, length);

const checkSchemas = (schemas) => {
  for (const [part, schema] of Object.entries(schemas)) {
    if (!PARTS.includes(part) || !schema?.shape) {
      throw new Error('validate() takes z.object schemas for params, query, headers or body');
    }
    if (part === 'headers' && Object.keys(schema.shape).some((key) => key !== key.toLowerCase())) {
      throw new Error('Header schema keys must be lower case');
    }
  }
};

const checkPart = async (part, schema, input) => {
  if (Array.isArray(input)) {
    return { issues: [{ location: part, field: '', message: 'must be an object' }] };
  }

  const unknown =
    part === 'headers' ? [] : Object.keys(input).filter((key) => !Object.hasOwn(schema.shape, key));
  const issues = unknown.map((key) => ({
    location: part,
    field: clip(key, 50),
    message: 'is not allowed',
  }));

  const result = await schema.safeParseAsync(input);
  if (result.success) return { issues, data: result.data };

  for (const issue of result.error.issues) {
    // Already reported above (z.strictObject lists unknown top-level keys again).
    if (issue.code === 'unrecognized_keys' && issue.path.length === 0 && unknown.length) continue;
    issues.push({
      location: part,
      field: issue.path.join('.'),
      // Some Zod messages include client-supplied key names.
      message: clip(issue.message, 200),
    });
  }
  return { issues };
};

module.exports = (schemas) => {
  checkSchemas(schemas);
  const parts = PARTS.filter((part) => schemas[part]);

  // Express 5 passes errors thrown here (for example by a refinement) to the error handler.
  return async (req, res, next) => {
    const validated = {};
    const details = [];
    for (const part of parts) {
      const { issues, data } = await checkPart(part, schemas[part], req[part] ?? {});
      details.push(...issues);
      validated[part] = data;
    }
    if (details.length > 0) {
      return next(new ValidationError(undefined, { details: details.slice(0, MAX_DETAILS) }));
    }
    // Merge, so that router-level and route-level validators can be combined.
    req.validated = { ...req.validated, ...validated };
    return next();
  };
};
