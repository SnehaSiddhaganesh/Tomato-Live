// Constraints and transactions of the order tables, on real MySQL.
const env = require('../../src/config/env');
const database = require('../../src/database/pool');
const { createDatabase } = require('../../src/database/pool');
const { resetTestDatabase } = require('../helpers/db');
const { insertRow, seedCatalog } = require('../fixtures/orders');

let ids;
const run = (sql, params) => database.query(sql, params);
const order = (overrides = {}, exec = run) =>
  insertRow(exec, 'orders', {
    customer_id: ids.customerId,
    restaurant_id: ids.restaurantId,
    total_amount: '150.00',
    ...overrides,
  });
const line = (orderId, overrides = {}, exec = run) =>
  insertRow(exec, 'order_items', {
    order_id: orderId,
    restaurant_id: ids.restaurantId,
    menu_item_id: ids.itemId,
    item_name: 'Thali',
    unit_price: '149.90',
    quantity: 1,
    ...overrides,
  });
const record = (overrides = {}) =>
  insertRow(run, 'idempotency_records', {
    user_id: ids.customerId,
    idempotency_key: 'key-1',
    request_method: 'POST',
    request_path: '/test',
    request_hash: 'a'.repeat(64),
    expires_at: new Date(Date.now() + 60000),
    ...overrides,
  });
const count = async (table) => Number((await run(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  ids = await seedCatalog(run);
});
afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

describe('columns', () => {
  it('stores every money column as DECIMAL', async () => {
    const rows = await run(
      `SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS name, DATA_TYPE AS type
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?
       AND COLUMN_NAME IN ('price', 'unit_price', 'line_total', 'total_amount') ORDER BY name`,
      [env.mysql.database]
    );
    expect(rows).toEqual(
      ['menu_items.price', 'order_items.line_total', 'order_items.unit_price', 'orders.total_amount']
        .map((name) => ({ name, type: 'decimal' }))
    );
  });

  it('gives an order its defaults', async () => {
    const id = await order();
    const [row] = await run('SELECT * FROM orders WHERE id = ?', [id]);
    expect(row).toMatchObject({
      status: 'PLACED', payment_status: 'PENDING', currency: 'INR',
      total_amount: '150.00', rider_id: null,
    });
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.updated_at).toBeInstanceOf(Date);
  });

  it('computes exact line totals', async () => {
    const id = await order();
    await line(id, { quantity: 3 });
    await line(id, { menu_item_id: ids.secondItemId, unit_price: '0.10', quantity: 3 });
    const [row] = await run('SELECT SUM(line_total) AS total FROM order_items WHERE order_id = ?', [id]);
    expect(row.total).toBe('450.00');
  });
});

