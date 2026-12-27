# Restaurant, menu and customer profile APIs

> **Status: proposed contract.** It has not been checked against the Tomato Live challenge brief.

Run `npm run db:migrate` first. Protected routes need `Authorization: Bearer <token>`.
Success is `{ "success": true, "data": ... }`; errors are described in the README. Unknown fields are rejected.

## Restaurants
| Method and path | Who | Notes |
|---|---|---|
| GET /api/restaurants?page=1&limit=20 | public | approved restaurants; `limit` up to 100; returns `meta` |
| GET /api/restaurants/:restaurantId | public | 404 unless approved |
| GET /api/restaurants/:restaurantId/menu | public | available items only |
| GET /api/restaurants/mine | RESTAURANT | own, including unapproved |
| POST /api/restaurants | RESTAURANT | 201 |
| PATCH /api/restaurants/:restaurantId | owner, ADMIN | at least one field |

Body: `name`, `address`, `latitude`, `longitude` (required on create), `phone` (optional, with country
code), and `isOpen` (update only; needs an approved owner). One owner may have several restaurants.

## Menu items
| Method and path | Who |
|---|---|
| GET /api/restaurants/:restaurantId/menu-items | owner, ADMIN (includes unavailable) |
| POST /api/restaurants/:restaurantId/menu-items | owner, ADMIN (201) |
| PATCH /api/restaurants/:restaurantId/menu-items/:itemId | owner, ADMIN |
| DELETE /api/restaurants/:restaurantId/menu-items/:itemId | owner, ADMIN (204) |

Body: `name` (unique per restaurant), `price` (`"149.90"` or `149.9`, at most 2 decimals; returned as a
string), `description`, `isAvailable`. An item that is on an order cannot be deleted (409 `CONFLICT`):
set `isAvailable` to false.

## Customer profiles
| Method and path | Who |
|---|---|
| POST /api/customers/me | CUSTOMER (201; 409 if it exists) |
| GET, PATCH /api/customers/me | CUSTOMER |
| GET, PATCH /api/customers/:userId | that customer, ADMIN |

Create: `defaultAddress`, optional `latitude` and `longitude` (both or neither). Update also accepts `name`.
Email and phone cannot be changed.

## Account status
Profile routes read the account on each request, so suspension applies at once. Restaurant owners may
set up their profile and menu while PENDING, but stay hidden from the public until approved:
```bash
npm run user:status -- <userId> ACTIVE     # or PENDING, SUSPENDED, DEACTIVATED
```
There is no approval API. Whoever can run this command has database access.
