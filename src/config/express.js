const express = require('express');
const cors = require('cors');
const env = require('./env');
const buildCorsOptions = require('./cors');
const apiRoutes = require('../routes');
const redisManager = require('../database/redis');
const securityHeaders = require('../middleware/securityHeaders');
const requestLogger = require('../middleware/requestLogger');
const createLimiter = require('../middleware/rateLimit');
const notFound = require('../middleware/notFound');
const errorHandler = require('../middleware/errorHandler');
const mountDocs = require('../docs/docs.routes');

const createApp = (config = env, { routes = apiRoutes, logStream, redis = redisManager } = {}) => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy || false);
  app.locals.webhookSecret = config.webhookSecret;
  app.locals.evalEnabled = Boolean(config.evalEnabled);
  mountDocs(app);

  // Order matters: log and set headers first, and rate limit before reading any body.
  if (logStream || config.nodeEnv !== 'test') {
    app.use(requestLogger(config.nodeEnv, logStream));
  }
  app.use(securityHeaders);
  app.use(cors(buildCorsOptions(config.corsOrigins)));

  if (config.rateLimit) {
    const { store, api, auth } = config.rateLimit;
    // General traffic continues if Redis is down; health checks are never limited.
    app.use(
      '/api',
      createLimiter({
        name: 'api',
        ...api,
        store,
        redis,
        failOpen: true,
        skip: (req) => /^\/health\/?$/i.test(req.path),
      })
    );
    // Stricter, and refuses requests if it cannot count them (password guessing).
    app.use('/api/auth', createLimiter({ name: 'auth', ...auth, store, redis, failOpen: false }));
  }

  app.use(express.json({
    limit: config.bodyLimit,
    verify: (req, res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  }));
  app.use(express.urlencoded({ extended: false, limit: config.bodyLimit, parameterLimit: 100 }));

  app.use('/api', routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

module.exports = createApp;
