# Frontend Build Progress

## Task
Prompt 2: Application layout and role-based routing.

## Created
- Separate Vite/React/JavaScript frontend under `frontend/`
- React Router application shell
- Authentication context and local session storage
- API client for the `/api` base path
- JWT bearer header support
- Protected routes and role guards
- Login and registration pages
- Public restaurant directory and restaurant detail pages
- Role workspace placeholders
- Loading and error components
- Socket.IO service and `useOrderTracking` foundation
- Responsive Tomato/orange/cream custom CSS
- `.env.example`
- Prompt 2 application layout and dashboard routing
- Responsive authenticated sidebar and mobile drawer
- Public/protected app shell with footer
- Role-specific navigation for Customer, Restaurant, Rider and Admin
- Protected routes for every requested dashboard path
- Placeholder pages that do not imply unsupported backend features
- Reusable Card, Input, Button and Modal components
- Dedicated 404 and unauthorized pages

## Dependencies installed
- react
- react-dom
- react-router-dom
- socket.io-client

## Backend port
Confirmed backend default port is `3000` from `src/config/schema.js`; therefore:
- API: `http://localhost:3000/api`
- Socket.IO: `http://localhost:3000`

## Backend API gaps
- No customer order-history endpoint
- No restaurant incoming-order list endpoint
- No documented browser payment checkout endpoint
- No rider active-assignment list endpoint beyond active offers
- No admin order-list endpoint

These remain documented and are not represented by fake data.

## Verification
- Frontend dependencies installed and versioned.
- `npm run build`: passed.
- Vite transformed 37 modules and generated `dist/index.html` and hashed CSS/JS assets.
- Built preview smoke check: HTTP 200 at `http://localhost:4173/`.
- React Router routes are represented in `src/App.jsx`.
- Environment variables are documented in `.env.example`.
- Socket.IO authentication is prepared through `handshake.auth.token`.
- Prompt 2 layout and route implementation completed.
- `npm run build`: passed after adding dashboard layout and role route guards.
- Vite transformed 40 modules; the production CSS/JS bundles were generated successfully.
- React Router routes cover the requested public and role-specific paths.
- Public registration options remain CUSTOMER, RESTAURANT and RIDER; ADMIN is not offered.

## Remaining tasks
- Build role-specific dashboards in a later prompt.
- Add real order creation and order tracking views.
- Add restaurant menu management UI.
- Add rider profile, availability and offer UI.
- Add customer profile UI.
- Add admin delay-classification UI.
- Verify against a running backend.

## Next recommended frontend task
Build the customer experience and use only the documented customer profile, restaurant,
menu, order, payment-status and support endpoints.

## Prompt 3 — Customer restaurant browsing
- Added a real restaurant landing/browsing section using `GET /restaurants?page=1&limit=3`
- Updated restaurant listing to use paginated `GET /restaurants?page=&limit=20`
- Bound restaurant details to `GET /restaurants/:restaurantId`
- Bound public menu to `GET /restaurants/:restaurantId/menu`
- Added loading skeletons for restaurant and menu pages
- Added API error and empty states
- Added cart context with localStorage persistence
- Added add-to-cart controls using only backend menu item ID, name, price and availability
- Added cart quantity controls and cross-restaurant conflict protection
- Did not display invented ratings, fees, discounts or images

## Remaining Prompt 3 verification
- Run final build after cart and browsing updates.

## Prompt 3 verification result
- `npm run build`: passed
- Vite transformed 42 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/`, `/restaurants`, `/restaurants/1`,
  `/customer/restaurants`, and `/customer/orders/1`
- Cart state persists locally and prevents mixing restaurants
- No fake restaurant data, menu data, ratings, fees or checkout behavior was added

## Remaining tasks
- Implement real customer profile creation/update UI
- Implement real order creation and order tracking UI
- Implement customer support UI
- Implement restaurant profile/menu management UI
- Implement rider profile, availability and offers UI
- Implement admin delay classification UI

## Next recommended frontend task
Build the customer profile and order flow using only customer profile, order, payment-status
and status endpoints.

## Prompt 4 — Customer cart and order placement
- Extended cart state with persisted checkout idempotency key and restaurant association
- Added remove-item controls, quantity limits and displayed subtotal
- Prevented unavailable menu items from being added
- Added checkout route at `/checkout` for CUSTOMER role only
- Added delivery address and optional paired coordinate collection
- Added coordinate pairing and range validation
- Sends `POST /orders` with JWT bearer authorization and `Idempotency-Key`
- Reuses the same key across retries and resets it when cart or checkout inputs change
- Handles success, 400 validation, 401 authentication, 409 duplicate/conflict and network errors
- Navigates to `/customer/orders/:id` using the actual API order ID
- Added no-fake-payment messaging; no checkout/payment initiation endpoint is used

## Prompt 4 verification
- `npm run build`: passed
- Vite transformed 43 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/checkout`, `/restaurants`,
  `/restaurants/1`, and `/customer/orders/123`
- Cart subtotal and idempotency behavior implemented in frontend state
- No browser payment or fake checkout integration added

## Prompt 5 — Live order tracking
- Replaced order tracking placeholder with real `GET /orders/:id` loading
- Displays backend order ID, status, payment status, total, delivery address,
  coordinates, timestamps, items and status history
- Added an actual status timeline from `statusHistory`
- Added JWT-authenticated Socket.IO connection
- Subscribes with `order.subscribe` and unsubscribes with `order.unsubscribe`
- Handles `order.status`, `rider.location`, and `order.eta`
- Added connection, reconnecting and API-fallback states
- Displays only received rider coordinates and ETA fields; no map or invented location
- Added listener, reconnect and disconnect cleanup

