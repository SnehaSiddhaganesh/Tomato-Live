const { STATUS_CODES } = require('http');
const { ZodError } = require('zod');
const errors = require('./errors');

// Errors raised by the body parsers. Fixed messages: nothing from the request is echoed.
const BODY_ERRORS = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'Malformed JSON body'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Request body too large'],
  'charset.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported charset'],
  'encoding.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported content encoding'],
};

// MySQL failures where the same request may succeed later.
const UNAVAILABLE = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE',
  'PROTOCOL_CONNECTION_LOST', 'ER_CON_COUNT_ERROR', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR',
  'ER_SERVER_SHUTDOWN', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT',
]);
const POOL_MESSAGES = /^(Queue limit reached|Pool is closed|Database pool is closed)/;

// database.query tags its errors with source; sqlState covers direct connection use.
const isDatabaseError = (err) => err.source === 'mysql' || Boolean(err.sqlState);

const fromDatabase = (err) => {
  const options = { cause: err };
  if (err.code === 'ER_DUP_ENTRY') return new errors.DuplicateRequestError(undefined, options);
  if (UNAVAILABLE.has(err.code) || POOL_MESSAGES.test(err.message)) {
    return new errors.ServiceUnavailableError(undefined, options);
  }
  return new errors.DatabaseError(undefined, options);
};

// Turns anything thrown into an AppError.
module.exports = (err) => {
  if (err instanceof errors.AppError) return err;

  const source = err || {};
  const options = { cause: err };

  if (source instanceof ZodError) {
    const details = source.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return new errors.ValidationError(undefined, { details, cause: err });
  }
  if (BODY_ERRORS[source.type]) {
    return new errors.AppError(...BODY_ERRORS[source.type], options);
  }
  if (isDatabaseError(source)) return fromDatabase(source);

  const status = source.status || source.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    // Library messages are sent only when the library marks them as safe.
    const message = source.expose === true ? source.message : STATUS_CODES[status];
    return new errors.AppError(status, 'BAD_REQUEST', message || 'Request failed', options);
  }
  return new errors.AppError(500, 'INTERNAL_ERROR', 'Internal server error', options);
};
