// Who owns what. Each role maps to the resource field holding the owning USER id.
// A role that is not listed has no access. ADMIN always has access and is not listed.
const ORDER_POLICY = Object.freeze({
  CUSTOMER: 'customerUserId',
  RESTAURANT: 'restaurantUserId',
  RIDER: 'riderUserId', // the assigned rider; null until one is assigned
});

// A delivery offer belongs only to the rider it was made to.
const OFFER_POLICY = Object.freeze({ RIDER: 'riderUserId' });

// A restaurant profile and its menu belong to the user who created it.
const RESTAURANT_POLICY = Object.freeze({ RESTAURANT: 'restaurantUserId' });

// A customer profile belongs to that customer.
const CUSTOMER_PROFILE_POLICY = Object.freeze({ CUSTOMER: 'customerUserId' });

const ADMIN = 'ADMIN';

const ownerField = (user, policy) =>
  Object.hasOwn(policy, user?.role) ? policy[user.role] : undefined;

// True only for an admin, or when the resource names this user for their role.
const canAccess = (user, resource, policy) => {
  if (!user || !resource) return false;
  if (user.role === ADMIN) return true;
  const field = ownerField(user, policy);
  if (!field) return false;
  const owner = resource[field];
  return owner !== null && owner !== undefined && String(owner) === String(user.id);
};

// For list queries: null means no restriction (admin); otherwise filter `field` by `userId`.
// Returns false when the role may not list this resource at all.
const ownershipFilter = (user, policy) => {
  if (user?.role === ADMIN) return null;
  const field = ownerField(user, policy);
  return field ? { field, userId: user.id } : false;
};

module.exports = {
  RESTAURANT_POLICY,
  CUSTOMER_PROFILE_POLICY,
  ORDER_POLICY, OFFER_POLICY, canAccess, ownershipFilter,
};
