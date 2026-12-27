const createApp = require('./src/config/express');

// Builds the app only. server.js starts the HTTP listener.
module.exports = createApp();
