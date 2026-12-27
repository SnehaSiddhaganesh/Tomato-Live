# Tomato Live Backend

Node.js (CommonJS) backend: Express, MySQL, Redis, BullMQ, Socket.IO, Jest, Supertest.

## Requirements
- Node.js 20 or later
- MySQL 8 (see MySQL setup; the server still starts without it)
- Redis 6.2 or later (tested on 7.0.15; the server still starts without it)

## Setup
```bash
npm ci
cp .env.example .env
npm start        # or: npm run dev
npm test
```

## Local services with Docker
Runs MySQL 8.4 and Redis 7.4; the backend runs on your machine. Needs Docker with Compose v2.
The MySQL and Redis setup sections below are only needed if you install the servers yourself.

1. `cp .env.example .env`, then set `DATABASE_USER`, `DATABASE_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `REDIS_PASSWORD` (also inside `REDIS_URL`),
   `JWT_SECRET` and `WEBHOOK_SECRET`.
   Use letters and digits: Compose and the app can read `$`, `#` and quotes differently.
2. Start the services and connect:
```bash
docker compose config --quiet   # validate
docker compose up -d --wait     # start and wait until both are healthy
npm run db:check
npm run redis:check
npm run db:migrate
npm start
```
3. Inspect and stop:
```bash
docker compose ps               # status and health
docker compose logs -f mysql    # or redis
docker compose stop             # stop, keep containers and data
docker compose start            # start again
docker compose down             # remove containers and network, keep data
docker compose down -v          # also DELETE all MySQL and Redis data
```
- Both ports are published on `127.0.0.1` only. Keep the hosts in `DATABASE_HOST` and `REDIS_URL` as `127.0.0.1`.
- If port 3306 or 6379 is taken, change `DATABASE_PORT`, or `REDIS_PORT` and the port in `REDIS_URL`.
- MySQL users and passwords are created only when the data volume is first initialized. Changing
  them in `.env` later has no effect on MySQL until you change them in MySQL or run `down -v`.
- A future backend container on the `backend` network would use `mysql:3306` and `redis:6379`.

## MySQL setup
1. As a MySQL admin, create the application user (choose your own password):
```sql
CREATE USER 'tomato'@'localhost' IDENTIFIED BY 'change-me';
CREATE USER 'tomato'@'127.0.0.1' IDENTIFIED BY 'change-me';
GRANT ALL PRIVILEGES ON tomato_live.* TO 'tomato'@'localhost';
GRANT ALL PRIVILEGES ON tomato_live.* TO 'tomato'@'127.0.0.1';
```
2. In `.env`, set `DATABASE_USER` and `DATABASE_PASSWORD`, then choose one:
   - Local development: `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL=true`
   - No TLS, safer: `MYSQL_SERVER_PUBLIC_KEY=/path/to/public_key.pem` (from the MySQL data directory)
   - Production: `MYSQL_SSL=true`, plus `MYSQL_SSL_CA` for a private CA. The certificate must match `DATABASE_HOST`.

   Without one of these, a MySQL 8 `caching_sha2_password` login can fail with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`.
3. Create the database and check the connection:
```bash
npm run db:init    # creates the database if missing; no tables
npm run db:check   # exit code 0 if reachable
```
The broad grant is for development. In production, give the application user only the privileges it needs.

### Using the database
```js
const database = require('./src/database/pool');
const rows = await database.query('SELECT ? AS value', [value]); // always bind values with ?
const health = await database.checkHealth(); // { ok, latencyMs } or { ok, code, message }
```
For transactions, take one connection with `database.getPool().getConnection()` and release it in `finally`.

If MySQL is down, the server starts and logs a warning, queries reject, and the pool reconnects once MySQL is back.
`GET /api/health` stays a liveness check and does not query MySQL.

## Redis setup
Start Redis, set `REDIS_URL` in `.env`, then run `npm run redis:check`.
Use `maxmemory-policy noeviction`, which BullMQ needs so that queue data is not evicted. Give cache keys a TTL.

```js
const redis = require('./src/database/redis');
const client = redis.getClient();                 // GEO, cache, locks
await client.set(redis.key('cache', 'x'), 'v', 'EX', 60);

