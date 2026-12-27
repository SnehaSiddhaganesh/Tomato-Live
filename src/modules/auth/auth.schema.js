const { z } = require('zod');
const { text } = require('../../utils/validation');
const { MIN_CHARACTERS, unsafeReason } = require('../../utils/password');
const { SELF_REGISTRATION_ROLES } = require('../users/users.roles');

const email = () => z.string().trim().toLowerCase().pipe(z.email().max(254));
const phone = () =>
  z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'must include the country code, e.g. +919800000001');

const newPassword = () =>
  z.string().superRefine((value, context) => {
    const reason =
      unsafeReason(value) ??
      ([...value.normalize('NFC')].length < MIN_CHARACTERS
        ? `must be at least ${MIN_CHARACTERS} characters`
        : null);
    if (reason) context.addIssue({ code: 'custom', message: reason });
  });

const accountFields = {
  name: text({ max: 100 }),
  email: email(),
  phone: phone(),
  password: newPassword(),
};

const register = z.object({
  ...accountFields,
  role: z.enum(SELF_REGISTRATION_ROLES, {
    error: `must be one of ${SELF_REGISTRATION_ROLES.join(', ')}`,
  }),
});

// No password rules here: any wrong password gets the same "invalid credentials" answer.
const login = z
  .object({
    email: email().optional(),
    phone: phone().optional(),
    password: z.string().min(1).max(200),
  })
  .refine((body) => Boolean(body.email) !== Boolean(body.phone), {
    message: 'provide either email or phone',
    path: ['email'],
  });

module.exports = { register, login, accountFields };
