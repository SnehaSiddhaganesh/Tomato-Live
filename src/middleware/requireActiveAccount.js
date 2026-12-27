const users = require('../modules/users/users.repository');
const { AuthenticationError, AuthorizationError } = require('../utils/errors');

/*
 * Use after `authenticate` where a suspension or approval must take effect at once. Costs one
 * database read. The account must have one of the statuses, and the token's role must still
 * match it. Sets req.account to the user row.
 */
const requireAccountStatus = (...statuses) => async (req, res, next) => {
  if (!req.user) return next(new AuthenticationError());
  const row = await users.findById(req.user.id);
  if (!row || row.role !== req.user.role) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(new AuthenticationError('Invalid or expired token'));
  }
  if (!statuses.includes(row.status)) return next(new AuthorizationError('Account is not active'));
  req.account = row;
  return next();
};

module.exports = requireAccountStatus('ACTIVE');
module.exports.requireAccountStatus = requireAccountStatus;
