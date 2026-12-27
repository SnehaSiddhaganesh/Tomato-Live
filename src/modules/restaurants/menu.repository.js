const database = require('../../database/pool');
const { assignments } = require('../../utils/sql');

const COLUMNS = 'id, restaurant_id, name, description, price, is_available';

// Every lookup includes the restaurant, so one restaurant can never reach another's items.
const find = async (restaurantId, itemId) =>
  (
    await database.query(`SELECT ${COLUMNS} FROM menu_items WHERE id = ? AND restaurant_id = ?`, [
      itemId,
      restaurantId,
    ])
  )[0] || null;

const list = (restaurantId, { availableOnly = false } = {}) =>
  database.query(
    `SELECT ${COLUMNS} FROM menu_items WHERE restaurant_id = ?
     ${availableOnly ? 'AND is_available = TRUE' : ''} ORDER BY name, id`,
    [restaurantId]
  );

const insert = async (restaurantId, { name, description = null, price, isAvailable = true }) => {
  const { insertId } = await database.query(
    'INSERT INTO menu_items (restaurant_id, name, description, price, is_available) VALUES (?, ?, ?, ?, ?)',
    [restaurantId, name, description, price, isAvailable]
  );
  return find(restaurantId, insertId);
};

const UPDATABLE = {
  name: 'name', description: 'description', price: 'price', isAvailable: 'is_available',
};
const update = async (restaurantId, itemId, changes) => {
  const { clause, values } = assignments(changes, UPDATABLE);
  await database.query(`UPDATE menu_items SET ${clause} WHERE id = ? AND restaurant_id = ?`, [
    ...values,
    itemId,
    restaurantId,
  ]);
  return find(restaurantId, itemId);
};

const remove = async (restaurantId, itemId) =>
  (
    await database.query('DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?', [
      itemId,
      restaurantId,
    ])
  ).affectedRows > 0;

module.exports = { find, list, insert, update, remove };
