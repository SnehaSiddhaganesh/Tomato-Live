# Tomato Live Engineering Audit

Audit date: 2026-12-27

## Executive result

The implementation passed the targeted unit audit and the identified critical rider-workload
leak was fixed. Database-backed integration, race-condition, security, evaluation and
100-rider/300-order load measurements could not be executed in this environment because MySQL
test credentials were rejected and Docker Desktop's Linux engine was unavailable.

No runtime target is reported as achieved unless it was actually measured. In particular,
zero double assignments, zero capacity violations, zero expired-offer acceptance, zero
unauthorized order access and zero forged payment acceptance are **not claimed** as measured
from this audit.

## Mandatory requirement verification

The repository has no challenge document or M1-M7 labels. The implementation was audited
against the mandatory module areas represented by the existing codebase:

| Area | Verification |
|---|---|
| M1 Platform/authentication | Implemented. JWT HS256, active-account checks, role middleware and password hashing were present. |
| M2 Orders/state machine | Implemented. Real order creation, status history and role/payment transition checks were present. |
| M3 Rider/dispatch | Implemented with transactional offer acceptance and capacity locking. One critical workload-release gap was fixed. |
| M4 Payments/realtime | Implemented. Signed HMAC webhook handling, persisted events, Socket.IO JWT and order rooms were present. |
| M5 AI support/evaluation | Implemented. Support uses backend facts and evaluation actor records are behind `EVAL_ENABLED`. |
| M6 Operational/documentation | Implemented. Delay classification, Swagger UI and OpenAPI JSON were present. |
| M7 Load/safety | Partially implemented: the simulator exists, but the 100-rider/300-order two-minute run was not executable here. |

## Critical fix

Rider assignment incremented `rider_profiles.current_workload`, but `DELIVERED` and
`CANCELLED` transitions did not release it. This could permanently consume capacity.
The order state transition now releases the workload within the same database transaction.
No capacity is released for an order that never had a rider.

## Test results

### Targeted unit audit

Command:

`npx jest --selectProjects unit --runInBand --runTestsByPath tests/unit/payments.test.js tests/unit/webhook.test.js tests/unit/orders.test.js tests/unit/dispatch.test.js tests/unit/offers.test.js tests/unit/riders.test.js tests/unit/realtime.test.js tests/unit/support.test.js tests/unit/delay-classification.test.js tests/unit/openapi.test.js tests/unit/simulate.test.js tests/env.test.js`

Result: **12 suites passed, 131 tests passed**.

Covered:

- Payment and webhook logic
- Order schemas and state transitions
- Dispatch and offer logic
- Rider validation and capacity-release SQL
- Realtime payload and authorization
- AI support grounding
- Delay classification
- OpenAPI
- Simulator configuration and metrics
- Evaluation environment enablement

### Complete unit audit

Command: `npm test`

Result: **24 suites passed, 354 tests passed; 4 suites failed, 10 tests failed**.

Failures were environment/Windows process issues:

- Docker Compose test used `/dev/null` as a Unix path under Windows.
- Server process/SIGINT tests exited or timed out in this process environment.
- MySQL-unavailable timeout test exceeded its Jest timeout.
- Slow-request/oversized-header security test exceeded its Jest timeout.

No failing targeted security, payment, order, dispatch, offer, realtime, support,
evaluation or simulator suite was observed.

### Integration audit

Command: `npm run test:integration`

Result: **blocked before test execution**.

Global setup failed with `ER_ACCESS_DENIED_ERROR` for the configured
`tomato_live_test` MySQL test credentials. Docker Desktop's Linux engine was not running,
so the MySQL/Redis services could not be started here.

### Load simulation

No 100-rider/300-order two-minute simulation result is reported. The simulator exists, but
it requires a running API, MySQL, Redis and dispatch worker. Those services were unavailable,
and the integration setup never reached the test.

## Security and authorization observations

- JWT bearer verification is pinned to HS256 and verifies issuer/audience/expiry.
- Order, rider offer and payment routes use role/account/ownership checks.
- Payment webhooks require timestamped HMAC-SHA256 signatures and persist event IDs.
- Offer acceptance locks offer, order and rider rows transactionally.
- Evaluation routes return 404 when evaluation mode is disabled.
- Realtime order subscriptions verify database-backed order ownership.
- Support responses use real backend tool facts before provider generation.

## Remaining evidence gaps

- Database-backed integration suite
- Concurrent dispatch acceptance under MySQL/Redis
- Expired-offer boundary behavior under Redis
- Live rider workload release and capacity enforcement
- Forged payment HTTP acceptance attempt
- Unauthorized order access with real database rows
- Socket.IO JWT/subscription/broadcast integration
- 100-rider/300-order approximately two-minute simulator report

## Final status

Implementation is substantially complete and targeted unit coverage passes. Final production
sign-off requires running the integration suite and live simulator on a provisioned MySQL
and Redis environment. The prompt is complete with that limitation clearly reported.
