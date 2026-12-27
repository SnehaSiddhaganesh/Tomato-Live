const express = require('express');
const createApp = require('../../src/config/express');

// An app with test-only routes and no rate limit unless one is passed in.
const buildTestApp = ({ configure, config, ...options } = {}) => {
  const routes = express.Router();
  if (configure) configure(routes);
  const base = { nodeEnv: 'test', corsOrigins: [], bodyLimit: '100kb', trustProxy: 0 };
  return createApp({ ...base, ...config }, { ...(configure && { routes }), ...options });
};

module.exports = { buildTestApp };
