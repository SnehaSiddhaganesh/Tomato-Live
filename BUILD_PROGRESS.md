# Build Progress

## Completed prompts
- 1: Repository initialization (numbered 1 by assumption)
- 2: Express app and HTTP server configuration
- 3: MySQL infrastructure
- 4: Redis infrastructure
- 5: docker-compose.yml (validated; containers not yet run, see Pending)
- 6: Centralized environment validation with Zod
- 7: Consistent API error format, error classes and central handling
- 8: Express security hardening
- 9: Reusable Zod request validation
- 10: Jest and Supertest configuration
- 11: Users schema, migrations and bcrypt utilities
- 12: Registration and login APIs
- 13: JWT authentication middleware
- 14: Role and ownership authorization middleware
- 15: Authentication integration tests, fixes and API documentation
- 16: Order management migrations and transaction helper
- 17: Restaurant, menu and customer profile APIs
- 18: POST /api/orders
- 19: Tomato Live order state machine
- 20: Complete order integration tests
- 21: Payment database schema and mock provider
- 22: Signed payment webhook
- 23: Secure persistent webhook event processing
- 24: Mock payment/order integration
- 25: Comprehensive payment integration tests
- 26: Rider management APIs
- 27: Rider GPS location and nearby rider queries
- 28: Rider online/offline detection
- 29: Asynchronous BullMQ rider dispatch
- 30: Nearest-rider offers and concurrent acceptance
- 31: Hardened dispatch offer state transitions
- 32: Socket.IO realtime gateway
- 33: Practical delivery ETA
- 34: Grounded support assistant
- 35: AI-assisted operational delay classification
- 36: Evaluation actor generation endpoint
- 37: Real API load simulator
- 38: OpenAPI 3 and Swagger UI documentation
- 39: Complete engineering audit

## Status
Express app, MySQL, Redis, local Compose services, validated configuration, error handling, security hardening and request validation are in place.
The users table exists. Registration and login work. Authentication and authorization middleware exist. Restaurant, menu and customer profile APIs work. POST /api/orders creates atomic pending-payment orders with idempotency protection. Order reads and status transitions use role checks, payment gates and status history. No offer tables, payment endpoints, evaluation, dispatch or queues are implemented. Socket.IO not attached.
This status summary is historical. Later prompts added real payments and webhooks, rider profiles and GPS, dispatch offers, Socket.IO realtime delivery updates, ETA, support, and operational delay classification.
WEBHOOK_SECRET and support/AI configuration are used by their implemented modules.

## Files (prompt 17)
- Created: src/database/migrations/20261225000007_create_customer_profiles.js,
  src/modules/restaurants/{restaurants.routes,restaurants.schema,restaurants.repository,
  restaurants.presenter,menu.repository}.js, src/modules/customers/{customers.routes,customers.schema,
  customers.repository}.js, src/modules/users/setStatus.js, src/utils/sql.js, docs/profiles-api.md,
  tests/integration/profiles.test.js
- Modified: src/routes/index.js, src/middleware/requireActiveAccount.js (status list factory),
  src/utils/{errors,policies}.js (ConflictError, profile policies), src/modules/users/users.repository.js,
  package.json, tests/integration/migrations.test.js, README.md, BUILD_PROGRESS.md
- Removed: .gitkeep in restaurants and customers

## Breaking change to .env
MYSQL_HOST/PORT/USER/PASSWORD/DATABASE -> DATABASE_HOST/PORT/USER/PASSWORD/NAME;
REDIS_HOST/USERNAME/DB/TLS -> REDIS_URL; CORS_ORIGINS -> CORS_ORIGIN

## Tests (2026-12-25)
- npm test: 16 suites, 265 tests passed
- npm run test:integration (MySQL 8.0.46, Redis 7.0.15): 12 suites, 207 tests passed

## Verification (2026-12-25)
- `npm ci`: dependencies restored successfully.
- `npm test`: 13 suites passed and 256 tests passed; 3 suites failed because this Windows runner
  does not provide the Unix `/dev/null` Compose fixture, and process shutdown signal behavior differs
  in the current Windows process environment.
- Targeted profile integration tests could not start: the local MySQL service is running, but the
  configured `tomato` test credentials returned `ER_ACCESS_DENIED_ERROR`.
