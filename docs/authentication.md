# Authentication API

> **Status: proposed contract.** It has not been checked against the Tomato Live challenge brief.

Base path `/api/auth`. Requests and responses are JSON.

## Setup
1. Set `JWT_SECRET` (32+ random characters) and the database settings in `.env`.
2. `npm run db:init && npm run db:migrate`
3. Create the first admin (below).

## POST /api/auth/register
| Field | Rules |
|---|---|
| name | 1 to 100 characters |
| email | valid address, stored lower case |
| phone | with country code, e.g. `+919800000001` |
| password | 8 characters to 72 bytes; no NUL or invalid Unicode |
| role | `CUSTOMER`, `RESTAURANT` or `RIDER` |

All are required. Other fields are rejected.

```bash
curl -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Asha","email":"asha@example.com","phone":"+919800000001","password":"a long passphrase","role":"CUSTOMER"}'
```
Response `201` (login returns `200` with the same shape):
```json
{ "success": true, "data": {
  "user": { "id": 1, "name": "Asha", "email": "asha@example.com", "phone": "+919800000001",
            "role": "CUSTOMER", "status": "ACTIVE", "createdAt": "2026-12-25T10:00:00.000Z" },
  "accessToken": "<jwt>", "tokenType": "Bearer", "expiresIn": 3600 } }
```

## POST /api/auth/login
`password` plus exactly one of `email` or `phone`.
```json
{ "email": "asha@example.com", "password": "a long passphrase" }
```

## Errors
`{ "success": false, "error": { "code", "message", "details"? } }`

| Status | Code | When |
|---|---|---|
| 400 | VALIDATION_ERROR, INVALID_JSON | Bad input; `details` lists `location`, `field`, `message` |
| 401 | AUTHENTICATION_ERROR | `Invalid credentials` (unknown account and wrong password look the same) |
| 403 | AUTHORIZATION_ERROR | `Account is not active` (suspended or deactivated, correct password) |
| 409 | DUPLICATE_REQUEST | Email or phone already registered |
| 429 | RATE_LIMITED | Over 10 requests per 15 minutes per IP, both endpoints together (configurable) |
| 503 | SERVICE_UNAVAILABLE | Database, or the Redis rate limit counter, unavailable |

## Roles
| Role | Created by | Initial status |
|---|---|---|
| CUSTOMER | register | ACTIVE |
| RESTAURANT, RIDER | register | PENDING: can log in; no approval endpoint exists yet |
| ADMIN | setup command only | ACTIVE |

## Admin provisioning
Run on a trusted machine that has database access. There is no HTTP route for this.
The password needs 12 characters or more. Type it at a prompt so that it stays out of shell history:
```bash
export ADMIN_NAME="Admin" ADMIN_EMAIL="admin@example.com" ADMIN_PHONE="+919800000009"
read -rsp "Admin password: " ADMIN_PASSWORD; export ADMIN_PASSWORD; echo
npm run admin:create
unset ADMIN_NAME ADMIN_EMAIL ADMIN_PHONE ADMIN_PASSWORD
```
Do not put `ADMIN_*` values in a committed file.

## Access tokens
Send `Authorization: Bearer <accessToken>`. HS256 JWT with `sub` (user id), `role`, `iss`
(`tomato-live`), `aud` (`tomato-live-api`), `iat`, `exp`. Lifetime `JWT_EXPIRES_IN_SECONDS`
(default 3600, at most 86400).

| Rejection (401, `WWW-Authenticate: Bearer`) | Message |
|---|---|
| No header | Authentication required |
| Not `Bearer <token>` | Malformed Authorization header |
| Bad signature, expired, no expiry, wrong issuer or audience, bad claims | Invalid or expired token |

## Protecting routes
| Middleware | Effect |
|---|---|
| `authenticate` | 401 without a valid token; sets `req.user = { id, role }` |
| `requireRole(...roles)` | 403 for other roles |
| `requireOwnership({ load, policy })` | 403 unless owner or admin |
| `requireActiveAccount` | reads the account: 403 unless ACTIVE, 401 if deleted or role changed |

```js
router.post('/x', authenticate, requireActiveAccount, requireRole('RIDER'), handler);
```
`authenticate` alone trusts the token until it expires. Add `requireActiveAccount` wherever a
suspension or pending approval must be enforced.

## Passwords
Stored only as bcrypt hashes (cost `BCRYPT_ROUNDS`, default 12), after Unicode NFC normalization.
Never returned or logged. Serve the API over HTTPS only.

## Not implemented
Refresh tokens, logout or revocation, password reset or change, email or phone verification,
approval of PENDING accounts, and per-account lockout.
