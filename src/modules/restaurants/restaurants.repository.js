const database = require('../../database/pool');
const { assignments } = require('../../utils/sql');

const COLUMNS = 'r.id, r.owner_user_id, r.name, r.phone, r.address, r.latitude, r.longitude, r.is_open';
// Publicly visible: the owning account has been approved and is in good standing.
const VISIBLE = "JOIN users u ON u.id = r.owner_user_id AND u.status = 'ACTIVE'";

const first = async (sql, params) => (await database.query(sql, params))[0] || null;

const findById = (id) => first(`SELECT ${COLUMNS} FROM restaurants r WHERE r.id = ?`, [id]);
const findVisibleById = (id) =>
  first(`SELECT ${COLUMNS} FROM restaurants r ${VISIBLE} WHERE r.id = ?`, [id]);

// Pagination values have already passed Zod integer validation. MySQL/TiDB prepared
// placeholders for LIMIT/OFFSET are not consistent across deployed database versions.
const page = ({ page: number, limit }) => ({
  limit,
  offset: (number - 1) * limit,
});

const listVisible = (paging) => {
  const { limit, offset } = page(paging);
  return database.query(
    `SELECT ${COLUMNS} FROM restaurants r ${VISIBLE} ORDER BY r.id LIMIT ${limit} OFFSET ${offset}`
  );
};
const listByOwner = (ownerId, paging) => {
  const { limit, offset } = page(paging);
  return database.query(
    `SELECT ${COLUMNS} FROM restaurants r WHERE r.owner_user_id = ? ORDER BY r.id LIMIT ${limit} OFFSET ${offset}`,
    [ownerId]
  );
};

const insert = async (ownerId, { name, phone = null, address, latitude, longitude }) => {
  const { insertId } = await database.query(
    'INSERT INTO restaurants (owner_user_id, name, phone, address, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)',
    [ownerId, name, phone, address, latitude, longitude]
  );
  return findById(insertId);
};

const UPDATABLE = {
  name: 'name', phone: 'phone', address: 'address',
  latitude: 'latitude', longitude: 'longitude', isOpen: 'is_open',
};
const update = async (id, changes) => {
  const { clause, values } = assignments(changes, UPDATABLE);
  await database.query(`UPDATE restaurants SET ${clause} WHERE id = ?`, [...values, id]);
  return findById(id);
};

module.exports = { findById, findVisibleById, listVisible, listByOwner, insert, update };