const connection = redis.createBullConnection('producer'); // or 'worker'
new Queue('name', { connection, prefix: redis.queuePrefix });
```
- The shared client fails fast while disconnected and never replays commands, so handle errors.
- A command that times out may still have run on the server. Always give locks a TTL.
- Do not run blocking commands on the shared client.
- Close BullMQ workers and queues before `redis.close()`.
- Decide on a timeout for `queue.add` when queues are built: it can wait while Redis is down.

## Endpoints
| Method | Path | Description |
|---|---|---|
| GET | /api/health | Liveness check (does not check MySQL or Redis) |

Response `200`:
```json
{ "status": "ok", "service": "tomato-live-backend", "uptime": 1.52, "timestamp": "2026-12-22T10:43:18.999Z" }
```
This response shape is provisional until checked against the Tomato Live challenge brief.

## Configuration
All variables are validated with Zod at startup (`src/config/schema.js`). Problems are listed by
name, never by value, and the process exits. Blank counts as not set. The `db:*`, `redis:check`
and `npm start` commands all need a complete configuration.

| Variable | Required / default | Rule |
|---|---|---|
| NODE_ENV | development | development, test or production |
| PORT | 3000 | 1 to 65535 |
| DATABASE_HOST, DATABASE_USER, DATABASE_PASSWORD | required | |
| DATABASE_PORT | 3306 | 1 to 65535 |
| DATABASE_NAME | required | letters, digits, underscores |
| REDIS_URL | required | redis:// or rediss://, optional /db number |
| JWT_SECRET | required | 32+ characters |
| WEBHOOK_SECRET | required | 16+ characters, different from JWT_SECRET |
| CORS_ORIGIN | empty (blocks) | `*` or comma-separated http(s) origins |
| EVAL_ENABLED | false | true or false |
| OPENAI_API_KEY | required only for `SUPPORT_AI_PROVIDER=openai` | |
| BODY_LIMIT, SHUTDOWN_TIMEOUT_MS | 100kb, 10000 | |
| MYSQL_CONNECTION_LIMIT, MYSQL_QUEUE_LIMIT, MYSQL_CONNECT_TIMEOUT_MS | 10, 100, 5000 | |
| MYSQL_SSL, MYSQL_SSL_CA, MYSQL_SERVER_PUBLIC_KEY, MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL | off | |
| REDIS_TLS_CA, REDIS_CONNECT_TIMEOUT_MS, REDIS_HEALTH_TIMEOUT_MS, REDIS_COMMAND_TIMEOUT_MS, REDIS_KEY_PREFIX | empty, 10000, 30000, 5000, tomato | |

**Upgrading an older `.env`:** `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE` are now `DATABASE_HOST/PORT/USER/PASSWORD/NAME`,
`REDIS_HOST`, `REDIS_USERNAME`, `REDIS_DB` and `REDIS_TLS` are replaced by `REDIS_URL`, and `CORS_ORIGINS` is now `CORS_ORIGIN`.

## Errors
Every error response has the same shape; `details` appears only when there is something to add:
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Validation failed",
  "details": [{ "field": "quantity", "message": "must be positive" }] } }
```
| Status | Code | When |
|---|---|---|
| 400 | VALIDATION_ERROR | `ValidationError` or a thrown Zod error |
| 400 | INVALID_JSON | Malformed JSON body |
| 401 | AUTHENTICATION_ERROR | `AuthenticationError` |
| 403 | AUTHORIZATION_ERROR | `AuthorizationError` |
| 404 | NOT_FOUND | Unknown route or `NotFoundError` |
| 429 | RATE_LIMITED | Rate limit exceeded |
| 409 | DUPLICATE_REQUEST | `DuplicateRequestError` or a MySQL duplicate key |
| 413, 415 | PAYLOAD_TOO_LARGE, UNSUPPORTED_MEDIA_TYPE | Body too large, unsupported charset or encoding |
| other 4xx | BAD_REQUEST | Other library errors |
| 500 | DATABASE_ERROR, INTERNAL_ERROR | Query failure, anything unexpected |
| 503 | SERVICE_UNAVAILABLE | MySQL unreachable, pool full or closed, deadlock or lock timeout |

