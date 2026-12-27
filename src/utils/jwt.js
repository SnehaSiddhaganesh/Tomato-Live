const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AuthenticationError } = require('./errors');

const ALGORITHM = 'HS256';
const ISSUER = 'tomato-live';
const AUDIENCE = 'tomato-live-api';

const signAccessToken = (user) =>
  jwt.sign({ role: user.role }, env.jwtSecret, {
    algorithm: ALGORITHM,
    expiresIn: env.jwtExpiresInSeconds,
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: String(user.id),
  });

const invalid = (cause) => new AuthenticationError('Invalid or expired token', { cause });

// The algorithm is pinned, so a token cannot choose how it is checked.
const verifyAccessToken = (token) => {
  let claims;
  try {
    claims = jwt.verify(token, env.jwtSecret, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
  } catch (err) {
    throw invalid(err);
  }
  // jsonwebtoken accepts a token with no expiry, which would be valid forever.
  if (typeof claims.exp !== 'number') throw invalid();
  return claims;
};

module.exports = { signAccessToken, verifyAccessToken };
