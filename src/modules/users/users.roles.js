const ROLES = ['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'];

// ADMIN is never available through the public API (see createAdmin.js).
const SELF_REGISTRATION_ROLES = ['CUSTOMER', 'RESTAURANT', 'RIDER'];

// Restaurants and riders need approval before they can operate.
const INITIAL_STATUS = {
  CUSTOMER: 'ACTIVE',
  RESTAURANT: 'PENDING',
  RIDER: 'PENDING',
  ADMIN: 'ACTIVE',
};

// Suspended and deactivated accounts cannot log in.
const LOGIN_STATUSES = ['ACTIVE', 'PENDING'];

module.exports = { ROLES, SELF_REGISTRATION_ROLES, INITIAL_STATUS, LOGIN_STATUSES };