```js
const { NotFoundError } = require('./src/utils/errors');
throw new NotFoundError('Order not found');   // Express 5 also catches this from async handlers
```
- Messages and `details` of these classes are sent to clients, so keep internal information out.
- Stack traces are never returned, in any environment. Server errors are logged with type, code and
  stack locations, without the message.
- Redis errors are not mapped yet and return INTERNAL_ERROR.
- Success responses are unchanged. This format is provisional until checked against the challenge brief.

## Security
- **Headers:** Helmet with `default-src 'none'`, no framing, `Cache-Control: no-store`, HSTS, restrictive Permissions-Policy.
- **CORS:** only origins in `CORS_ORIGIN`.
- **Rate limits** (per client IP, counted in Redis):

| Scope | Default | If Redis is down |
|---|---|---|
| `/api/*` except `/api/health` | 300 per minute | requests are allowed |
| `/api/auth/*` (also counts in the above) | 10 per 15 minutes | 503 |

  Over the limit returns 429 `RATE_LIMITED` with `Retry-After`. Set `TRUST_PROXY` to the number of
  reverse proxies in front of the app, or all users behind a proxy share one limit. Too high a value
  lets clients spoof their address. `RATE_LIMIT_STORE=memory` counts per process (tests only).
- **Size and time limits:** bodies `BODY_LIMIT` (100kb), 100 form fields, Node's default 16 KB of headers,
  `REQUEST_TIMEOUT_MS` (30s) to receive a request.
- **Logging:** request logs hold no headers or bodies, and sensitive query values are redacted. Secrets
  in a URL path are not detected. Use `src/utils/logger.js` and pass data as objects.
- **Mass assignment:** every route that accepts input must use `validate` (below).

## Request validation
```js
const { z } = require('zod');
const validate = require('./src/middleware/validate');
const v = require('./src/utils/validation');

router.patch(
  '/things/:id',
  validate({
    params: z.object({ id: v.idParam() }),
    query: z.object({ ...v.pagination }),
    headers: z.object({ 'x-request-id': z.uuid() }),
    body: z.object({ name: v.text({ max: 100 }) }),
  }),
  (req, res) => { const { params, query, headers, body } = req.validated; /* ... */ }
);
```
- Read only `req.validated`; `req.body`, `req.query` and `req.params` stay unvalidated.
- Unknown body, query and parameter fields are rejected. Unlisted headers are ignored.
- Every parameter in the route path must be in the `params` schema. Header keys must be lower case.
- Helpers: `text`, `integerString`, `booleanString`, `idParam`, `bodyId`, `latitude`, `longitude`, `pagination`.
- Custom `.refine` messages are sent to clients: never include the value.

Failures return 400 with every problem (up to 20):
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Validation failed",
  "details": [{ "location": "query", "field": "limit", "message": "must be a whole number" }] } }
```
Zod errors thrown outside this middleware have `field` and `message` only.

## Authentication
`POST /api/auth/register` and `POST /api/auth/login`, token checks, roles and admin setup are
documented in [docs/authentication.md](docs/authentication.md).

## Authorization
```js
const authenticate = require('./src/middleware/authenticate');
const { requireRole, requireOwnership } = require('./src/middleware/authorize');
const { ORDER_POLICY } = require('./src/utils/policies');

router.get('/admin/x', authenticate, requireRole('ADMIN'), handler);
router.get('/orders/:id', authenticate, validate({ params }),
  requireOwnership({ load: loadOrder, policy: ORDER_POLICY, name: 'Order' }), handler); // req.resource
