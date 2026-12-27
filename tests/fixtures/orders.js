// Inserts the minimum rows needed by order tests. `run` is database.query or tx.query.
const HASH = `$2b$10$${'a'.repeat(53)}`;

const insertRow = async (run, table, row) => {
  const columns = Object.keys(row);
  const result = await run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    Object.values(row)
  );
  return result.insertId;
};

const seedCatalog = async (run) => {
  const user = (n, role) =>
    insertRow(run, 'users', {
      name: `user ${n}`,
      email: `u${n}@example.test`,
      phone: `+9198000001${n}`,
      password_hash: HASH,
      role,
    });
  const customerId = await user(10, 'CUSTOMER');
  const restaurant = async (ownerId, name) =>
    insertRow(run, 'restaurants', {
      owner_user_id: ownerId, name, address: 'Test road', latitude: 19.09, longitude: 74.74,
    });
  const restaurantId = await restaurant(await user(11, 'RESTAURANT'), 'One');
  const otherRestaurantId = await restaurant(await user(12, 'RESTAURANT'), 'Two');
  const menuItem = (id, name, price) =>
    insertRow(run, 'menu_items', { restaurant_id: id, name, price });

  return {
    customerId,
    restaurantId,
    otherRestaurantId,
    itemId: await menuItem(restaurantId, 'Thali', '149.90'),
    secondItemId: await menuItem(restaurantId, 'Lassi', '0.10'),
    otherItemId: await menuItem(otherRestaurantId, 'Dosa', '80.00'),
  };
};

module.exports = { insertRow, seedCatalog };
