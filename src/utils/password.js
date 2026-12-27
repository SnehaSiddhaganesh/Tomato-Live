const bcrypt = require('bcrypt');
const env = require('../config/env');
const { ValidationError } = require('./errors');

const MIN_CHARACTERS = 8;
// bcrypt silently ignores everything after 72 bytes, so longer passwords are refused.
const MAX_BYTES = 72;

// The same characters can be typed as different code points (for example "é"). NFC makes them equal.
const normalize = (password) => password.normalize('NFC');

// Returns why a password cannot be hashed faithfully, or null.
// bcrypt repeats its input around a NUL byte, and invalid Unicode all encodes to the same bytes,
// so in both cases different strings could match each other.
const unsafeReason = (password) => {
  if (typeof password !== 'string') return 'must be text';
  if (password.includes('\0') || !password.isWellFormed()) return 'contains unsupported characters';
  if (Buffer.byteLength(normalize(password), 'utf8') > MAX_BYTES) {
    return `must be at most ${MAX_BYTES} bytes`;
  }
  return null;
};

const hashPassword = async (password, rounds = env.bcryptRounds) => {
  if (unsafeReason(password) || [...normalize(password)].length < MIN_CHARACTERS) {
    throw new ValidationError(
      `Password must be at least ${MIN_CHARACTERS} characters and at most ${MAX_BYTES} bytes`
    );
  }
  return bcrypt.hash(normalize(password), rounds);
};

// False for a wrong password or a missing or malformed hash.
const verifyPassword = async (password, hash) => {
  if (unsafeReason(password) || typeof hash !== 'string') return false;
  return bcrypt.compare(normalize(password), hash);
};

module.exports = { hashPassword, verifyPassword, unsafeReason, MIN_CHARACTERS, MAX_BYTES };