```
`load(req)` returns `null` or an object with `customerUserId`, `restaurantUserId`, `riderUserId`. These are
**user ids**: if restaurants or riders get their own tables, join to the owning user.

| Role | Orders | Offers |
|---|---|---|
| CUSTOMER | own | none |
| RESTAURANT | own | none |
| RIDER | assigned to them | made to them |
| ADMIN | all | all |

- No token 401, wrong role or not the owner 403, missing resource 404.
- `requireRole` does not imply ADMIN; list it where admins may act.
- For list endpoints filter in SQL using `ownershipFilter(user, policy)`: `null` = all (admin),
  `false` = refuse, otherwise `{ field, userId }`.
- Services outside HTTP (for example Socket.IO) can call `canAccess(user, resource, policy)`.
- These checks cover who may reach a resource, not which actions or status changes are allowed, and
  not account status: add `requireActiveAccount` where that matters.

## Database migrations
Schema changes are made only through migrations in `src/database/migrations` (Knex). Do not edit the
database by hand, and do not edit a migration after it has been applied anywhere.

```bash
npm run db:init              # create the database (first time)
npm run db:migrate           # apply pending migrations
npm run db:migrate:status
npm run db:rollback          # revert the last batch; DELETES that data (needs -- --force in production)
npm run db:migrate:unlock    # only if a migration process was killed and left a lock
```
The server does not migrate on startup. MySQL cannot roll back a half-applied schema change inside a
transaction, so keep one change per migration and back up production first.

### users
| Column | Type | Rules |
|---|---|---|
| id | BIGINT UNSIGNED | primary key, auto increment |
| name | VARCHAR(100) | required, not blank |
| email | VARCHAR(254) | required, unique, case-insensitive, accent-sensitive |
| phone | VARCHAR(16) | required, unique, E.164 (`+919800000001`) |
| password_hash | CHAR(60) | required, must be a bcrypt hash |
| role | VARCHAR(20) | required: CUSTOMER, RESTAURANT, RIDER, ADMIN |
| status | VARCHAR(20) | PENDING, ACTIVE (default), SUSPENDED, DEACTIVATED |
| created_at, updated_at | DATETIME(3) | UTC, set by MySQL |

Also indexed on `(role, status)`. A deactivated account keeps its email and phone reserved.
Trim and lower-case input, and format phones as E.164, before inserting. Never return `password_hash`.

```js
const { hashPassword, verifyPassword } = require('./src/utils/password');
const hash = await hashPassword(password);            // 8 characters to 72 bytes, cost BCRYPT_ROUNDS (12)
const ok = await verifyPassword(password, hash);
```

### Order tables
Restaurants, menu items, orders, items, status history and idempotency records, plus
`database.transaction()`, are described in [docs/order-schema.md](docs/order-schema.md).

## Profiles and menus
Restaurant, menu and customer profile endpoints, and account approval, are in
[docs/profiles-api.md](docs/profiles-api.md).

## Orders
Customers create an order with `POST /api/orders`. The request requires
`Authorization: Bearer <token>` and `Idempotency-Key: <key>`. The body contains
`restaurantId`, `items` (`menuItemId` and `quantity`), and optional delivery address fields.
The server loads current menu prices, calculates the total, and creates the order atomically.
The initial status is `PLACED`, payment is `PENDING`, and no rider is assigned.

Use `GET /api/orders/:id` to read an authorized order. Use
`POST /api/orders/:id/status` with `{ "status": "ACCEPTED", "reason": "optional" }`
to change it. The main sequence is
`PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED`. Acceptance requires `PAID`
payment; only the owner restaurant, assigned rider, customer (for permitted cancellation),
or administrator may perform authorized transitions.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | /api/orders | CUSTOMER | Create an order; requires `Idempotency-Key` |
| GET | /api/orders/:id | Customer owner, restaurant owner, assigned rider, ADMIN | Read order, items and status history |
| POST | /api/orders/:id/status | Permitted actor for the transition | Atomically update status and history |
| POST | /api/payments/webhook | Webhook signature | Process a mock payment succeeded/failed event |
| GET | /api/payments/order/:orderId | Customer owner, restaurant owner, assigned rider, ADMIN | Retrieve payment and order payment status |

## Riders
Riders create and manage their own profile with:

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | /api/riders/me | RIDER | Create rider profile |
| GET | /api/riders/me | RIDER | Retrieve rider profile |
| PATCH | /api/riders/me | RIDER | Update vehicle type or capacity |
| PATCH | /api/riders/me/availability | RIDER | Set `AVAILABLE` or `UNAVAILABLE` |

Create or update bodies use `vehicleType` and `capacity`. `capacity` is 1 through 100.
A rider cannot be set `AVAILABLE` at full current workload, and capacity cannot be reduced
below current workload. The response contains `riderId`, `vehicleType`, `capacity`,
`currentWorkload`, `availabilityStatus`, and `lastLocationTimestamp`.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | /api/riders/:id/location | owning RIDER | Update the current GEO location |
| GET | /api/riders/nearby?latitude=...&longitude=...&radiusKm=5&limit=20 | public | Find live available riders nearest to a coordinate |

Location pings use `{ "latitude": 19.0948, "longitude": 74.7496 }`.
`lat` and `lng` are accepted aliases. Coordinates are validated on every request.
Redis stores only the latest GEO position and a short-lived seen marker; permanent order
tables contain no location history. `RIDER_LOCATION_TTL_SECONDS` defaults to 60 and
`RIDER_NEARBY_RADIUS_KM` defaults to 5.

Riders are online only while their Redis seen marker exists. A fresh ping replaces
the marker and refreshes it for 60 seconds. After 60 seconds, dispatch eligibility
returns false and the stale GEO member is removed. A rider may become available again
after sending a fresh ping; stale riders are never returned by nearby queries or dispatch.

## Asynchronous dispatch
Changing an order to `READY` enqueues `order-dispatch` through BullMQ. The HTTP status
transition does not search riders synchronously or assign riders. Jobs use
`dispatch-order-<orderId>` as a stable ID to prevent duplicates.

Dispatch jobs retry up to five times with exponential backoff beginning at one second.
Failed jobs remain in BullMQ for inspection and a worker log records the failure.
The dedicated worker loads the real order and online/available rider candidates and creates
the nearest ranked delivery offer. Offer acceptance is performed atomically by the rider APIs.

Run the worker with `npm run dispatch:worker`. It closes the Worker, MySQL pool and Redis
connections during SIGINT or SIGTERM shutdown.

## Rider offers
Riders retrieve active offers and accept or reject them with:

| Method | Path | Response |
|---|---|---|
| GET | /api/riders/:id/offers | `{ "offers": [{ "offer_id": "...", "order_id": "..." }] }` |
| POST | /api/riders/:id/offers/:offerId/accept | Success data with accepted offer, order and rider |
| POST | /api/riders/:id/offers/:offerId/reject | Success data after rejection and next-rider fallback |

Offers expire after 30 seconds. Acceptance locks the offer, order and rider atomically;
a second concurrent acceptance cannot assign the same order twice.

## Socket.IO realtime
The HTTP server also accepts authenticated Socket.IO connections. Send a bearer access token
through `auth.token` or the `Authorization: Bearer <token>` handshake header:

```js
const socket = io('http://localhost:3000', {
  auth: { token: accessToken },
});
```

Subscribe to an order-specific room with:

```js
socket.emit('order.subscribe', { orderId: 123 }, (reply) => {});
socket.emit('order.unsubscribe', { orderId: 123 }, (reply) => {});
```

The server re-checks database ownership on every subscription. Customers may join only their
own orders, restaurant users only orders for their restaurant, assigned riders only their
assigned orders, and admins may join all order rooms.

Events:
- `order.status`: `{ "orderId": 123, "status": "READY" }`
- `rider.location`: `{ "orderId": 123, "riderId": 20, "latitude": 19.0948,
  "longitude": 74.7496, "lastSeenAt": "2026-12-26T00:00:00.000Z" }`
- `order.eta`: `{ "orderId": 123, "estimate": true, "label": "estimated",
  "status": "PICKED_UP", "etaSeconds": 600, "distanceKm": 5.0,
  "pickupDistanceKm": null, "deliveryDistanceKm": 5.0,
  "preparationSeconds": 0 }`

## Delivery ETA
The ETA service uses stored restaurant and delivery coordinates plus the rider's latest Redis
GEO position. Distances use Haversine and travel time uses `ETA_AVERAGE_SPEED_KPH`
(default 30 km/h). Before pickup it also adds `ETA_PREPARATION_SECONDS`
(default 900 seconds). After pickup, only rider-to-customer distance remains.

ETA updates are emitted as `order.eta`. Every response is explicitly marked
`estimate: true` and `label: "estimated"`. If a required coordinate or fresh rider position is
missing, affected distance and `etaSeconds` values are `null` instead of invented.

## Evaluation actor generation
`POST /api/eval/actors` exists only for evaluation mode. Set `EVAL_ENABLED=true` to enable it;
the endpoint returns `404 NOT_FOUND` with evaluation disabled. It is not authenticated and
must not be enabled in production systems outside explicit evaluation runs.

The request is:
```json
{"riders":10,"restaurants":2,"customers":5,"near":{"lat":19.9975,"lng":73.7898},"rider_capacity":2}
```

It creates real ACTIVE customer, restaurant and rider accounts, real rider profiles and
restaurants, and initial Redis GEO/seen state near `near`. Rider capacity is stored in
`rider_profiles.capacity`. The response contains numeric database IDs and valid Tomato Live
JWT bearer tokens in the exact `riders`, `restaurants`, and `customers` arrays.

## Customer support
`POST /api/support/ask` requires a CUSTOMER JWT. The body is
`{ "question": "Where is my order?", "orderId": 123 }`; `orderId` is optional and the
service uses the customer's latest order when omitted.

The service resolves the order through real database tools before provider text generation.
It reads order status, payment status, rider assignment, latest Redis rider location and ETA.
The customer may receive only their own order. The provider never receives customer credentials,
API keys or other orders.

Set `SUPPORT_AI_PROVIDER=mock` for data-grounded local answers, or `openai` for an
OpenAI-compatible chat provider. Configure `SUPPORT_AI_MODEL`, `SUPPORT_AI_BASE_URL` and
`OPENAI_API_KEY`. Keep the API key only in the server environment. If the provider is unavailable,
the endpoint returns the same grounded fallback facts rather than inventing status or location.

Rider broadcasts are sent only to authorized order rooms and contain no profile, capacity,
workload or account fields. Disconnection removes the socket from all joined rooms.

The webhook provider event ID is persisted in `webhook_events` and is unique. Reusing an event ID
returns `409 DUPLICATE_REQUEST`. Signed event timestamps expire after 300 seconds. Processing is
transactional and verifies that the webhook amount equals both the order total and stored payment
amount. A successful, verified event changes `PLACED` to `ACCEPTED` only after payment is marked
`PAID`; failed or forged events never accept the order.

## Operational delay classification
`GET /api/operations/orders/:orderId/delay-classification` is available only to active ADMIN
accounts. It reads the real order row, order status history, rider assignment and rider location
timestamp/position (Redis with the rider profile's database timestamp as fallback). It does not use
an external AI provider or generate a guessed operational cause.

The response category is one of `RESTAURANT_PREPARATION_DELAY`, `RIDER_ASSIGNMENT_DELAY`,
`RIDER_TRAVEL_DELAY`, `PAYMENT_DELAY`, `CUSTOMER_SIDE_DELAY`, or `UNKNOWN`. The response includes
only supporting database evidence found for the order, plus an explanation and
`confidence` (`high`, `medium`, or `unknown`). Missing evidence is reported as `UNKNOWN`;
delivered, cancelled and rejected orders are also reported as `UNKNOWN` because they have no
active delivery delay.

## Payments
Payment records are stored through the `payments` migration. Each payment is associated with
one order and has a unique provider reference. Supported states are `PENDING`, `SUCCEEDED`,
and `FAILED`. Amounts use `DECIMAL(12,2)` and all application calculations use integer paise.

The local `MockPaymentProvider` generates provider references and test events. Applying a
`SUCCEEDED` event sets the order's `payment_status` to `PAID`; applying `FAILED` sets it to
`FAILED`. Payment events never change the order lifecycle status, so an order is not
automatically accepted.

## Load simulation
The simulator uses the real eval, order, payment, rider GPS, offer and status APIs. It requires
`EVAL_ENABLED=true`, a running MySQL/Redis-backed API server, valid `JWT_SECRET` and
`WEBHOOK_SECRET`, and the dispatch worker if offer assignment and dispatch should complete:

```powershell
$env:EVAL_ENABLED = "true"
$env:WEBHOOK_SECRET = "your-webhook-secret"
npm start
npm run dispatch:worker
npm run simulate
```

Defaults create 100 riders, 200-300 orders, capacity 2, 10 concurrent API workers and run for
180 seconds. Rider GPS updates are sent every 5 seconds. CLI examples:

```powershell
npm run simulate -- --orders 250 --riders 100 --restaurants 2 --customers 5 --concurrency 20 --duration 120000
npm run simulate -- --orders 20 --riders 10 --restaurants 1 --customers 2 --duration 30000 --gps-interval 5000
```

Environment alternatives include `SIMULATION_BASE_URL`, `SIMULATION_RIDERS`,
`SIMULATION_RESTAURANTS`, `SIMULATION_CUSTOMERS`, `SIMULATION_ORDERS`,
`SIMULATION_CONCURRENCY`, `SIMULATION_DURATION_MS`, `SIMULATION_GPS_INTERVAL_MS`,
`SIMULATION_LAT`, `SIMULATION_LNG`, and `SIMULATION_RIDER_CAPACITY`.

The JSON result reports dispatch latency and p95, successful/failed assignments, double
assignments, capacity violations, expired offers, API errors, created orders and completed
PICKED_UP-to-DELIVERED orders. The script does not infer success: assignments and progress are
accepted only from successful API responses and real backend state.

## API documentation
Interactive Swagger UI is available at `GET /docs`. The machine-readable OpenAPI 3.0.3 document
is available at `GET /docs/openapi.json`.

The specification documents authentication, order creation/tracking/status changes, rider
GPS locations, offers and acceptance, payments and signed webhooks, support AI, and evaluation
actors. Protected operations use the `bearerAuth` HTTP JWT scheme. Order creation documents the
required `Idempotency-Key` header. Webhooks document the required `x-signature` header and
HMAC-SHA256 signing format.

Socket.IO is also documented in the OpenAPI document's `x-socketio` extension. Clients connect
with a JWT in `handshake.auth.token` or the Authorization header, subscribe with
`order.subscribe`, and receive `order.status`, `rider.location`, and `order.eta` events.

## Deployment
Use `npm ci`, configure secrets through environment variables, and run `npm start`.
The process applies pending MySQL migrations before listening, starts the BullMQ dispatch
worker, and closes HTTP, Socket.IO, worker, Redis and MySQL resources on shutdown. A separate
worker process is optional, not required.

### Container
```powershell
docker compose up --build -d
docker compose ps
```
The backend is bound locally on `${PORT:-3000}`. Docker Compose is a local/VM deployment
template; it is not a managed-cloud deployment. Production platforms must provide their own
MySQL and Redis endpoints and secrets.

### Managed database
Set `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`,
`DATABASE_PASSWORD`, and managed-connection settings:
- Use `MYSQL_SSL=true` and `MYSQL_SSL_CA` for a CA file when the provider requires TLS.
- Set `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL=false` for normal TLS-managed connections.
- Pre-create the database and grant the application migration and runtime privileges.
- `npm start` applies migrations automatically.

### Managed Redis
Set `REDIS_URL` using `rediss://` for TLS. The parser preserves username, password,
port and database values and ioredis enables TLS plus SNI for remote hostnames.
BullMQ requires Redis persistence and
`noeviction`; do not use a read-only replica or volatile eviction policy for the queue.
Set `REDIS_KEY_PREFIX` to a unique deployment prefix.

