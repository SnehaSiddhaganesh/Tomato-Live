const helmet = require('helmet');

// This is a JSON API: responses need no scripts, styles or framing, and must not be cached.
module.exports = [
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    xFrameOptions: { action: 'deny' },
  }),
  (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=()');
    next();
  },
];
