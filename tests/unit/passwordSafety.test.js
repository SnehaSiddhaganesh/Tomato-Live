const { hashPassword, verifyPassword } = require('../../src/utils/password');
const { register } = require('../../src/modules/auth/auth.schema');

it.each([
  ['a NUL byte', 'abcdefgh\u0000abcdefgh'],
  ['invalid Unicode', '\ud800abcdefgh'],
])('refuses a password with %s', async (_label, password) => {
  await expect(hashPassword(password, 10)).rejects.toThrow('Password must be');
  expect(register.shape.password.safeParse(password).success).toBe(false);
});

it('does not let such input match an ordinary password', async () => {
  const hash = await hashPassword('abcdefgh', 10);
  expect(await verifyPassword('abcdefgh\u0000abcdefgh', hash)).toBe(false);
});

it('matches the same password typed in composed or decomposed form', async () => {
  const hash = await hashPassword('caf\u00e9 password', 10);
  expect(await verifyPassword('cafe\u0301 password', hash)).toBe(true);
  expect(await verifyPassword('cafe password', hash)).toBe(false);
});
