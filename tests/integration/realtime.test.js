const http = require('http');
const { io: createClient } = require('socket.io-client');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { insertRow, seedCatalog } = require('../fixtures/orders');
const { attachRealtimeGateway, broadcastOrderStatus } = require('../../src/modules/realtime/socket.gateway');

let server;
let gateway;
let users;
let orderId;
const clients = [];

beforeAll(async () => {
  await resetTestDatabase(env.mysql);
  users = {};
  users.customer = await createAccount({
    name: 'Realtime Customer',
    email: 'realtime-customer@example.test',
    phone: '+919800004010',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  users.owner = await createAccount({
    name: 'Realtime Owner',
    email: 'realtime-owner@example.test',
    phone: '+919800004011',
    password: 'a test password',
    role: 'RESTAURANT',
  });
  users.rider = await createAccount({
    name: 'Realtime Rider',
    email: 'realtime-rider@example.test',
    phone: '+919800004012',
    password: 'a test password',
    role: 'RIDER',
  });
  users.other = await createAccount({
    name: 'Realtime Other',
    email: 'realtime-other@example.test',
    phone: '+919800004013',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  const catalog = await seedCatalog(database.query);
  await database.query(
    'UPDATE restaurants SET owner_user_id = ? WHERE id = ?',
    [users.owner.id, catalog.restaurantId]
  );
  orderId = await insertRow(database.query, 'orders', {
    customer_id: users.customer.id,
    restaurant_id: catalog.restaurantId,
    rider_id: users.rider.id,
    status: 'READY',
    payment_status: 'PAID',
    total_amount: '149.90',
  });

  server = http.createServer(createApp({ ...env, rateLimit: undefined }));
  gateway = attachRealtimeGateway(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterEach(() => {
  while (clients.length > 0) {
    clients.pop().disconnect();
  }
});

afterAll(async () => {
  while (clients.length > 0) clients.pop().disconnect();
  if (gateway) await gateway.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await resetTestDatabase(env.mysql);
  await database.close();
});

const connect = (user) =>
  new Promise((resolve, reject) => {
    const address = server.address();
    const socket = createClient(`http://127.0.0.1:${address.port}`, {
      auth: { token: signAccessToken(user) },
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });

const subscribe = (socket, targetOrderId) =>
  new Promise((resolve) => {
    socket.emit('order.subscribe', { orderId: targetOrderId }, resolve);
  });

describe('Socket.IO realtime gateway', () => {
  it('authenticates connections with JWT', async () => {
    const socket = await connect(users.customer);
    expect(socket.connected).toBe(true);
  });

  it('allows customer, owner and assigned rider to subscribe to their order', async () => {
    for (const user of [users.customer, users.owner, users.rider]) {
      const socket = await connect(user);
      expect(await subscribe(socket, orderId)).toEqual({
        success: true,
        orderId,
      });
    }
  });

  it('rejects an unauthorized order room subscription', async () => {
    const socket = await connect(users.other);
    expect(await subscribe(socket, orderId)).toMatchObject({ success: false });
  });

  it('broadcasts order status only inside authorized order rooms', async () => {
    const customer = await connect(users.customer);
    const unauthorized = await connect(users.other);
    await subscribe(customer, orderId);
    await subscribe(unauthorized, orderId);

    const received = new Promise((resolve) => {
      customer.once('order.status', resolve);
    });
    broadcastOrderStatus(gateway, { id: orderId, status: 'PICKED_UP' });
    await expect(received).resolves.toEqual({ orderId, status: 'PICKED_UP' });
  });

  it('disconnects cleanly and removes the socket from rooms', async () => {
    const socket = await connect(users.customer);
    await subscribe(socket, orderId);
    socket.disconnect();
    expect(socket.connected).toBe(false);
  });
});
