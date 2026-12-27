const { Router } = require('express');
const { z } = require('zod');
const authenticate = require('../../middleware/authenticate');
const { requireAccountStatus } = require('../../middleware/requireActiveAccount');
const { requireRole } = require('../../middleware/authorize');
const validate = require('../../middleware/validate');
const {
  AuthorizationError,
  ConflictError,
  DuplicateRequestError,
  NotFoundError,
} = require('../../utils/errors');
const riders = require('./riders.repository');
const schemas = require('./riders.schema');
const location = require('./location.repository');
const offers = require('../dispatch/offers.repository');

const router = Router();
const signedIn = [authenticate, requireAccountStatus('ACTIVE', 'PENDING')];

const present = (row) => ({
  riderId: row.rider_id,
  vehicleType: row.vehicle_type,
  capacity: row.capacity,
  currentWorkload: row.current_workload,
  availabilityStatus: row.availability_status,
  lastLocationTimestamp: row.last_location_timestamp,
});

router.post(
  '/me',
  ...signedIn,
  requireRole('RIDER'),
  validate({ body: schemas.createProfile }),
  async (req, res) => {
    try {
      const row = await riders.insert(req.user.id, req.validated.body);
      res.status(201).json({ success: true, data: present(row) });
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      throw new DuplicateRequestError('A rider profile already exists', { cause: err });
    }
  }
);

router.get(
  '/me',
  ...signedIn,
  requireRole('RIDER'),
  async (req, res) => {
    const row = await riders.findByUserId(req.user.id);
    if (!row) throw new NotFoundError('Rider profile not found');
    res.json({ success: true, data: present(row) });
  }
);

router.patch(
  '/me',
  ...signedIn,
  requireRole('RIDER'),
  validate({ body: schemas.updateProfile }),
  async (req, res) => {
    const row = await riders.updateProfile(req.user.id, req.validated.body);
    if (!row) throw new NotFoundError('Rider profile not found');
    res.json({ success: true, data: present(row) });
  }
);

router.patch(
  '/me/availability',
  ...signedIn,
  requireRole('RIDER'),
  validate({ body: schemas.updateAvailability }),
  async (req, res) => {
    const row = await riders.setAvailability(
      req.user.id,
      req.validated.body.availabilityStatus ??
        ((req.validated.body.isAvailable ?? req.validated.body.available)
          ? 'AVAILABLE'
          : 'UNAVAILABLE')
    );
    if (!row) throw new NotFoundError('Rider profile not found');
    res.json({ success: true, data: present(row) });
  }
);

router.get(
  '/nearby',
  validate({ query: schemas.nearbyQuery }),
  async (req, res) => {
    const { latitude, longitude, lat, lng, radius, radiusKm, limit } = req.validated.query;
    const rows = await location.nearby({
      latitude: latitude ?? lat,
      longitude: longitude ?? lng,
      radiusKm: radiusKm ?? radius,
      limit,
    });
    res.json({ success: true, data: rows });
  }
);

router.post(
  '/:id/location',
  ...signedIn,
  requireRole('RIDER'),
  validate({ params: schemas.locationParams, body: schemas.locationBody }),
  async (req, res) => {
    const { id } = req.validated.params;
    if (String(id) !== String(req.user.id)) {
      throw new AuthorizationError('You can only update your own location');
    }
    const row = await location.updateLocation({
      riderId: id,
      latitude: req.validated.body.latitude ?? req.validated.body.lat,
      longitude: req.validated.body.longitude ?? req.validated.body.lng,
    });
    res.json({ success: true, data: row });
  }
);

router.get(
  '/:id/offers',
  ...signedIn,
  requireRole('RIDER'),
  validate({ params: schemas.locationParams }),
  async (req, res) => {
    const { id } = req.validated.params;
    if (String(id) !== String(req.user.id)) {
      throw new AuthorizationError('You can only retrieve your own offers');
    }
    const rows = await offers.listForRider(id);
    res.json({ offers: rows });
  }
);

router.post(
  '/:id/offers/:offerId/accept',
  ...signedIn,
  requireRole('RIDER'),
  validate({
    params: z.object({
      id: schemas.locationParams.shape.id,
      offerId: z.uuid(),
    }),
  }),
  async (req, res) => {
    const { id, offerId } = req.validated.params;
    if (String(id) !== String(req.user.id)) {
      throw new AuthorizationError('You can only accept your own offers');
    }
    const accepted = await offers.acceptOffer({ riderId: id, offerId });
    if (accepted.expired) {
      await offers.advanceNextOffer(accepted.orderId);
      throw new ConflictError('Offer has expired');
    }
    res.json({ success: true, data: accepted });
  }
);

router.post(
  '/:id/offers/:offerId/reject',
  ...signedIn,
  requireRole('RIDER'),
  validate({
    params: z.object({
      id: schemas.locationParams.shape.id,
      offerId: z.uuid(),
    }),
  }),
  async (req, res) => {
    const { id, offerId } = req.validated.params;
    if (String(id) !== String(req.user.id)) {
      throw new AuthorizationError('You can only reject your own offers');
    }
    const rejected = await offers.rejectOffer({ riderId: id, offerId });
    await offers.advanceNextOffer(rejected.orderId);
    res.json({ success: true, data: rejected });
  }
);

module.exports = router;
