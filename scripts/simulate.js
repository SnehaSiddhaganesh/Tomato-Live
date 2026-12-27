#!/usr/bin/env node

const crypto = require('crypto');

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const integerOption = (value, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`Invalid numeric option: ${value}`);
  }
  return number;
};

const parseArgs = (argv = process.argv.slice(2), env = process.env) => {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith('--')) continue;
    const [name, inline] = argument.slice(2).split('=');
    options[name] = inline === undefined ? argv[++index] : inline;
  }

  const defaultOrders = 200 + crypto.randomInt(101);
  return {
    baseUrl: (options['base-url'] || env.SIMULATION_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, ''),
    riders: integerOption(options.riders ?? env.SIMULATION_RIDERS, 100, { min: 1, max: 100 }),
    restaurants: integerOption(options.restaurants ?? env.SIMULATION_RESTAURANTS, 2, { min: 1, max: 20 }),
    customers: integerOption(options.customers ?? env.SIMULATION_CUSTOMERS, 5, { min: 1, max: 100 }),
    orders: integerOption(options.orders ?? env.SIMULATION_ORDERS, defaultOrders, { min: 1, max: 10000 }),
    concurrency: integerOption(options.concurrency ?? env.SIMULATION_CONCURRENCY, 10, { min: 1, max: 100 }),
    durationMs: integerOption(options.duration ?? env.SIMULATION_DURATION_MS, 180000, { min: 1000, max: 86400000 }),
    gpsIntervalMs: integerOption(options['gps-interval'] ?? env.SIMULATION_GPS_INTERVAL_MS, 5000, { min: 100, max: 60000 }),
    nearLat: Number(options.lat ?? env.SIMULATION_LAT ?? 19.9975),
    nearLng: Number(options.lng ?? env.SIMULATION_LNG ?? 73.7898),
    riderCapacity: integerOption(options.capacity ?? env.SIMULATION_RIDER_CAPACITY, 2, { min: 1, max: 100 }),
    webhookSecret: env.WEBHOOK_SECRET || '',
  };
};

const bounded = (value, minimum, maximum) =>
  Math.max(minimum, Math.min(maximum, value));

const createMetrics = () => ({
  dispatchLatencyMs: [],
  successfulAssignments: 0,
  failedAssignments: 0,
  doubleAssignments: 0,
  capacityViolations: 0,
  expiredOffers: 0,
  apiErrors: 0,
  createdOrders: 0,
  completedOrders: 0,
});

const apiRequest = async ({
  baseUrl,
  path,
  token,
  method = 'GET',
  body,
  headers = {},
  fetchImpl = globalThis.fetch,
  metrics,
}) => {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  let serializedBody;
  if (body !== undefined) {
    serializedBody = typeof body === 'string' ? body : JSON.stringify(body);
    requestHeaders['Content-Type'] = 'application/json';
  }

  const response = await fetchImpl(`${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: serializedBody,
  });
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!response.ok) {
    if (metrics) metrics.apiErrors += 1;
    const error = new Error(
      `API ${method} ${path} returned ${response.status}: ${
        parsed?.error?.message || parsed?.message || text || 'No response body'
      }`
    );
    error.status = response.status;
    error.body = parsed;
    throw error;
  }
  return parsed;
};

const signedWebhook = ({ webhookSecret, orderId, amount }) => {
  if (!webhookSecret) throw new Error('WEBHOOK_SECRET is required for payment simulation');
  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: `simulation-payment-${crypto.randomUUID()}`,
    type: 'payment.succeeded',
    data: { order_id: String(orderId), amount: Number(amount) },
  });
  const signature = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${body}`)
    .digest('hex');
  return { body, signatureHeader: `t=${timestamp},v1=${signature}` };
};

const workerPool = async (items, concurrency, worker) => {
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
};

const setupActors = async (context) => {
  const response = await apiRequest({
    baseUrl: context.baseUrl,
    path: '/api/eval/actors',
    method: 'POST',
    body: {
      riders: context.riders,
      restaurants: context.restaurants,
      customers: context.customers,
      near: { lat: context.nearLat, lng: context.nearLng },
      rider_capacity: context.riderCapacity,
    },
    fetchImpl: context.fetchImpl,
    metrics: context.metrics,
  });
  context.riderActors = response.riders;
  context.restaurantActors = response.restaurants;
  context.customerActors = response.customers;

  await workerPool(context.restaurantActors, context.concurrency, async (restaurant) => {
    const item = await apiRequest({
      baseUrl: context.baseUrl,
      path: `/api/restaurants/${restaurant.id}/menu-items`,
      token: restaurant.token,
      method: 'POST',
      body: {
        name: `Simulation Item ${restaurant.id}`,
        description: 'Real menu item created by the load simulator',
        price: '149.90',
        isAvailable: true,
      },
      fetchImpl: context.fetchImpl,
      metrics: context.metrics,
    });
    restaurant.menuItemId = item.data.id;
  });
};

