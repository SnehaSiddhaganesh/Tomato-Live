const { Router } = require('express');
const validate = require('../../middleware/validate');
const authenticate = require('../../middleware/authenticate');
const { requireAccountStatus } = require('../../middleware/requireActiveAccount');
const { requireRole, requireOwnership } = require('../../middleware/authorize');
const { RESTAURANT_POLICY } = require('../../utils/policies');
const {
  AuthorizationError,
  ConflictError,
  DuplicateRequestError,
  NotFoundError,
} = require('../../utils/errors');
const restaurants = require('./restaurants.repository');
const menu = require('./menu.repository');
const present = require('./restaurants.presenter');
const schemas = require('./restaurants.schema');
const users = require('../users/users.repository');

const router = Router();
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

// PENDING owners may set up their profile and menu; suspended accounts are stopped at once.
const signedIn = [authenticate, requireAccountStatus('ACTIVE', 'PENDING')];
const ownsRestaurant = requireOwnership({
  name: 'Restaurant',
  policy: RESTAURANT_POLICY,
  load: async (req) => {
    const row = await restaurants.findById(req.validated.params.restaurantId);
    return row && { ...row, restaurantUserId: row.owner_user_id };
  },
});
// Order matters: identify the caller, validate, then check they own the restaurant.
const manage = (schemaParts) => [...signedIn, validate(schemaParts), ownsRestaurant];

const duplicateItem = (err) => {
  if (err.code !== 'ER_DUP_ENTRY') throw err;
  throw new DuplicateRequestError('A menu item with this name already exists', { cause: err });
};

const visibleRestaurant = async (id) => {
  const row = await restaurants.findVisibleById(id);
  if (!row) throw new NotFoundError('Restaurant not found');
  return row;
};

// Public browsing.
router.get('/', validate({ query: schemas.listQuery }), async (req, res) => {
  const { query } = req.validated;
  const rows = await restaurants.listVisible(query);
  res.json({ success: true, data: rows.map(present.publicRestaurant), meta: query });
});

router.get(
  '/mine',
  ...signedIn,
  requireRole('RESTAURANT'),
  validate({ query: schemas.listQuery }),
  async (req, res) => {
    const { query } = req.validated;
    const rows = await restaurants.listByOwner(req.user.id, query);
    res.json({ success: true, data: rows.map(present.ownedRestaurant), meta: query });
  }
);

router.get('/:restaurantId', validate({ params: schemas.restaurantParams }), async (req, res) => {
  ok(res, present.publicRestaurant(await visibleRestaurant(req.validated.params.restaurantId)));
});

router.get('/:restaurantId/menu', validate({ params: schemas.restaurantParams }), async (req, res) => {
  const { id } = await visibleRestaurant(req.validated.params.restaurantId);
  const items = await menu.list(id, { availableOnly: true });
  ok(res, items.map(present.menuItem));
});

// Management.
router.post(
  '/',
  ...signedIn,
  requireRole('RESTAURANT'),
  validate({ body: schemas.createRestaurant }),
  async (req, res) => {
    const row = await restaurants.insert(req.user.id, req.validated.body);
    ok(res, present.ownedRestaurant(row), 201);
  }
);

router.patch(
  '/:restaurantId',
  ...manage({ params: schemas.restaurantParams, body: schemas.updateRestaurant }),
  async (req, res) => {
    const { body } = req.validated;
    if (body.isOpen && (await users.findById(req.resource.owner_user_id)).status !== 'ACTIVE') {
      throw new AuthorizationError('The restaurant account is not approved yet');
    }
    ok(res, present.ownedRestaurant(await restaurants.update(req.resource.id, body)));
  }
);

router.get(
  '/:restaurantId/menu-items',
  ...manage({ params: schemas.restaurantParams }),
  async (req, res) => ok(res, (await menu.list(req.resource.id)).map(present.menuItem))
);

router.post(
  '/:restaurantId/menu-items',
  ...manage({ params: schemas.restaurantParams, body: schemas.createItem }),
  async (req, res) => {
    const row = await menu.insert(req.resource.id, req.validated.body).catch(duplicateItem);
    ok(res, present.menuItem(row), 201);
  }
);

router.patch(
  '/:restaurantId/menu-items/:itemId',
  ...manage({ params: schemas.itemParams, body: schemas.updateItem }),
  async (req, res) => {
    const { itemId } = req.validated.params;
    const row = await menu.update(req.resource.id, itemId, req.validated.body).catch(duplicateItem);
    if (!row) throw new NotFoundError('Menu item not found');
    ok(res, present.menuItem(row));
  }
);

router.delete(
  '/:restaurantId/menu-items/:itemId',
  ...manage({ params: schemas.itemParams }),
  async (req, res) => {
    let removed;
    try {
      removed = await menu.remove(req.resource.id, req.validated.params.itemId);
    } catch (err) {
      if (err.code !== 'ER_ROW_IS_REFERENCED_2') throw err;
      throw new ConflictError('This item is on past orders. Set isAvailable to false instead', {
        cause: err,
      });
    }
    if (!removed) throw new NotFoundError('Menu item not found');
    res.status(204).end();
  }
);

module.exports = router;