- Docker Desktop is installed but its Linux engine is not running, so Docker-based MySQL/Redis setup
  could not be started for verification.

## Tests (2026-12-26)
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/orders.test.js`: passed,
  1 suite and 10 tests (request validation and state transitions).
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/payments.test.js`: passed,
  1 suite and 9 tests (safe money, mock references/events, payment state mapping).
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/webhook.test.js tests/unit/payments.test.js`: passed,
  2 suites and 21 tests (raw-body HMAC, malformed, stale, forged and secret mismatch).
- Persistent webhook integration suite added at tests/integration/webhookEvents.test.js.
  Execution is blocked by `ER_ACCESS_DENIED_ERROR` for the configured MySQL test credentials.
- Mock-payment/order integration verification: 31 focused order/payment/webhook unit tests passed.
  Database-backed order/payment integration suites were blocked before execution by
  `ER_ACCESS_DENIED_ERROR` for the configured MySQL test credentials.
- Rider unit suite: 7 rider profile validation tests passed.
- Rider integration suite execution blocked before tests by `ER_ACCESS_DENIED_ERROR`.
- Rider location unit suite: 12 rider profile/location/nearby tests passed.
- Rider location integration suite blocked before tests by `ER_ACCESS_DENIED_ERROR`.
- Rider online/offline unit suite: 16 profile/location/online tests passed.
- Dispatch unit suite: 6 queue/worker tests passed.
- Hardened offer/dispatch unit suite: 26 offer, dispatch and rider tests passed.
- Realtime unit suite: 4 JWT, room authorization and sanitized payload tests passed.
- ETA and realtime suite: 11 Haversine, ETA phase and realtime payload tests passed.
- Final ETA/realtime suite: 11 tests passed after missing-coordinate and non-blocking broadcast fixes.
- Support provider unit suite: 7 validation, grounding, fallback and mocked-provider tests passed.
- Realtime integration suite execution blocked before tests by `ER_ACCESS_DENIED_ERROR`.
- Hardened offer integration suite execution blocked before tests by `ER_ACCESS_DENIED_ERROR`.
- BullMQ integration suite execution blocked before tests by `ER_ACCESS_DENIED_ERROR`.
- `node --check tests/integration/orders.test.js`: passed after fixing integration-test syntax.
- `npm test`: 15 suites passed and 275 tests passed; 3 existing suites failed from Windows
  `/dev/null`, process signal, and unavailable database environment issues.
- `npm run test:integration -- --runTestsByPath tests/integration/orders.test.js`: blocked before tests
  by `ER_ACCESS_DENIED_ERROR` for the configured test database credentials.
- Syntax checks passed for all three order modules.

## Files (prompt 19)
- Created: src/database/migrations/20261225000008_normalize_order_status_ready.js
- Modified: src/modules/orders/orders.repository.js, src/modules/orders/orders.routes.js,
  src/modules/orders/orders.schema.js, tests/unit/orders.test.js,
  tests/integration/orders.test.js, docs/order-schema.md, README.md, BUILD_PROGRESS.md

## Files (prompt 20)
- Modified: tests/integration/orders.test.js, README.md, docs/order-schema.md, BUILD_PROGRESS.md

## Files (prompt 21)
- Created: src/database/migrations/20261225000009_create_payments.js,
  src/modules/payments/payment.money.js, src/modules/payments/mockPaymentProvider.js,
  src/modules/payments/payments.repository.js, tests/unit/payments.test.js
- Modified: tests/integration/migrations.test.js, README.md, docs/order-schema.md,
  BUILD_PROGRESS.md

## Files (prompt 22)
- Created: src/modules/payments/webhook.js,
  src/modules/payments/payments.routes.js, tests/unit/webhook.test.js
- Modified: src/config/express.js, src/routes/index.js,
  src/modules/payments/payments.repository.js, README.md, docs/order-schema.md,
  BUILD_PROGRESS.md

## Files (prompt 23)
- Created: src/database/migrations/20261225000010_create_webhook_events.js,
  tests/integration/webhookEvents.test.js
- Modified: src/modules/payments/payments.repository.js,
  src/modules/payments/payments.routes.js, src/modules/payments/webhook.js,
  tests/unit/webhook.test.js, tests/integration/migrations.test.js,
  README.md, docs/order-schema.md, BUILD_PROGRESS.md

## Files (prompt 24)
- Modified: src/modules/orders/orders.repository.js,
  src/modules/payments/payments.repository.js, src/modules/payments/payments.routes.js,
  tests/integration/orders.test.js, tests/integration/webhookEvents.test.js,
  README.md, docs/order-schema.md, BUILD_PROGRESS.md

## Files (prompt 25)
- Modified: tests/integration/webhookEvents.test.js, BUILD_PROGRESS.md

## Files (prompt 26)
- Created: src/database/migrations/20261225000011_create_rider_profiles.js,
  src/modules/riders/riders.schema.js, src/modules/riders/riders.repository.js,
  src/modules/riders/riders.routes.js, tests/unit/riders.test.js,
  tests/integration/riders.test.js
- Modified: src/routes/index.js, tests/integration/migrations.test.js,
  README.md, BUILD_PROGRESS.md

## Files (prompt 27)
- Created: src/modules/riders/location.repository.js
- Modified: src/modules/riders/riders.schema.js, src/modules/riders/riders.routes.js,
  src/config/schema.js, .env.example, tests/unit/riders.test.js,
  tests/integration/riders.test.js, README.md, BUILD_PROGRESS.md

## Files (prompt 28)
- Created: src/modules/dispatch/dispatch.repository.js
- Modified: src/modules/riders/location.repository.js, src/modules/riders/riders.repository.js,
  tests/unit/riders.test.js, tests/integration/riders.test.js,
  README.md, BUILD_PROGRESS.md

## Files (prompt 29)
- Created: src/modules/dispatch/dispatch.queue.js, src/modules/dispatch/dispatch.worker.js,
  src/workers/dispatch.worker.js, tests/unit/dispatch.test.js,
  tests/integration/dispatch.test.js
- Modified: src/modules/orders/orders.repository.js, src/config/schema.js,
  server.js, package.json, .env.example, README.md, BUILD_PROGRESS.md

## Files (prompt 30)
- Created: src/database/migrations/20261225000012_create_delivery_offers.js,
  src/modules/dispatch/offers.repository.js, tests/unit/offers.test.js,
  tests/integration/offers.test.js
- Modified: src/modules/dispatch/dispatch.worker.js, src/modules/riders/riders.routes.js,
  src/modules/riders/location.repository.js, tests/integration/migrations.test.js,
  README.md, BUILD_PROGRESS.md

## Files (prompt 32)
- Created: src/modules/realtime/socket.gateway.js,
  tests/unit/realtime.test.js, tests/integration/realtime.test.js
- Modified: server.js, src/modules/orders/orders.repository.js,
  src/modules/riders/location.repository.js, package.json, README.md, BUILD_PROGRESS.md

## Files (prompt 33)
- Created: src/modules/delivery/eta.service.js,
  src/modules/delivery/eta.repository.js, tests/unit/eta.test.js
- Modified: src/config/schema.js, .env.example,
  src/modules/realtime/socket.gateway.js,
  src/modules/riders/location.repository.js,
  src/modules/orders/orders.repository.js,
  tests/unit/realtime.test.js, README.md, BUILD_PROGRESS.md

## Files (prompt 34)
- Created: src/modules/support/support.schema.js,
  src/modules/support/support.tools.js, src/modules/support/llm.provider.js,
  src/modules/support/support.service.js, src/modules/support/support.routes.js,
  tests/unit/support.test.js, tests/integration/support.test.js
- Modified: src/routes/index.js, src/config/schema.js, .env.example, README.md,
  BUILD_PROGRESS.md

## Prompt 19 status
Implemented `GET /api/orders/:id` and `POST /api/orders/:id/status`, including
role ownership checks, payment gating, legal transition enforcement, rider pickup/delivery
restrictions, cancellation rules, transaction locking, and status history inserts.

## Prompt 20 status
Expanded the real-MySQL order integration suite for creation, missing idempotency keys,
duplicate and conflicting keys, client-submitted totals, concurrent key reuse, authorization,
customer/restaurant/rider ownership, status history, illegal transitions, and concurrent updates.
All endpoint documentation for order creation, reads and status updates is in
README.md and docs/order-schema.md.

## Prompt 21 status
Implemented the payment schema and mock payment provider infrastructure. Payments use
PENDING, SUCCEEDED, and FAILED states, unique provider references, DECIMAL storage, integer-paisa
calculations, mock event generation, and payment-only status mapping. Successful/failed events
may update order.payment_status but never order.status.

## Prompt 22 status
Implemented `POST /api/payments/webhook` with exact raw JSON body capture, deployment
`WEBHOOK_SECRET` signature verification, timing-safe HMAC-SHA256 comparison, timestamp
freshness checks, malformed/forged/stale rejection, and payment succeeded/failed handling.

## Prompt 23 status
Added persistent, unique provider event processing. Webhook events are recorded atomically,
duplicates return 409, expired events are rejected, payment amounts are checked against the order
and stored payment, invalid states are rejected, and verified success atomically updates the
payment and accepts only a successfully paid PLACED order.

## Prompt 24 status
Integrated mock payments with order creation and state. Order creation creates a PENDING payment
in the same transaction. Verified success updates payment/order status and adds the legal
PLACED-to-ACCEPTED transition exactly once. Failed payments leave lifecycle status unchanged.
Payment status retrieval is available for authorized customer, restaurant, assigned rider and admin
actors. Integration coverage was extended for pending payment creation and status retrieval.

## Prompt 25 status
Expanded payment integration coverage for valid and invalid signatures, missing signatures,
expired timestamps, duplicate and conflicting event IDs, wrong amounts, unknown orders,
failed/succeeded payments, concurrent duplicates, and acceptance only after verified payment.

## Prompt 26 status
Implemented rider profile migration and rider JWT APIs for profile creation, retrieval,
profile updates and availability updates. Capacity is enforced against current workload,
availability cannot be set when capacity is full, and profile changes cannot reduce capacity
below current workload.

## Prompt 27 status
Implemented rider GPS pings, ownership validation, Redis GEO storage, MySQL last-location
timestamps, stale-location cleanup, and nearest available rider queries. Location storage is
separate from permanent order records and is bounded to the latest position plus a TTL seen marker.

## Prompt 28 status
Added 60-second Redis seen-marker online detection. Dispatch eligibility now requires a fresh
location ping, AVAILABLE profile status, and spare capacity. Nearby and dispatch paths remove or
exclude stale riders, and fresh pings recover online eligibility. Availability updates reject stale
riders that have not sent a fresh ping.

## Prompt 29 status
Implemented BullMQ order dispatch. READY transitions enqueue a stable per-order job after the
database transaction commits. A dedicated worker loads real orders and nearby eligible riders,
uses exponential retry backoff and failed-job logging, and closes gracefully. Rider acceptance
is intentionally not implemented.

## Prompt 30 status
Implemented ranked nearest-rider delivery offers with 30-second expiry and atomic acceptance.
Active offers are unique per order, acceptance locks offer/order/rider rows, workload increments
with the accepted assignment, expired offers cannot accept, duplicate accept calls fail safely,
and rider offer/rejection endpoints were added.

## Prompt 31 status
Hardened dispatch offer edge cases: 30-second expiry, next-rider fallback, rider rejection,
offline rider rejection, expiry-boundary acceptance, concurrent riders/workers, full capacity,
no-radius candidates and duplicate READY creation. Acceptance verifies Redis freshness and
locks rider/order/offer rows to prevent double assignment or workload overflow.

## Prompt 32 status
Added an authenticated Socket.IO gateway on the HTTP server. It verifies JWTs, checks real
order ownership before room subscription, broadcasts order status and sanitized rider location
events only to order rooms, and removes sockets from rooms on disconnect.

## Prompt 33 status
Added a Haversine ETA service using real restaurant, delivery and rider coordinates.
ETA incorporates configurable average speed and preparation time, uses pickup status to
calculate rider-to-restaurant or rider-to-customer distance, labels output as estimated,
and broadcasts recalculated `order.eta` events on rider pings and order status changes.

## Prompt 34 status
Implemented `POST /api/support/ask` for authenticated customers. The service identifies the
selected or latest owned order, requires backend tool calls for order/payment/rider/location/ETA
facts, sends only authorized facts to an environment-configured mock or OpenAI-compatible
provider, and uses a data-grounded fallback when provider data is unavailable.

## Prompt 35 status
Implemented `GET /api/operations/orders/:orderId/delay-classification` for active ADMIN accounts.
Classification uses real order timestamps/status history, rider assignment, Redis location data
and the rider-profile database location timestamp fallback. It returns only observed evidence,
an explanation, category and confidence/unknown status. The implementation also distinguishes
payment, preparation, ready-for-rider, travel, customer-coordinate and terminal/no-active-delay
cases without using invented operational evidence.

## Files (prompt 35)
- Created: tests/integration/operations.test.js
- Modified: src/modules/operations/delay.service.js,
  src/modules/operations/delay.repository.js,
  src/modules/operations/operations.routes.js (verified/admin route),
  tests/unit/delay-classification.test.js, README.md, BUILD_PROGRESS.md

## Tests (prompt 35)
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/delay-classification.test.js`: passed,
  1 suite and 13 tests.