const createAndReadyOrder = async (context, index) => {
  const customer = context.customerActors[index % context.customerActors.length];
  const restaurant = context.restaurantActors[index % context.restaurantActors.length];
  const rider = context.riderActors[index % context.riderActors.length];
  const idempotencyKey = `simulation-${crypto.randomUUID()}`;
  const order = await apiRequest({
    baseUrl: context.baseUrl,
    path: '/api/orders',
    token: customer.token,
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: {
      restaurantId: restaurant.id,
      items: [{ menuItemId: restaurant.menuItemId, quantity: 1 }],
      deliveryAddress: 'Simulation destination',
      deliveryLatitude: bounded(context.nearLat + ((index % 20) - 10) * 0.001, -90, 90),
      deliveryLongitude: bounded(context.nearLng + ((index % 20) - 10) * 0.001, -180, 180),
    },
    fetchImpl: context.fetchImpl,
    metrics: context.metrics,
  });
  const orderId = order.data.id;
  context.metrics.createdOrders += 1;

  const payment = signedWebhook({
    webhookSecret: context.webhookSecret,
    orderId,
    amount: order.data.total,
  });
  await apiRequest({
    baseUrl: context.baseUrl,
    path: '/api/payments/webhook',
    method: 'POST',
    headers: { 'x-signature': payment.signatureHeader },
    body: payment.body,
    fetchImpl: context.fetchImpl,
    metrics: context.metrics,
  });

  await apiRequest({
    baseUrl: context.baseUrl,
    path: `/api/orders/${orderId}/status`,
    token: restaurant.token,
    method: 'POST',
    body: { status: 'ACCEPTED', reason: 'Simulation preparation started' },
    fetchImpl: context.fetchImpl,
    metrics: context.metrics,
  });
  await apiRequest({
    baseUrl: context.baseUrl,
    path: `/api/orders/${orderId}/status`,
    token: restaurant.token,
    method: 'POST',
    body: { status: 'READY', reason: 'Simulation restaurant ready' },
    fetchImpl: context.fetchImpl,
    metrics: context.metrics,
  });

  context.orderReadyAt.set(orderId, Date.now());
  context.orderActors.set(orderId, { customer, restaurant, rider });
};

const moveRiders = async (context) => {
  await workerPool(context.riderActors, context.concurrency, async (rider, index) => {
    const step = (Date.now() / 1000 + index) % 100;
    const latitude = bounded(context.nearLat + Math.sin(step) * 0.003, -90, 90);
    const longitude = bounded(context.nearLng + Math.cos(step) * 0.003, -180, 180);
    await apiRequest({
      baseUrl: context.baseUrl,
      path: `/api/riders/${rider.id}/location`,
      token: rider.token,
      method: 'POST',
      body: { latitude, longitude },
      fetchImpl: context.fetchImpl,
      metrics: context.metrics,
    });
  });
};

const pollOffers = async (context) => {
  await workerPool(context.riderActors, context.concurrency, async (rider) => {
    let response;
    try {
      response = await apiRequest({
        baseUrl: context.baseUrl,
        path: `/api/riders/${rider.id}/offers`,
        token: rider.token,
        fetchImpl: context.fetchImpl,
        metrics: context.metrics,
      });
    } catch {
      return;
    }

    for (const offer of response.offers || []) {
      if (context.assignmentMap.has(String(offer.order_id))) continue;
      try {
        await apiRequest({
          baseUrl: context.baseUrl,
          path: `/api/riders/${rider.id}/offers/${offer.offer_id}/accept`,
          token: rider.token,
          method: 'POST',
          fetchImpl: context.fetchImpl,
          metrics: context.metrics,
        });
      } catch (error) {
        if (error.status === 409) {
          if (/expired/i.test(error.body?.error?.message || '')) context.metrics.expiredOffers += 1;
          continue;
        }
        continue;
      }

      const orderId = String(offer.order_id);
      const current = context.assignmentMap.get(orderId);
      if (current && current !== String(rider.id)) {
        context.metrics.doubleAssignments += 1;
      }
      context.assignmentMap.set(orderId, String(rider.id));
      context.metrics.successfulAssignments += 1;

      const activeCount = [...context.assignmentMap.values()]
        .filter((assignedRider) => assignedRider === String(rider.id)).length;
      if (activeCount > rider.capacity) context.metrics.capacityViolations += 1;

      const readyAt = context.orderReadyAt.get(Number(orderId));
      if (readyAt) {
        context.metrics.dispatchLatencyMs.push(Date.now() - readyAt);
      }

      context.progressQueue.push({ rider, orderId });
    }
  });
};

