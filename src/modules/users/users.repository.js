const database = require('../../database/pool');

const COLUMNS = 'id, name, email, phone, password_hash, role, status, created_at';

const findOne = async (column, value) => {
  // `column` comes only from the fixed calls below, never from a request.
  const rows = await database.query(`SELECT ${COLUMNS} FROM users WHERE ${column} = ?`, [value]);
  return rows[0] || null;
};

const insert = async ({ name, email, phone, passwordHash, role, status }) => {
  const result = await database.query(
    'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
    [name, email, phone, passwordHash, role, status]
  );
  return findOne('id', result.insertId);
};

module.exports = {
  insert,
  setStatus: (id, status) =>
    database.query('UPDATE users SET status = ? WHERE id = ?', [status, id]),
  findById: (id) => findOne('id', id),
  findByEmail: (email) => findOne('email', email),
  findByPhone: (phone) => findOne('phone', phone),
};
