const { verifyAccessToken } = require('../utils/jwt');
const { AuthenticationError } = require('../utils/errors');
const { ROLES } = require('../modules/users/users.roles');

// "Bearer <token>". The scheme name is case-insensitive.
const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]+)$/i;

const readToken = (header) => {
  if (!header) throw new AuthenticationError('Authentication required');
  const match = BEARER.exec(header);
  if (!match) throw new AuthenticationError('Malformed Authorization header');
  return match[1];
};

const toUser = ({ sub, role }) => {
  const id = /^[1-9]\d*$/.test(sub) ? Number(sub) : NaN;
  if (!Number.isSafeInteger(id) || !ROLES.includes(role)) {
    throw new AuthenticationError('Invalid or expired token');
  }
  return Object.freeze({ id, role });
};

/*
 * Sets req.user = { id, role } from a valid access token. Says who the caller is, not what
 * they may do. The token is not checked against the database, so a suspended account keeps
 * access until its token expires.
 */
module.exports = (req, res, next) => {
  try {
    req.user = toUser(verifyAccessToken(readToken(req.get('authorization'))));
  } catch (err) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(err);
  }
  return next();
};
