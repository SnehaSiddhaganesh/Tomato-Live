// Creates an ADMIN from ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE and ADMIN_PASSWORD.
// Values come from the environment so that the password is not a command line argument.
const { z } = require('zod');
const database = require('../../database/pool');
const { accountFields } = require('../auth/auth.schema');
const { createAccount } = require('../auth/auth.service');

// Admins get a longer minimum than self-registered users.
const ADMIN_MIN_CHARACTERS = 12;
const adminFields = {
  ...accountFields,
  password: accountFields.password.refine(
    (value) => [...value].length >= ADMIN_MIN_CHARACTERS,
    `must be at least ${ADMIN_MIN_CHARACTERS} characters`
  ),
};

const createAdmin = async (source = process.env) => {
  const parsed = z.object(adminFields).safeParse({
    name: source.ADMIN_NAME,
    email: source.ADMIN_EMAIL,
    phone: source.ADMIN_PHONE,
    password: source.ADMIN_PASSWORD,
  });
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => `ADMIN_${String(i.path[0]).toUpperCase()}`);
    throw new Error(`Missing or invalid: ${[...new Set(names)].join(', ')}`);
  }
  return createAccount({ ...parsed.data, role: 'ADMIN' });
};

module.exports = createAdmin;

if (require.main === module) {
  createAdmin()
    .then((row) => console.log(`Admin created with id ${row.id}`))
    .catch((err) => {
      console.error(`Admin not created: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => database.close());
}