const progressOrders = async (context) => {
  const queue = context.progressQueue.splice(0);
  await workerPool(queue, context.concurrency, async ({ rider, orderId }) => {
    await sleep(250);
    try {
      await apiRequest({
        baseUrl: context.baseUrl,
        path: `/api/orders/${orderId}/status`,
        token: rider.token,
        method: 'POST',
        body: { status: 'PICKED_UP', reason: 'Simulation pickup' },
        fetchImpl: context.fetchImpl,
        metrics: context.metrics,
      });
      await sleep(250);
      await apiRequest({
        baseUrl: context.baseUrl,
        path: `/api/orders/${orderId}/status`,
        token: rider.token,
        method: 'POST',
        body: { status: 'DELIVERED', reason: 'Simulation delivery' },
        fetchImpl: context.fetchImpl,
        metrics: context.metrics,
      });
      context.metrics.completedOrders += 1;
    } catch {
      // The order remains in its real backend state; it is counted in metrics only as unfinished.
    }
  });
};

const summarize = (metrics) => {
  const latencies = metrics.dispatchLatencyMs;
  const sorted = [...latencies].sort((left, right) => left - right);
  const percentile = (fraction) =>
    sorted.length === 0
      ? null
      : sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  return {
    dispatchLatencyMs: {
      count: latencies.length,
      min: latencies.length ? Math.min(...latencies) : null,
      average: latencies.length
        ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
        : null,
      p95: percentile(0.95),
      max: latencies.length ? Math.max(...latencies) : null,
    },
    successfulAssignments: metrics.successfulAssignments,
    failedAssignments: metrics.failedAssignments,
    doubleAssignments: metrics.doubleAssignments,
    capacityViolations: metrics.capacityViolations,
    expiredOffers: metrics.expiredOffers,
    apiErrors: metrics.apiErrors,
    createdOrders: metrics.createdOrders,
    completedOrders: metrics.completedOrders,
  };
};

const runSimulation = async (input = {}) => {
  const context = {
    ...parseArgs([], process.env),
    ...input,
    fetchImpl: input.fetchImpl || globalThis.fetch,
    metrics: createMetrics(),
    riderActors: [],
    restaurantActors: [],
    customerActors: [],
    orderReadyAt: new Map(),
    orderActors: new Map(),
    assignmentMap: new Map(),
    progressQueue: [],
  };

  await setupActors(context);

  const gpsTimer = setInterval(() => {
    moveRiders(context).catch(() => {});
  }, context.gpsIntervalMs);

  const orderIndexes = Array.from({ length: context.orders }, (_, index) => index);
  await workerPool(orderIndexes, context.concurrency, async (index) => {
    try {
      await createAndReadyOrder(context, index);
    } catch {
      // API errors are recorded in the shared metrics by apiRequest.
    }
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < context.durationMs) {
    await pollOffers(context);
    await progressOrders(context);
    await sleep(Math.min(1000, context.durationMs - (Date.now() - startedAt)));
  }

  clearInterval(gpsTimer);
  await moveRiders(context);

  context.metrics.failedAssignments =
    Math.max(0, context.metrics.createdOrders - context.metrics.successfulAssignments);

  return summarize(context.metrics);
};

const main = async () => {
  if (!process.env.WEBHOOK_SECRET) {
    throw new Error('WEBHOOK_SECRET is required');
  }
  const options = parseArgs();
  const result = await runSimulation(options);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Simulation failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  parseArgs,
  createMetrics,
  apiRequest,
  signedWebhook,
  workerPool,
  summarize,
  runSimulation,
};
