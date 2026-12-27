const { Router } = require('express');
const validate = require('../../middleware/validate');
const authenticate = require('../../middleware/authenticate');
const { requireAccountStatus } = require('../../middleware/requireActiveAccount');
const { requireRole, requireOwnership } = require('../../middleware/authorize');
const { CUSTOMER_PROFILE_POLICY } = require('../../utils/policies');
const { DuplicateRequestError, NotFoundError } = require('../../utils/errors');
const customers = require('./customers.repository');
const schemas = require('./customers.schema');

const router = Router();
const signedIn = [authenticate, requireAccountStatus('ACTIVE')];

const present = (row) => ({
  userId: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  defaultAddress: row.default_address,
  latitude: row.latitude === null ? null : Number(row.latitude),
  longitude: row.longitude === null ? null : Number(row.longitude),
});
const ok = (res, row, status = 200) => res.status(status).json({ success: true, data: present(row) });
const withProfile = (row) => {
  if (!row || row.profile_user_id === null) throw new NotFoundError('Customer profile not found');
  return row;
};

router.post(
  '/me',
  ...signedIn,
  requireRole('CUSTOMER'),
  validate({ body: schemas.createProfile }),
  async (req, res) => {
    try {
      ok(res, await customers.insert(req.user.id, req.validated.body), 201);
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      throw new DuplicateRequestError('A profile already exists', { cause: err });
    }
  }
);

const read = async (req, res) => ok(res, withProfile(await customers.find(req.targetUserId)));
const change = async (req, res) => {
  withProfile(await customers.find(req.targetUserId));
  ok(res, await customers.update(req.targetUserId, req.validated.body));
};

const self = (req, res, next) => {
  req.targetUserId = req.user.id;
  next();
};
router.get('/me', ...signedIn, requireRole('CUSTOMER'), self, read);
router.patch(
  '/me',
  ...signedIn,
  requireRole('CUSTOMER'),
  validate({ body: schemas.updateProfile }),
  self,
  change
);

// By id: the customer themselves, or an admin.
const ownsProfile = requireOwnership({
  name: 'Customer profile',
  policy: CUSTOMER_PROFILE_POLICY,
  load: async (req) => {
    req.targetUserId = req.validated.params.userId;
    // The id alone decides ownership, so other ids are refused whether or not they exist.
    return { customerUserId: req.targetUserId };
  },
});
router.get('/:userId', ...signedIn, validate({ params: schemas.userParams }), ownsProfile, read);
router.patch(
  '/:userId',
  ...signedIn,
  validate({ params: schemas.userParams, body: schemas.updateProfile }),
  ownsProfile,
  change
);

module.exports = router;
