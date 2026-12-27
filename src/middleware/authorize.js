// Use after `authenticate`. Without req.user, every check refuses.
const { ROLES } = require('../modules/users/users.roles');
const { canAccess } = require('../utils/policies');
const { AuthenticationError, AuthorizationError, NotFoundError } = require('../utils/errors');

// Allows only the listed roles. ADMIN is not implied: list it where admins may act.
const requireRole = (...roles) => {
  if (roles.length === 0 || roles.some((role) => !ROLES.includes(role))) {
    throw new Error(`requireRole() takes one or more of ${ROLES.join(', ')}`);
  }
  return (req, res, next) => {
    if (!req.user) return next(new AuthenticationError());
    if (!roles.includes(req.user.role)) return next(new AuthorizationError());
    return next();
  };
};

/*
 * Loads one resource and allows its owner or an admin. Sets req.resource.
 *   load(req)  resolves to the resource with its owner fields, or null
 *   policy     role -> owner field, see utils/policies.js
 * Missing resource: 404. Someone else's resource: 403.
 */
const requireOwnership = ({ load, policy, name = 'Resource' }) => {
  const validPolicy =
    policy && Object.keys(policy).every((role) => ROLES.includes(role) && role !== 'ADMIN');
  if (typeof load !== 'function' || !validPolicy) {
    throw new Error('requireOwnership() needs a load function and a role-to-field policy');
  }

  return async (req, res, next) => {
    const { user } = req;
    if (!user) return next(new AuthenticationError());
    // Refused before loading, so these roles cannot probe which ids exist.
    if (user.role !== 'ADMIN' && !Object.hasOwn(policy, user.role)) {
      return next(new AuthorizationError());
    }
    const resource = await load(req);
    if (!resource) return next(new NotFoundError(`${name} not found`));
    if (!canAccess(user, resource, policy)) return next(new AuthorizationError());
    req.resource = resource;
    return next();
  };
};

module.exports = { requireRole, requireOwnership };
