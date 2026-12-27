const morgan = require('morgan');
const { redactUrl } = require('../utils/logger');

morgan.token('safe-url', (req) => redactUrl(req.originalUrl || req.url));

// No headers such as Authorization, Cookie or Referer, and no bodies.
const FORMATS = {
  production:
    ':remote-addr [:date[iso]] ":method :safe-url" :status :res[content-length] :response-time ms',
  development: ':method :safe-url :status :response-time ms',
};

module.exports = (nodeEnv, stream) =>
  morgan(FORMATS[nodeEnv === 'production' ? 'production' : 'development'], stream && { stream });