- `npm test`: 22 of 26 unit suites passed and 343 of 353 tests passed; the 10 failures are existing
  Windows/environment issues in Compose `/dev/null` handling, server process startup/SIGINT,
  unavailable MySQL timeout behavior and slow security socket timeout.
- `npm run test:integration -- --runTestsByPath tests/integration/operations.test.js`: blocked in
  global setup by `ER_ACCESS_DENIED_ERROR` for the configured MySQL test credentials.

## Prompt 36 status
Implemented `POST /api/eval/actors` behind `EVAL_ENABLED=true`. When enabled, it atomically creates
real ACTIVE customer, restaurant and rider accounts, rider profiles and restaurants. It assigns
rider capacity, stores initial rider positions in MySQL/Redis near the requested coordinates,
and returns numeric IDs plus valid JWTs. When disabled, it returns the consistent
`404 NOT_FOUND` evaluation-disabled response. Input validation limits rider count to 100,
restaurant count to 20, customer count to 100, rider capacity to 100, and validates coordinates.

## Files (prompt 36)
- Created: src/modules/eval/eval.routes.js, src/modules/eval/eval.service.js,
  tests/integration/eval.test.js
- Modified: src/config/express.js, src/routes/index.js, README.md, BUILD_PROGRESS.md

## Tests (prompt 36)
- Syntax checks passed for eval routes, service and integration test.
- Related unit suites passed: 2 suites, 29 tests.
- `npm run test:integration -- --runTestsByPath tests/integration/eval.test.js`: blocked in
  global setup by `ER_ACCESS_DENIED_ERROR` for the configured MySQL test credentials.

