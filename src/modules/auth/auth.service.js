const env = require('../../config/env');
const users = require('../users/users.repository');
const { toPublicUser } = require('../users/users.presenter');
const { INITIAL_STATUS, LOGIN_STATUSES } = require('../users/users.roles');
const { hashPassword, verifyPassword } = require('../../utils/password');
const { signAccessToken } = require('../../utils/jwt');
const {
  AuthenticationError,
  AuthorizationError,
  DuplicateRequestError,
} = require('../../utils/errors');

const session = (row) => ({
  user: toPublicUser(row),
  accessToken: signAccessToken(row),
  tokenType: 'Bearer',
  expiresIn: env.jwtExpiresInSeconds,
});

// The unique indexes decide, so that simultaneous requests cannot both succeed.
const createAccount = async ({ name, email, phone, password, role }) => {
  const passwordHash = await hashPassword(password);
  try {
    return await users.insert({
      name, email, phone, passwordHash, role, status: INITIAL_STATUS[role],
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new DuplicateRequestError('An account with this email or phone already exists', {
        cause: err,
      });
    }
    throw err;
  }
};

const register = async (input) => session(await createAccount(input));

// Compared against when no account exists, so both failures take about the same time.
// Made at load time: making it during the first such login would slow that one request.
const dummyHash = hashPassword('no-such-account-placeholder');

const login = async ({ email, phone, password }) => {
  const row = email ? await users.findByEmail(email) : await users.findByPhone(phone);
  const matches = await verifyPassword(password, row ? row.password_hash : await dummyHash);
  if (!row || !matches) throw new AuthenticationError('Invalid credentials');
  // Checked after the password, so account status is not revealed to strangers.
  if (!LOGIN_STATUSES.includes(row.status)) throw new AuthorizationError('Account is not active');
  return session(row);
};

module.exports = { register, login, createAccount };
