// The only shape in which a user leaves the API. Fields are listed one by one, so that
// password_hash (or any column added later) is never exposed by accident.
const toPublicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  role: row.role,
  status: row.status,
  createdAt: row.created_at.toISOString(),
});

module.exports = { toPublicUser };