## Prompt 37 status
Implemented `scripts/simulate.js` as a real API load simulator. It generates evaluation actors,
creates menu items, sends real rider GPS updates every five seconds, creates 200-300 orders by
default, signs and submits real payment webhooks, transitions orders to READY, polls real rider
offer endpoints, accepts offers, and progresses accepted orders to PICKED_UP and DELIVERED.
Configurable CLI/environment options control actor counts, order count, concurrency and duration.
The collected report contains dispatch latency/p95, successful and failed assignments, double
assignments, capacity violations, expired offers, API errors and order progress counts.

## Files (prompt 37)
- Created: scripts/simulate.js, tests/unit/simulate.test.js,
  tests/integration/simulate.test.js
- Modified: package.json, README.md, BUILD_PROGRESS.md

## Tests (prompt 37)
- Syntax checks passed for the simulator and both test files.
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/simulate.test.js`: passed,
  1 suite and 6 tests.
- `npm run test:integration -- --runTestsByPath tests/integration/simulate.test.js`: blocked in
  global setup by `ER_ACCESS_DENIED_ERROR` for the configured MySQL test credentials.

## Prompt 38 status
Implemented OpenAPI 3.0.3 documentation and interactive Swagger UI. `GET /docs` serves the UI and
`GET /docs/openapi.json` serves the machine-readable specification. The document covers JWT
authentication, orders and status changes, tracking, rider GPS and offers, offer acceptance,
payments and signed webhooks, AI support and evaluation actors. It includes the standard error
shape, Idempotency-Key, webhook signature requirements and a Socket.IO `x-socketio` extension
documenting subscriptions and emitted events.

## Files (prompt 38)
- Created: src/docs/openapi.js, src/docs/docs.routes.js, tests/unit/openapi.test.js
- Modified: src/config/express.js, package.json, package-lock.json, README.md, BUILD_PROGRESS.md

## Tests (prompt 38)
- Syntax checks passed for the OpenAPI module, route module and unit test.
- `npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/openapi.test.js`: passed,
  1 suite and 4 tests.

## Prompt 39 status
Completed a repository-wide engineering audit and created docs/engineering-audit.md.
The audit verified mandatory module areas from the available implementation and fixed a critical
rider capacity leak by releasing workload on DELIVERED and CANCELLED transitions.

Measured results:
- Targeted mandatory unit audit: 12 suites, 131 tests passed.
- Complete unit run: 24 suites/354 tests passed; 4 suites/10 tests failed due to existing
  Windows/Docker/timeout environment issues.
- Complete integration run: blocked before execution by MySQL `ER_ACCESS_DENIED_ERROR`.
- Docker daemon: unavailable because Docker Desktop Linux engine was not running.
- 100-rider/300-order two-minute live simulation: not executed and therefore not claimed achieved.

## Prompt 40 status
Prepared the repository for deployment submission and added container/production startup
configuration. `server.js` now applies migrations before listening in real environments,
starts the embedded BullMQ dispatch worker, attaches Socket.IO realtime, and closes worker,
Socket.IO, Redis and MySQL resources on shutdown. Added `/api/health/ready`, Dockerfile,
Docker Compose backend service, `ARCHITECTURE.md`, README deployment instructions and
known limitations. No credentials or live deployment information were added to Git.

## Files (prompt 40)
- Created: Dockerfile, .dockerignore, ARCHITECTURE.md
- Modified: server.js, docker-compose.yml, src/routes/health.routes.js, package.json,
  README.md, BUILD_PROGRESS.md

## Tests (prompt 40)
- Syntax checks passed for server, health route and modified order module.
- Docker Compose configuration passed with sample non-secret environment values.
- Deployment/health unit run: 52 tests passed; 2 Windows process-signal assertions failed
  because the child process signal result was `null` rather than exit code `0`.
- Docker daemon unavailable; image/build/deployed-health/Redis/webhook/worker/realtime
  verification could not be executed.
- Integration suite remains blocked by MySQL `ER_ACCESS_DENIED_ERROR`.

## Redis deployment compatibility
Updated Redis TLS/health handling for managed Upstash connections. `rediss://` now preserves
TLS, remote-hostname SNI, URL username/password, port and database fields. Health checks allow
the configured Redis socket/TLS handshake a longer startup budget and transient connection
retries no longer masquerade as an immediate health timeout. Fatal authentication, certificate
and known network errors remain visible without logging credentials.

