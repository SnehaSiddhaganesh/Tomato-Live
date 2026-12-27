const { Router } = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('../modules/auth/auth.routes');
const restaurantRoutes = require('../modules/restaurants/restaurants.routes');
const customerRoutes = require('../modules/customers/customers.routes');
const orderRoutes = require('../modules/orders/orders.routes');
const paymentRoutes = require('../modules/payments/payments.routes');
const riderRoutes = require('../modules/riders/riders.routes');
const supportRoutes = require('../modules/support/support.routes');
const operationsRoutes = require('../modules/operations/operations.routes');
const evalRoutes = require('../modules/eval/eval.routes');

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/restaurants', restaurantRoutes);
router.use('/customers', customerRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/riders', riderRoutes);
router.use('/support', supportRoutes);
router.use('/operations', operationsRoutes);
router.use('/eval', evalRoutes);

module.exports = router;