### Required secrets
Set `JWT_SECRET` to at least 32 characters and `WEBHOOK_SECRET` to at least 16 characters.
Generate independent values:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Never commit `.env` or secret values. Set `JWT_SECRET` and `WEBHOOK_SECRET` in the platform
secret manager. Set `EVAL_ENABLED=false` outside intentional evaluation runs.

### Platform health checks
- Liveness: `GET /api/health`
- Readiness: `GET /api/health/ready`
- API docs: `GET /docs`
- OpenAPI JSON: `GET /docs/openapi.json`

### Environment reference
See `.env.example` for every supported variable. Sensitive values should come from the
deployment secret manager. `NODE_ENV=production` enables production startup behavior and
the migration command refuses destructive production rollback unless `--force` is supplied.

### Production logging
Application logs are emitted through the redacting logger. HTTP request logging is enabled
outside test mode. Collect stdout/stderr with the platform log service and alert on 5xx,
failed migrations, worker failures and Redis/MySQL health degradation.

### Git and live deployment
This repository's configured GitHub remote is
`https://github.com/SnehaSiddhaganesh/Tomato-Live.git`.
No live backend URL is claimed until it is deployed and verified. Challenge submission
must insert a verified live URL only after an external health request succeeds.

## Submission status
The repository URL is configured for GitHub at
`https://github.com/SnehaSiddhaganesh/Tomato-Live.git`.
Live backend and Swagger URLs are not claimed without a verified deployment. Before
final submission, replace the pending placeholders only after `/api/health/ready`,
authentication, webhook, dispatch, realtime and Swagger requests pass externally.

