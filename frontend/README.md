# Tomato Live Frontend

React/Vite frontend for the Tomato Live backend.

## Setup

```powershell
cd C:\tomato-live\frontend
copy .env.example .env
npm install
npm run dev
```

Local development defaults to `http://localhost:3000/api` and
`http://localhost:3000`. Production builds use
`https://tomato-live-backend-nsou.onrender.com/api` and
`https://tomato-live-backend-nsou.onrender.com`.

## Environment

- `VITE_API_BASE_URL`: backend API base, including `/api`
- `VITE_SOCKET_URL`: backend origin without `/api`

Never place backend secrets or JWT signing keys in Vite variables.

## Backend gaps intentionally not represented

The following dashboard features have no documented backend endpoint:

- Customer order history
- Customer order creation UI can use `POST /orders`, but product setup must know menu IDs
- Restaurant incoming-order list
- Restaurant order-detail list outside direct IDs
- Browser payment initiation or checkout
- Rider-owned active assignments list beyond offers
- Admin list of all orders

These gaps are shown in role workspace placeholders rather than simulated with fake data.

## Production build

```powershell
npm run build
npm run preview
```

The build output is written to `frontend/dist`.

## Backend connection requirements

The backend must run on the port configured by `PORT` (default `3000`) and expose `/api`.
Socket.IO is attached to the backend HTTP origin. Configure CORS and Socket.IO origin on the
backend for the frontend origin.

The frontend requires the backend to be running for:

- authentication
- restaurant browsing
- order placement and tracking
- customer profile and support
- restaurant menu management
- rider profile, availability and offers
- GPS location updates
- admin delay classification
- payment status lookup

## Implemented features

- JWT login and registration
- Role-protected Customer, Restaurant, Rider and Admin routes
- Restaurant browsing, detail and menu pages
- Persistent cart and real order placement
- Live order detail and Socket.IO tracking
- Customer profile and grounded AI support
- Restaurant profile and menu CRUD
- Rider profile, availability, offers and explicit geolocation
- Admin delay classification
- Authorized payment status lookup
- Responsive navigation and dashboard layouts

## Known limitations

- No customer order-history list endpoint is used or invented.
- No restaurant incoming-order list endpoint exists.
- No browser payment initiation or payment gateway is included.
- The signed `/payments/webhook` endpoint is server-to-server only.
- No admin order-list or rider earnings/history endpoints are included.
- The frontend uses real API data only; if backend services are unavailable, it shows errors.
- Socket.IO data is displayed only after a backend event is received.
- Browser geolocation requires user permission and HTTPS or localhost.
- Customer Overview shows profile and the latest identifiable order only because there is no
  customer order-history list endpoint.

## Publishing a demo restaurant

The public restaurant list intentionally shows only restaurants owned by ACTIVE users.
No demo restaurant is created automatically.

1. Register an account with role `RESTAURANT`.
2. Approve its initial `PENDING` status:
   `npm run user:status -- <restaurantUserId> ACTIVE`
3. Sign in and use `/restaurant/profile` to create or update the restaurant.
4. Use `/restaurant/menu` to add at least one available menu item.
5. Use the restaurant profile open/closed control to set `isOpen: true`.
6. Verify `GET /api/restaurants?page=1&limit=20` returns the restaurant.

## Testing status

No frontend test runner or lint configuration exists in `frontend/package.json`.
Use `npm run build` for the final production compilation check.