describe('constraints', () => {
  it.each([
    ['unknown customer', () => order({ customer_id: 999999 })],
    ['unknown restaurant', () => order({ restaurant_id: 999999 })],
    ['unknown rider', () => order({ rider_id: 999999 })],
    ['unknown status', () => order({ status: 'LOST' })],
    ['unknown payment status', () => order({ payment_status: 'MAYBE' })],
    ['negative total', () => order({ total_amount: '-0.01' })],
    ['missing total', () => order({ total_amount: null })],
    ['total too large', () => order({ total_amount: '10000000000.00' })],
    ['bad currency', () => order({ currency: 'rs' })],
    ['bad latitude', () => order({ delivery_latitude: 91 })],
    ['negative price', () => insertRow(run, 'menu_items', { restaurant_id: ids.restaurantId, name: 'x', price: -1 })],
    ['duplicate menu name', () => insertRow(run, 'menu_items', { restaurant_id: ids.restaurantId, name: 'thali', price: 1 })],
    ['zero quantity', async () => line(await order(), { quantity: 0 })],
    ['huge quantity', async () => line(await order(), { quantity: 101 })],
    ["another restaurant's item", async () => line(await order(), { menu_item_id: ids.otherItemId })],
    ['item restaurant differing from order', async () =>
      line(await order(), { menu_item_id: ids.otherItemId, restaurant_id: ids.otherRestaurantId })],
    ['unknown history status', async () =>
      insertRow(run, 'order_status_history', { order_id: await order(), to_status: 'LOST' })],
    ['history without order', () => insertRow(run, 'order_status_history', { order_id: 999999, to_status: 'PLACED' })],
    ['completed record without response', () => record({ status: 'COMPLETED' })],
    ['empty idempotency key', () => record({ idempotency_key: '' })],
  ])('rejects %s', async (_label, attempt) => {
    await expect(attempt()).rejects.toMatchObject({ source: 'mysql' });
  });

  it('rejects the same menu item twice in one order', async () => {
    const id = await order();
    await line(id);
    await expect(line(id)).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  it.each([
    ['users', () => ids.customerId],
    ['restaurants', () => ids.restaurantId],
    ['menu_items', () => ids.itemId],
  ])('does not delete a %s row used by an order', async (table, id) => {
    await line(await order());
    await expect(run(`DELETE FROM ${table} WHERE id = ?`, [id()])).rejects.toMatchObject({
      code: 'ER_ROW_IS_REFERENCED_2',
    });
  });

  it('keeps past order prices when the menu changes', async () => {
    const id = await order();
    await line(id);
    await run("UPDATE menu_items SET price = 999, name = 'New' WHERE id = ?", [ids.itemId]);
    expect(await run('SELECT item_name, unit_price FROM order_items WHERE order_id = ?', [id])).toEqual([
      { item_name: 'Thali', unit_price: '149.90' },
    ]);
  });

  it('scopes idempotency keys to a user, case-sensitively', async () => {
    await record();
    await expect(record()).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    await expect(record({ idempotency_key: 'KEY-1' })).resolves.toBeDefined();
    const [owner] = await run('SELECT owner_user_id AS id FROM restaurants LIMIT 1');
    await expect(record({ user_id: owner.id })).resolves.toBeDefined();
  });
});

describe('transactions', () => {
  const placeOrder = (tx, { quantity = 1 } = {}) =>
    (async () => {
      const id = await order({}, tx.query);
      await line(id, { quantity }, tx.query);
      await insertRow(tx.query, 'order_status_history', { order_id: id, to_status: 'PLACED' });
      return id;
    })();

  it('commits all rows together', async () => {
    const id = await database.transaction((tx) => placeOrder(tx));
    expect(id).toEqual(expect.any(Number));
    for (const table of ['orders', 'order_items', 'order_status_history']) {
      expect(await count(table)).toBe(1);
    }
  });

  it('leaves nothing behind when a later statement fails', async () => {
    await expect(database.transaction((tx) => placeOrder(tx, { quantity: 0 }))).rejects.toMatchObject({
      code: 'ER_CHECK_CONSTRAINT_VIOLATED',
    });
    expect(await count('orders')).toBe(0);
  });

  it('rolls back on an application error and releases the connection', async () => {
    const single = createDatabase({ ...env.mysql, connectionLimit: 1 });
    for (let i = 0; i < 3; i += 1) {
      await expect(
        single.transaction(async (tx) => {
          await order({}, tx.query);
          throw new Error('stop');
        })
      ).rejects.toThrow('stop');
    }
    expect(await single.query('SELECT COUNT(*) AS n FROM orders')).toEqual([{ n: 0 }]);
    await single.close();
  });

  it('retries the victim of a real deadlock', async () => {
    const [a, b] = [await order(), await order()];
    let waiting = 2;
    let release;
    const bothHoldOneLock = new Promise((resolve) => (release = resolve));
    let attempts = 0;
    const lockBoth = (first, second) =>
      database.transaction(async (tx) => {
        attempts += 1;
        const touch = (id) =>
          tx.query('UPDATE orders SET total_amount = total_amount + 1 WHERE id = ?', [id]);
        await touch(first);
        if (--waiting === 0) release();
        await bothHoldOneLock;
        await touch(second);
      });

    await Promise.all([lockBoth(a, b), lockBoth(b, a)]);

    expect(attempts).toBe(3);
    const rows = await run('SELECT total_amount AS total FROM orders ORDER BY id');
    expect(rows).toEqual([{ total: '152.00' }, { total: '152.00' }]);
  });
});