## Known limitations
- External MySQL and Redis credentials, live hosting and DNS cannot be provisioned or
  invented from this repository session.
- Docker Desktop Linux engine and configured MySQL test credentials were unavailable during
  this audit; database-backed integration and live load targets remain pending.
- Evaluation actor mode exposes account creation and is unauthenticated by design; keep
  `EVAL_ENABLED=false` outside intentional evaluation environments.
- AI support requires an OpenAI-compatible provider key only when
  `SUPPORT_AI_PROVIDER=openai`; mock provider mode remains local and data-grounded.
- Redis Cluster and Sentinel are not supported by the current ioredis/BullMQ configuration.
- Socket.IO event tracking is documented as an extension; no separate WebSocket spec format
  replaces the REST contract.

## Testing
| Command | Runs | Needs |
|---|---|---|
| `npm test` (`test:unit`) | unit tests | nothing running |
| `npm run test:integration` | integration tests | MySQL and Redis; `redis-server` on PATH |
| `npm run test:integration:redis` | Redis integration tests | the same (shared setup) |
| `npm run test:all`, `test:coverage` | both | the same |
| `npm run test:watch` | unit tests on change | a Git repository |

**One-time setup for integration tests:** the database user needs rights on the test database.
```sql
GRANT ALL PRIVILEGES ON tomato_live_test.* TO 'tomato'@'localhost';
GRANT ALL PRIVILEGES ON tomato_live_test.* TO 'tomato'@'127.0.0.1';
```
A new Docker volume gets this from `docker/mysql-init`. For an existing volume, run as MySQL root
(`docker compose exec mysql mysql -uroot -p`):
`GRANT ALL PRIVILEGES ON tomato_live_test.* TO '<DATABASE_USER>'@'%';`

