# Tomato Live Architecture

## Runtime

`server.js` starts one backend process. At startup it:

1. Applies pending Knex MySQL migrations.
2. Starts the Express HTTP API and Socket.IO server.
3. Starts the BullMQ dispatch worker in the same process.
4. Registers graceful shutdown for SIGINT/SIGTERM and application termination.

The API does not require a separate manual migration or worker command in deployment.
Docker and platform process managers can use `npm start` as the sole process command.

## Components

- Express REST API: authentication, profiles, restaurants, orders, payments, riders, support,
  operations and evaluation.
- MySQL: durable users, restaurants, menu items, orders, status history, payments,
  webhook events, rider profiles and delivery offers.
- Redis: rider online/GEO state, queues, distributed rate limiting and BullMQ dispatch jobs.
- BullMQ: asynchronous READY-order dispatch and retries.
- Socket.IO: JWT-authenticated order rooms and status/location/ETA broadcasts.
- Swagger: interactive UI at `/docs` and JSON at `/docs/openapi.json`.

## Request flow

```text
Client
  -> Express middleware (security, CORS, rate limit, JSON validation)
  -> Route authorization
  -> MySQL transaction or Redis operation
  -> Realtime/BullMQ side effects
  -> JSON response
```

## Dispatch flow

```text
READY order transition
  -> BullMQ stable dispatch job
  -> Worker loads order and nearby eligible riders
  -> Transactionally creates one active ranked offer
  -> Rider accepts or rejects through real API
  -> Transaction locks order/rider/offer rows and increments workload
  -> Order progresses by rider transitions
  -> DELIVERED/CANCELLED releases rider workload
```

## Data boundaries

- MySQL is the source of truth for lifecycle state, assignments, payment state and audit history.
- Redis is bounded operational state: TTL location, GEO position, queue data and rate counters.
- The API never fabricates missing order, rider or payment evidence.
- Support provider calls receive backend-derived order facts, not credentials or unrelated orders.

## Deployment

- Run one API process per container/instance.
- Use a managed MySQL primary with TLS where supported.
- Use a managed Redis with persistence and `noeviction` for BullMQ.
- Store secrets in the platform secret manager, never in Git.
- Route `/api/health` to liveness and `/api/health/ready` to readiness.
- Configure `TRUST_PROXY` only for the actual reverse-proxy hop count.

## Shutdown

On SIGINT/SIGTERM the server stops new connections, closes Socket.IO and BullMQ workers,
then closes Redis and MySQL. The shutdown timeout prevents hung processes during deployment.
