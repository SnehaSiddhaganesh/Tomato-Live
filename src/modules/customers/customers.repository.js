const database = require('../../database/pool');
const { assignments } = require('../../utils/sql');

// Only customers: an id belonging to another role is "not found".
const find = async (userId) =>
  (
    await database.query(
      `SELECT u.id, u.name, u.email, u.phone, u.status,
              p.user_id AS profile_user_id, p.default_address, p.latitude, p.longitude
       FROM users u LEFT JOIN customer_profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.role = 'CUSTOMER'`,
      [userId]
    )
  )[0] || null;

const insert = async (userId, { defaultAddress, latitude = null, longitude = null }) => {
  await database.query(
    'INSERT INTO customer_profiles (user_id, default_address, latitude, longitude) VALUES (?, ?, ?, ?)',
    [userId, defaultAddress, latitude, longitude]
  );
  return find(userId);
};

const PROFILE = { defaultAddress: 'default_address', latitude: 'latitude', longitude: 'longitude' };

// Name lives on users and the rest on the profile: both change, or neither does.
const update = async (userId, changes) => {
  await database.transaction(async (tx) => {
    if (changes.name !== undefined) {
      await tx.query('UPDATE users SET name = ? WHERE id = ?', [changes.name, userId]);
    }
    const { clause, values } = assignments(changes, PROFILE);
    if (clause) {
      await tx.query(`UPDATE customer_profiles SET ${clause} WHERE user_id = ?`, [...values, userId]);
    }
  });
  return find(userId);
};

module.exports = { find, insert, update };