**Isolation**
- Unit tests ignore `.env` files and point MySQL and Redis at closed ports.
- Integration settings come from the shell, `.env.test`, `.env`, then test defaults (see `.env.test.example`).
- The database `<DATABASE_NAME>_test` is created before the run and **dropped** after it
  (`KEEP_TEST_DB=true` keeps it). Names not ending in `_test` are refused.
- Redis uses database 15 and a unique key prefix per run. Only that prefix is deleted.
- Integration tests run one at a time because they share the test database. Once tables exist, call
  `resetTestDatabase` from `tests/helpers/db.js` in `beforeEach`. Global setup applies all migrations.

Helpers are in `tests/helpers`, fixtures in `tests/fixtures`.

## Structure
```
app.js            Express app (no listening, used by tests)
src/config/express.js  Middleware and route mounting
server.js         HTTP server and graceful shutdown
src/config        Environment, CORS and Express configuration
src/database      Migrations, MySQL pool and initialization, Redis connection manager, check utilities
src/middleware    404 and error handlers
src/modules       auth, users, customers, restaurants, riders, orders,
                  payments, dispatch, tracking, support, evaluation (empty)
src/routes        API routers, mounted under /api
src/services      (empty)
src/utils         Error classes, error mapping, graceful shutdown
src/workers       (empty)
tests             Jest and Supertest tests
```
