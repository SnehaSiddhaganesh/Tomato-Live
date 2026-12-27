const crypto = require('crypto');
const env = require('../../config/env');
const database = require('../../database/pool');
const redis = require('../../database/redis');
const { hashPassword } = require('../../utils/password');
const { signAccessToken } = require('../../utils/jwt');

const evalPassword = 'tomato-evaluation-password';
const boundedCoordinate = (value, limit, offset) =>
  Math.max(-limit, Math.min(limit, value + offset));

const randomToken = (role, index) =>
  `${role.toLowerCase()}-${crypto.randomUUID()}-${index}`;

const createActors = async ({ riders: riderCount, restaurants: restaurantCount, customers, near, rider_capacity }) => {
  const passwordHash = await hashPassword(evalPassword);
  const runId = crypto.randomUUID();
  const phoneFor = (role, index) => {
    const digits = crypto.randomBytes(5).readUInt32BE(0) % 100000000;
    return `+91${digits.toString().padStart(8, '0')}${String(index).padStart(2, '0')}${role === 'RIDER' ? '1' : role === 'RESTAURANT' ? '2' : '3'}`;
  };

  const result = await database.transaction(async (tx) => {
    const riderRows = [];
    for (let index = 1; index <= riderCount; index += 1) {
      const marker = randomToken('rider', index);
      const [inserted] = await tx.query(
        `INSERT INTO users
         (name, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, 'RIDER', 'ACTIVE')`,
        [`Eval Rider ${marker}`, `eval-${runId}-rider-${index}@example.test`, phoneFor('RIDER', index), passwordHash]
      );
      await tx.query(
        `INSERT INTO rider_profiles
         (user_id, vehicle_type, capacity, current_workload, availability_status)
         VALUES (?, 'Bicycle', ?, 0, 'UNAVAILABLE')`,
        [inserted.insertId, rider_capacity]
      );
      const offset = ((index - 1) % 5 - 2) * 0.001;
      riderRows.push({
        id: inserted.insertId,
        role: 'RIDER',
        latitude: boundedCoordinate(near.lat, 90, offset),
        longitude: boundedCoordinate(near.lng, 180, offset),
        capacity: rider_capacity,
      });
    }

    const restaurantRows = [];
    for (let index = 1; index <= restaurantCount; index += 1) {
      const [inserted] = await tx.query(
        `INSERT INTO users
         (name, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, 'RESTAURANT', 'ACTIVE')`,
        [`Eval Restaurant ${runId} ${index}`, `eval-${runId}-restaurant-${index}@example.test`, phoneFor('RESTAURANT', index), passwordHash]
      );
      const [restaurant] = await tx.query(
        `INSERT INTO restaurants
         (owner_user_id, name, phone, address, latitude, longitude, is_open)
         VALUES (?, ?, NULL, 'Evaluation address', ?, ?, TRUE)`,
        [
          inserted.insertId,
          `Eval Restaurant ${index}`,
          boundedCoordinate(near.lat, 90, index * 0.001),
          boundedCoordinate(near.lng, 180, index * 0.001),
        ]
      );
      restaurantRows.push({ id: restaurant.insertId, role: 'RESTAURANT' });
    }

    const customerRows = [];
    for (let index = 1; index <= customers; index += 1) {
      const [inserted] = await tx.query(
        `INSERT INTO users
         (name, email, phone, password_hash, role, status)
         VALUES (?, ?, ?, ?, 'CUSTOMER', 'ACTIVE')`,
        [`Eval Customer ${runId} ${index}`, `eval-${runId}-customer-${index}@example.test`, phoneFor('CUSTOMER', index), passwordHash]
      );
      customerRows.push({ id: inserted.insertId, role: 'CUSTOMER' });
    }

    return { riderRows, restaurantRows, customerRows };
  });

  const riderResults = [];
  for (const riderRow of result.riderRows) {
    await database.query(
      `UPDATE rider_profiles
       SET last_location_timestamp = ?, availability_status = 'AVAILABLE'
       WHERE user_id = ?`,
      [new Date(), riderRow.id]
    );
    const seenAt = new Date();
    const client = redis.getClient();
    await client.pipeline()
      .geoadd(redis.key('riders', 'geo'), riderRow.longitude, riderRow.latitude, String(riderRow.id))
      .set(
        redis.key('riders', 'seen', String(riderRow.id)),
        seenAt.toISOString(),
        'EX',
        env.riderLocationTtlSeconds
      )
      .exec();
    const row = await database.query(
      'SELECT id, role FROM users WHERE id = ?',
      [riderRow.id]
    );
    riderResults.push({
      id: row[0].id,
      token: signAccessToken(row[0]),
      capacity: riderRow.capacity,
    });
  }

  const restaurantResults = [];
  for (const restaurantRow of result.restaurantRows) {
    const [row] = await database.query(
      `SELECT u.id, u.role FROM users u
       JOIN restaurants r ON r.owner_user_id = u.id
       WHERE r.id = ?`,
      [restaurantRow.id]
    );
    restaurantResults.push({ id: row.id, token: signAccessToken(row) });
  }

  const customerResults = [];
  for (const customerRow of result.customerRows) {
    const [row] = await database.query(
      'SELECT id, role FROM users WHERE id = ?',
      [customerRow.id]
    );
    customerResults.push({ id: row.id, token: signAccessToken(row) });
  }

  return {
    riders: riderResults,
    restaurants: restaurantResults,
    customers: customerResults,
  };
};

module.exports = { createActors };