## Prompt 5 verification
- `npm run build`: passed
- Vite transformed 75 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/checkout`, `/customer/orders/123`,
  `/restaurants/1`, and `/rider/offers`
- Initial order details, status timeline and live tracking UI use backend response fields
- No live map, fake rider details or fabricated ETA values are rendered

## Prompt 6 — Customer profile and AI support
- Added real `GET /customers/me` profile loading
- Added `POST /customers/me` profile creation for missing profiles
- Added `PATCH /customers/me` profile updates
- Added name, default address and paired latitude/longitude fields
- Handles missing profile 404 as a creation state
- Added coordinate pairing and range validation
- Added chat-style support interface
- Sends optional `orderId` and required `question` to `POST /support/ask`
- Displays actual backend `answer`, `orderId`, `provider`, and `toolCalls`
- Added loading, validation and API error states
- No API keys or fake AI responses are present in frontend code

## Prompt 6 verification
- `npm run build`: passed
- Vite transformed 77 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/customer/profile`,
  `/customer/support`, `/customer/orders/123`, and `/checkout`
- Profile creation and update states reflect backend 200/201/404 behavior
- Support messages display only actual backend response fields

## Prompt 7 — Restaurant dashboard
- Added owner restaurant profile view/create/edit flows using `/restaurants/mine` and `/restaurants`
- Added restaurant open/closed control through `PATCH /restaurants/:restaurantId`
- Added menu list loading through `/restaurants/:restaurantId/menu-items`
- Added menu item create, edit and delete flows
- Added availability toggle for menu items
- Added delete confirmation and backend reference-error handling
- Added restaurant coordinates and phone/address validation
- Documented that restaurant incoming-order listing is not implemented because no confirmed endpoint exists

## Prompt 7 verification
- `npm run build`: passed
- Vite transformed 79 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/restaurant/profile`,
  `/restaurant/menu`, `/restaurant`, and `/customer/profile`
- Restaurant profile and menu CRUD pages use only the documented owner endpoints
- Incoming-order UI was not created because the backend has no confirmed restaurant incoming-orders listing endpoint

## Prompt 8 — Rider dashboard
- Added rider profile view/create/edit flows using `/riders/me`
- Added availability control using exactly one `availabilityStatus` field
- Added active offer polling using `/riders/:id/offers`
- Added accept and reject offer actions
- Added expired/conflict/loading/API error handling
- Added browser geolocation permission flow for `POST /riders/:id/location`
- Added current-workload and capacity display from backend rider profile fields
- Did not add earnings, completed-delivery statistics or historical delivery data

## Prompt 8 verification
- `npm run build`: passed
- Vite transformed 81 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/rider/profile`, `/rider/offers`,
  `/rider`, and `/restaurant/menu`
- Rider profile, availability, offers and explicit browser geolocation flows use confirmed endpoints
- No fake rider earnings or delivery-history data was added

## Prompt 9 — Admin tools and payment status
- Added ADMIN-only operational delay classification interface
- Uses `GET /operations/orders/:orderId/delay-classification`
- Displays category, confidence, explanation and supporting evidence
- Added payment status lookup using `GET /payments/order/:orderId`
- Displays all actual backend payment fields
- Restricted payment display to authorized backend actors
- Added loading, validation and permission error handling
- Did not call `/payments/webhook` or create browser payment checkout/gateway UI

## Prompt 9 verification
- `npm run build`: passed
- Vite transformed 83 modules
- Production CSS and JavaScript bundles generated
- Preview smoke checks returned HTTP 200 for `/admin`, `/customer/payment`,
  `/customer/orders/123`, and `/rider/offers`
- Admin classification and payment status pages use confirmed GET endpoints
- No webhook calls or fake payment initiation UI were added

## Prompt 10 — Final frontend integration audit
- Audited all frontend API calls against the documented backend routes
- Confirmed API base and Socket.IO environment variables
- Confirmed JWT bearer handling and protected role routing
- Confirmed no frontend secrets, payment webhook calls or fake checkout endpoints
- Confirmed no fake order, menu, payment or rider data is rendered as backend data
- Added centralized handling for 401 responses through session clearing
- Confirmed mobile sidebar, footer, loading, error and empty states
- Updated frontend README and `.env.example`
- No frontend test runner or lint configuration is configured

## Backend API gaps
- Customer order-history list endpoint
- Restaurant incoming-order list endpoint
- Browser payment initiation endpoint
- Restaurant/rider/admin historical or aggregate dashboards not explicitly documented
- Rider active-assignment list beyond the active-offer endpoint
- Admin order list

## Prompt 10 verification
- `npm run build`: passed
- Vite transformed 83 modules
- Production CSS and JavaScript bundles generated
- Preview route smoke checks returned HTTP 200 for public, auth, Customer,
  Restaurant, Rider, Admin and unknown routes
- No frontend test runner or lint configuration exists
- Existing frontend tests: none

## Restaurant visibility and customer overview
- Confirmed public restaurant visibility requires a restaurant owner with `ACTIVE` status
  and a restaurant with `isOpen: true`.
- Added explicit PENDING-owner visibility guidance to the restaurant profile screen.
- Added Customer Overview with real profile data, latest identifiable order status,
  restaurant navigation and preview data from public restaurant listings.
- No customer order-history endpoint was invented.
- No fake restaurant or order data is inserted or displayed.
- Existing frontend lint: none configured
