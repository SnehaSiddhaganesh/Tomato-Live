const database = require('../../database/pool');
const location = require('./location.repository');

const findByUserId = async (userId) =>
  (
    await database.query(
      `SELECT rp.user_id AS rider_id, rp.vehicle_type, rp.capacity,
              rp.current_workload, rp.availability_status,
              rp.last_location_timestamp
       FROM rider_profiles rp
       JOIN users u ON u.id = rp.user_id
       WHERE rp.user_id = ? AND u.role = 'RIDER'`,
      [userId]
    )
  )[0] || null;

const insert = async (userId, { vehicleType, capacity }) =>
  database.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO rider_profiles
       (user_id, vehicle_type, capacity, current_workload, availability_status)
       VALUES (?, ?, ?, 0, 'UNAVAILABLE')`,
      [userId, vehicleType, capacity]
    );
    const [row] = await tx.query(
      `SELECT user_id AS rider_id, vehicle_type, capacity, current_workload,
              availability_status, last_location_timestamp
       FROM rider_profiles WHERE user_id = ?`,
      [userId]
    );
    return row;
  });

const updateProfile = async (userId, changes) => {
  const fields = [];
  const values = [];
  if (changes.vehicleType !== undefined) {
    fields.push('vehicle_type = ?');
    values.push(changes.vehicleType);
  }
  if (changes.capacity !== undefined) {
    fields.push('capacity = ?');
    values.push(changes.capacity);
  }
  if (fields.length === 0) return findByUserId(userId);

  await database.transaction(async (tx) => {
    const [row] = await tx.query(
      `SELECT capacity, current_workload
       FROM rider_profiles WHERE user_id = ? FOR UPDATE`,
      [userId]
    );
    if (!row) return;
    const nextCapacity = changes.capacity ?? row.capacity;
    if (row.current_workload > nextCapacity) {
      const { ConflictError } = require('../../utils/errors');
      throw new ConflictError('Capacity cannot be below the current workload');
    }
    await tx.query(
      `UPDATE rider_profiles SET ${fields.join(', ')} WHERE user_id = ?`,
      [...values, userId]
    );
  });
  return findByUserId(userId);
};

const setAvailability = async (userId, availabilityStatus) =>
  database.transaction(async (tx) => {
    const [row] = await tx.query(
      `SELECT capacity, current_workload
       FROM rider_profiles WHERE user_id = ? FOR UPDATE`,
      [userId]
    );
    if (!row) return null;
    if (availabilityStatus === 'AVAILABLE' && !(await location.isOnline(userId))) {
      const { ConflictError } = require('../../utils/errors');
      await location.markOffline(userId);
      throw new ConflictError('Rider must send a fresh location ping before becoming available');
    }
    if (availabilityStatus === 'AVAILABLE' && row.current_workload >= row.capacity) {
      const { ConflictError } = require('../../utils/errors');
      throw new ConflictError('Rider capacity is full');
    }
    await tx.query(
      'UPDATE rider_profiles SET availability_status = ? WHERE user_id = ?',
      [availabilityStatus, userId]
    );
    const [updated] = await tx.query(
      `SELECT user_id AS rider_id, vehicle_type, capacity, current_workload,
              availability_status, last_location_timestamp
       FROM rider_profiles WHERE user_id = ?`,
      [userId]
    );
    return updated;
  });

const claimCapacity = async (tx, userId) => {
  const [row] = await tx.query(
    `SELECT capacity, current_workload, availability_status
     FROM rider_profiles WHERE user_id = ? FOR UPDATE`,
    [userId]
  );
  if (!row) return false;
  if (row.availability_status !== 'AVAILABLE' || row.current_workload >= row.capacity) {
    return false;
  }
  await tx.query(
    'UPDATE rider_profiles SET current_workload = current_workload + 1 WHERE user_id = ?',
    [userId]
  );
  return true;
};

const releaseCapacity = async (tx, userId) => {
  await tx.query(
    `UPDATE rider_profiles
     SET current_workload = GREATEST(current_workload - 1, 0)
     WHERE user_id = ?`,
    [userId]
  );
};

module.exports = {
  findByUserId,
  insert,
  updateProfile,
  setAvailability,
  claimCapacity,
  releaseCapacity,
};
