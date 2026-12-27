const bcrypt = require('bcrypt');
const { hashPassword, verifyPassword } = require('../../src/utils/password');
const { ValidationError } = require('../../src/utils/errors');

const PASSWORD = 'correct horse battery';

describe('password hashing', () => {
  it('produces salted bcrypt hashes at the configured cost', async () => {
    const [a, b] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);

    expect(a).toHaveLength(60);
    expect(a).not.toBe(b);
    expect(bcrypt.getRounds(a)).toBe(12);
  });

  it('verifies only the right password', async () => {
    const hash = await hashPassword(PASSWORD, 10);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('wrong password', hash)).toBe(false);
  });

  it.each([
    ['too short', 'short'],
    ['over 72 bytes', 'a'.repeat(73)],
    ['over 72 bytes of multi-byte text', 'é'.repeat(37)],
    ['not a string', 12345678],
    ['missing', undefined],
  ])('refuses a password that is %s', async (_label, password) => {
    await expect(hashPassword(password, 10)).rejects.toBeInstanceOf(ValidationError);
  });

  it('does not accept a longer password that shares the first 72 bytes', async () => {
    const hash = await hashPassword('a'.repeat(72), 10);
    expect(await verifyPassword(`${'a'.repeat(72)}extra`, hash)).toBe(false);
  });

  it.each([undefined, null, '', 'not-a-hash'])('returns false for hash %p', async (hash) => {
    expect(await verifyPassword(PASSWORD, hash)).toBe(false);
  });
});
