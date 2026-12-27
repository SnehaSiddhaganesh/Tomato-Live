# Order management schema

> The statuses, currency and optional fields below are proposals, not yet checked against the challenge brief.

Apply with `npm run db:migrate`. Customers are `users` with role `CUSTOMER`; there is no customers table.

```
users ─┬─< restaurants ─< menu_items ─┐
       ├─< orders (customer, rider) ──┴─< order_items
       │       └─< order_status_history
       └─< idempotency_records
```

| Table | Main columns |
|---|---|
| restaurants | owner_user_id, name, phone, address, latitude, longitude, is_open (default false) |
| menu_items | restaurant_id, name (unique per restaurant), description, price, is_available |
| orders | id, customer_id, restaurant_id, rider_id, status, payment_status, currency, total_amount, delivery_address/latitude/longitude, created_at, updated_at |
| order_items | order_id, restaurant_id, menu_item_id, item_name, unit_price, quantity (1 to 100), line_total (generated) |
| order_status_history | order_id, from_status, to_status, changed_by, reason, created_at |
| idempotency_records | user_id, idempotency_key, request_method, request_path, request_hash, status, response_status, response_body, order_id, expires_at |
| payments | order_id, amount, currency, status, provider_reference, created_at, updated_at, completed_at |

**Order status:** PLACED (default), ACCEPTED, REJECTED, READY, PICKED_UP, DELIVERED, CANCELLED.
**Payment status:** PENDING (default), PAID, FAILED, REFUNDED.

Money is `DECIMAL` and arrives in JavaScript as a string (`"149.90"`). Do not do float arithmetic on it:
compute totals in SQL or in integer paise.

## Enforced by the database
- Foreign keys everywhere, with no cascading deletes.
- An order can contain only its own restaurant's menu items, each on one line.
- Non-negative prices and totals, valid statuses and coordinates.
- One idempotency key per user (case-sensitive).

## The application must enforce
- `customer_id`, `rider_id` and `owner_user_id` refer to users with the right role.
- `total_amount` equals the items (plus any fees), calculated on the server from current menu prices.
- Allowed status transitions, with a history row written in the same transaction as each change.
- History rows are never updated or deleted.
- Deleting expired idempotency records.

Ownership checks: `restaurantUserId` is `restaurants.owner_user_id` (join), `customerUserId` is
`orders.customer_id`, `riderUserId` is `orders.rider_id`.

## Transactions
```js
const database = require('./src/database/pool');
const orderId = await database.transaction(async (tx) => {
  const { insertId } = await tx.query('INSERT INTO orders (...) VALUES (...)', values);
  // items, history and idempotency record, all with tx.query
  return insertId;
});
```
- Commits when the function resolves, rolls back when it throws.
- A deadlock or lock timeout runs the function again (up to 2 retries). Do not send messages, queue jobs
  or call other services inside it.
- Lock rows that you read and then change with `SELECT ... FOR UPDATE`.
- If the connection drops during commit, the outcome is unknown. Idempotency keys make a client retry safe.

## Not included
Delivery offers, payment transactions and webhook events.

## Create order API
`POST /api/orders` accepts a customer JWT and an `Idempotency-Key` header.

```json
{
  "restaurantId": 1,
  "items": [
    { "menuItemId": 10, "quantity": 2 }
  ],
  "deliveryAddress": "Savedi Road",
  "deliveryLatitude": 19.120000,
  "deliveryLongitude": 74.720000
}
```

The delivery coordinates are optional as a pair, and delivery address is optional.
The response is:

```json
{
  "success": true,
  "data": {
    "id": 123,
    "status": "PLACED",
    "total": "299.90"
  }
}
```

The server recalculates totals from the current available menu prices. The order starts with
`PLACED` status and `PENDING` payment, and `rider_id` remains null. Repeating the same
idempotency key and request returns the stored response; a reused key with a different request
returns `409 DUPLICATE_REQUEST`.

## Order status API
`GET /api/orders/:id` is available to the customer, the owning restaurant, an assigned rider,
and administrators.

`POST /api/orders/:id/status` changes an order with `{ "status": "ACCEPTED", "reason": "optional" }`.
The supported main sequence is:

`PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED`

Rules:
- Only the owning restaurant may accept or mark the order ready.
- Acceptance is rejected while payment status is not `PAID`.
- Only an assigned rider may mark a ready order picked up and may deliver only after pickup.
- The customer may cancel `PLACED` or `ACCEPTED` orders.
- The restaurant may cancel `PLACED`, `ACCEPTED`, or `READY` orders.
- `REJECTED` is a restaurant-only transition from `PLACED`.
- Terminal statuses cannot transition further.
- Every change is committed with the order and inserted into `order_status_history`.

## Payment webhook API
`POST /api/payments/webhook` accepts:

```json
{
  "id": "event-id",
  "type": "payment.succeeded",
  "data": {
    "order_id": "order-id",
    "amount": 100
  }
}
```

It requires `X-Signature: t=<unix seconds>,v1=<64-character hex HMAC-SHA256>`.
The HMAC is calculated over the timestamp, a literal dot, and the exact raw request bytes:
`HMAC-SHA256(WEBHOOK_SECRET, "<t>.<raw body>")`.

The secret comes only from `WEBHOOK_SECRET`. The timestamp must be within 300 seconds of
server time. Signatures use timing-safe comparison. Malformed, forged and stale events are
rejected.

`payment.succeeded` sets the order payment status to `PAID` and, when and only when the order
is still `PLACED`, atomically changes it to `ACCEPTED` with a status-history row.
`payment.failed` sets the payment status to `FAILED` and never changes order lifecycle status.
Duplicate provider event IDs are rejected. Events expire after 300 seconds.

An authorized caller can retrieve payment status through
`GET /api/payments/order/:orderId`. Its response includes payment state, order lifecycle status,
order payment status, amount, currency, provider reference and timestamps.