## TiDB collation compatibility
Removed the unsupported `utf8mb4_0900_as_ci` email collation and replaced it with
`utf8mb4_bin`. Authentication normalizes email addresses through the existing Zod schema,
preserving application-level case-insensitive behavior while keeping accent distinctions.
Added a compatibility migration to alter existing users.email columns to `utf8mb4_bin`,
and added a unit regression test that scans database SQL for MySQL 8 `utf8mb4_0900_*`
collations.

## Files (TiDB compatibility)
- Modified: src/database/migrations/20261223000001_create_users.js,
  tests/integration/migrations.test.js
- Created: src/database/migrations/20261225000013_tidb_compatible_user_email_collation.js,
  tests/unit/databaseCollations.test.js

## Tests (TiDB compatibility)
- `tests/unit/databaseCollations.test.js`: 1 suite, 3 tests passed.
- `tests/integration/migrations.test.js`: 1 suite, 24 tests passed.
- `npm test`: 29 suites, 369 tests passed.

## Restaurant pagination compatibility
Live investigation showed public restaurant list requests returning `DATABASE_ERROR` while
restaurant detail and menu routes returned normal not-found responses, confirming that the
schema/tables and visible-restaurant join were reachable. The public and owner list repositories
used prepared placeholders in `LIMIT ? OFFSET ?`, which is incompatible with some TiDB prepared
query execution paths. Zod already validates pagination values, so the repository now emits numeric
LIMIT/OFFSET literals and keeps owner IDs as bound parameters. 500 responses still hide database
details from clients; server logs now include a safe database code/sqlState.

