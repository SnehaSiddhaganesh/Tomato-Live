const normalizeError = require('../utils/normalizeError');
const logger = require('../utils/logger');

// Express recognises an error handler by its four arguments.
module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const error = normalizeError(err);
  if (error.status >= 500) {
    logger.error(
      `${req.method} ${req.path} failed with ${error.status}:`,
      logger.describeError(error.cause || error),
      error.cause?.code
        ? { databaseCode: error.cause.code, sqlState: error.cause.sqlState || null }
        : null
    );
  }

  return res.status(error.status).json({
    success: false,
    error: {
      code: error.code,
      message: error.message,
      // Server-side failures never carry details.
      ...(error.status < 500 && error.details !== undefined && { details: error.details }),
    },
  });
};