## Files (restaurant pagination)
- Modified: src/modules/restaurants/restaurants.repository.js,
  src/middleware/errorHandler.js
- Created: tests/unit/restaurants.test.js

## Tests (restaurant pagination)
- Restaurant/order unit suites: 2 suites, 12 tests passed.
- Profile integration suite: 1 suite, 30 tests passed.
- `npm test`: 30 suites, 373 tests passed.

## Pending
- Run the real HTTP simulator integration suite with MySQL and Redis test services available.
- Run the evaluation actor integration suite when MySQL and Redis test services are available.
- Run the new operations endpoint integration suite when MySQL and Redis test services are available.
- Run support integration tests when MySQL and Redis test services are available.
- Run database/Redis-backed ETA recalculation integration tests when MySQL and Redis test services are available.
- Run Socket.IO JWT, subscription, broadcast and disconnect integration tests when MySQL and Redis test services are available.
- Run hardened offer concurrency integration tests when MySQL and Redis test services are available.
- Run offer and concurrent acceptance integration tests when MySQL and Redis test services are available.
- Run BullMQ duplicate/retry worker integration tests when Redis test services are available.
- Run online/stale/recovered rider dispatch tests when MySQL and Redis test services are available.
- Run rider GPS and nearby-query integration tests when MySQL and Redis test services are available.
- Run rider profile integration tests when MySQL test credentials are available.
- Run the comprehensive payment integration suite when MySQL test credentials are available.
- Run mock-payment/order integration and payment-status retrieval tests when MySQL test credentials are available.
- Run persistent concurrent webhook duplicate-event tests when MySQL test credentials are available.
- Run the signed webhook HTTP integration test and database-backed payment event test when MySQL is available.
- Run the payment migration and database-backed payment tests when MySQL test credentials are available.
- Real order integration tests require MySQL test credentials and an available Redis service
  for the integration environment.

## Files (prompt 18)
- Created: src/modules/orders/orders.routes.js, src/modules/orders/orders.schema.js,
  src/modules/orders/orders.repository.js, tests/unit/orders.test.js,
  tests/integration/orders.test.js
- Modified: src/routes/index.js, README.md, docs/order-schema.md, BUILD_PROGRESS.md

## Assumptions to confirm against the challenge brief
- OPENAI_API_KEY is required only by the OpenAI support provider; EVAL_ENABLED does not require it
- JWT_SECRET min 32 characters, WEBHOOK_SECRET min 16, and the two must differ
- DATABASE_PORT, PORT, NODE_ENV, EVAL_ENABLED have defaults; CORS_ORIGIN may be empty

## Pending
- Real order integration suite must be rerun when MySQL test credentials and Redis are available.
- Confirm that the exact challenge contract's delivery fields and response field names match
  `deliveryAddress/deliveryLatitude/deliveryLongitude` and `data.total`.
- UNCONFIRMED profile and menu contract: paths, fields, several restaurants per owner, public browsing
- No restaurant deletion, menu categories, images, opening hours or search by location
- No per-account login lockout (only per-IP rate limit)
- Confirm users schema against the challenge brief: numeric ids, both email and phone required,
  status values and ACTIVE default (restaurants and riders may need PENDING approval)
- UNCONFIRMED auth contract: request fields, response shape, status codes, PENDING for restaurants and riders
- Approval is a command only (npm run user:status), no admin API; no refresh tokens or logout
- Confirm order statuses, payment statuses, INR, optional delivery fields and the absence of fee/tax columns
- Application must enforce user roles on order foreign keys, total = items, and status transitions
- Orders/offers modules must supply load() functions returning owner USER ids, apply
  requireOwnership/ownershipFilter, and restrict which role may change which status
- Confirm 403 (not 404) for another user's resource against the challenge brief
- authenticate alone does not check account status: add requireActiveAccount on sensitive routes
- docker/mysql-init not run inside a real container (images unavailable)
- Confirm error shape and codes, 400 for validation, against the challenge brief
- Redis errors are not mapped (return 500 INTERNAL_ERROR)
- Confirm rate limit values and whether webhook or evaluation routes (when added) need separate limits
- Set TRUST_PROXY for the deployment
- validate() must be added to each future input route
- Confirm validation details format and pagination limits (default 20, max 100) against the brief
- NOT VERIFIED: docker compose up with mysql:8.4 and redis:7.4-alpine (Docker Hub unreachable)
- Challenge brief not yet provided; confirm API contracts
- No readiness endpoint for MySQL or Redis
- Queues: choose an add() timeout for Redis outages; close workers before redis.close
- Redis Cluster and Sentinel are not supported
- Git repository has no commits

## Next prompt number
None — stop and wait for final review
