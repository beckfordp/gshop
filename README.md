# gshop

The first frontend app on the Gluon platform. Walks a user through the
shopping workflow — browse catalog → cart → checkout → order status — by
calling the real backend services directly, except the opt-in checkout
prototype mock described below. Intended to be
one of potentially many frontend apps the platform hosts simultaneously
(see `../README.md`).

Scaffolded with Vite + React + TypeScript, per
[ADR 0006](../../docs/adr/0006-react-frontend-framework.md) in the `gluon`
platform repo. This repo owns its own source, its own `Dockerfile`
(not yet added — see `gluon/PLAN.md`'s local-k8s phase), and its own CI;
`gluon` itself holds only the cross-cutting docs/ADRs and the shared infra
— see [ADR 0007](../../docs/adr/0007-platform-repo-vs-hosted-workloads.md).

## Backend services

Design reference: `gluon/prototype/storefront.html` (mock data, not
reused code — see ADR 0006's Consequences). Real contracts: `gluon/docs/
system-design.md`.

| Service | Client | Status |
|---|---|---|
| catalog-service | `src/services/catalogClient.ts` | live — Catalog screen, product images; Admin Catalogue list/search/add/edit/retire (operator token) |
| cart-service | `src/services/cartClient.ts` | live — Cart screen |
| order-service | `src/services/orderClient.ts` | live — Checkout (`POST /orders`, extended with address/payment method), Order History |
| inventory-service | `src/services/inventoryClient.ts` | live — Admin screen stock table; stock record on product add |
| payment-service | `src/services/paymentClient.ts` | live — `POST /payments/methods` (US-13) |
| user-service | `src/services/userClient.ts` | live — `POST /auth/signup`, `POST /auth/login` (US-16) |
| fulfilment-service | `src/services/fulfilmentClient.ts` | live — Admin order-processing queue (US-17.7) |
| notification-service | `src/services/adminClient.ts` | live — Admin console email history (ADM-8) |

The Admin screen's **Operations** console (`src/services/adminClient.ts`,
ADM-7/8) reads order-, inventory-, payment-, fulfilment-, notification- and
user-service: the admin order list, reservation ledger, the four
reconciliation queues (resolve with a note), per-order/per-customer email
history, operator cancel (Journey 8) and the ADM-5 expiry trigger. Writes
send the dev-only operator token (ADR 0024) — `VITE_OPERATOR_TOKEN`,
defaulting to the services' fixed local `dev-operator-token`. Customers are
the distinct `customerId`s on orders, resolved via `GET /users/{id}`; a 404
is shown as a guest checkout.

Base URLs are read from Vite env vars (`VITE_<NAME>_SERVICE_URL`, see
`src/services/env.ts`) — there's no documented local port map yet for
running every service at once, so set these in a local `.env` (gitignored)
before running against real backends.

## Checkout mock mode (dev-only)

Checkout runs against real payment-service/order-service by default. To try
the UX without backends:

```sh
VITE_CHECKOUT_MOCK=true npm run dev
```

A dev-only "Prototype scenario" control then drives the in-browser mock:
normal, some items unavailable (reports two failed lines), card declined,
service error. Cards ending `0002` also decline; `0003` reports an
unavailable item. The mock returns the same result model as the real
contract — `authorized` / `declined` / `stock_unavailable`, with no order
on failure (ADR 0018) — and never stores or logs the card number.

Prototype caveat: collecting a raw PAN in browser state is acceptable only
for the simulator. A real provider integration needs hosted fields or
provider-side tokenization.

## Auth

Signup/login runs against the real user-service by default
(`POST /auth/signup`, `POST /auth/login`; set `VITE_USER_SERVICE_URL` like the
other service URLs). For offline UX work, `VITE_AUTH_MOCK=true` switches to
the in-browser mock instead.

- A prominent banner at the top of Checkout offers **Sign in** and **Create
  account**; auth opens as a modal dialog over the form (full-screen sheet on
  mobile; Esc/backdrop close, focus trapped and returned to the trigger).
- Order History shows a large identity header and a User/Anonymous badge on
  every card (mock-user join); anonymous orders show a short id.
- A signed-in user's shipping/billing address (and the "same as shipping"
  choice) is saved after a successful checkout and prefilled next time
  (`gshop:savedAddress:<userId>`); card details are never saved.
- Accounts and the fake session live in `localStorage` (`gshop:mockUsers`,
  `gshop:authSession`); the password is stored only as a SHA-256 hash and
  nothing leaves the browser.
- When signed in, the `userId` becomes the order's `customerId` and Order
  History reads that user's orders; signed out keeps the anonymous id. A
  per-browser identity registry powers the User/Anonymous badges.
- Sign up, wrong password, duplicate email, field validation and sign out are
  all reachable by hand for review.

The mock remains available only via `VITE_AUTH_MOCK=true`.

## Fulfilment (operator queue)

Admin → **Open order processing** lists the real fulfilment-service queue
(tasks appear when an order's payment is authorized) and drives its operator
API:

- Start picking → Mark packed → Dispatch (tracking number + carrier
  required) or Report problem (reason required); server errors surface in the
  banner. **Refresh** refetches the list.
- Cards show the shipping-address snapshot, items, computed total and state:
  Pending → Picking → Packed → Dispatched, or Dispatch failed with a reason.
  The API carries no customer identity, so the ship-to address replaces the
  old prototype's customer line.
- Order History shows the real `Dispatched` / `Dispatch failed` / `Confirmed` /
  `Payment failed` statuses from order-service (US-17.6/18.5, US-19.5).
- **Auto-drive** (demo): the toolbar toggle advances the oldest non-terminal
  task one step every ~3 s via the real endpoints — Pending → Picking →
  Packed → Dispatched — with a ~25% simulated warehouse failure so the
  Dispatch failed path also appears. Manual forms pause it; any error turns it
  off.

## Admin operations console (ADM-7/8)

Admin's top section is the real-wired **Operations** console (it replaced
the ADM-0 mock prototype). Everything it shows comes from the cluster;
cancellations and expiry fan out asynchronously over Kafka, so **Refresh**
re-reads each service as it catches up.

- **Orders**: the admin order list (`GET /admin/orders`) and the
  reconciliation queue — open flags from order, payment, fulfilment and
  inventory, each resolvable with an optional note (first resolver wins).
  An order's detail shows its fulfilment task state, reservation ledger,
  reconciliation flags and emails. An `authorized` order offers **Operator
  cancel** (Journey 8, `reason: operator`) and **Expire authorization now**
  (ADM-5's payment-service trigger, which cancels via
  `PaymentAuthorizationExpired`); later statuses say why they are past
  cancelling. No bulk cancel.
- **Customers**: the distinct customers on orders, labelled by their
  user-service email (or **Guest** for an anonymous checkout's id), with
  their orders and email history (status, resolved recipient, expandable
  body).

## Product overlay (ADM-20)

On the Catalog screen, clicking a product picture opens an overlay with the
large image, name, tagline, price and long description
(`GET /catalogs/{id}`, `src/components/ProductOverlay`). It is a modal
dialog: focus starts on **Close**, Tab stays inside, and Esc, Close or a
backdrop click close it and return focus to the picture.

## Admin Catalogue (ADM-17, ADM-19)

Real catalogue management against catalog-service. Writes carry the dev
operator token (`VITE_OPERATOR_TOKEN`, ADR 0024).

- **List:** the server's `status` filter (Active default, Retired, All) and
  name/SKU search (`q`, submitted with Enter or **Search**), up to 100 rows,
  "N of TOTAL"; stock joined by SKU.
- **Add** (ADR 0032): `POST /catalogs` with name, tagline, long description,
  price and image URL/alt, then `POST /inventorys` at the initial stock. A
  catalogue failure keeps the form open with the service's message. If only
  the stock step fails, the row offers **Create stock record** (safe to
  repeat; `409` = already there); any product without stock offers it at 0.
- **Edit** reads `GET /catalogs/{id}` first (the list has no long
  description), then PATCHes the full copy; status is left unchanged.
- **Retire/Restore** re-sends the current copy with `status`
  (`src/services/catalogueEdits.ts`), since PATCH replaces the whole entry.
  Retired products leave the storefront but stay readable for past orders.

Live checks: `scripts/verify-product-stock-create.sh`,
`scripts/verify-catalogue-real-wiring.sh`.

## Product images

Pictures come from the catalogue's `imageUrl`/`imageAlt` (seeded by
catalog-service, gluon ADM-13). The Catalog screen uses each item's image;
cart, checkout and order screens look the SKU up in a per-session map
(`src/services/catalogImages.ts`, all statuses). A product without an image
shows a placeholder labelled with its name. gluon-local's Rust catalog port
doesn't send images yet, so it shows placeholders.

## Scripts

- `npm run dev` — local dev server
- `npm run build` — type-check + production build
- `npm run lint` — ESLint

## Status

Catalog, Cart, Checkout (form + confirmation), Order History, and Admin
screens are live. Order History now includes a real **Cancel order** action
for `authorized` orders (US-9.8), calling `PATCH /orders/{id}`; the Admin
operations console above is real-wired (ADM-7/8). Signup/login is a mock-backed prototype pending
user-service (see "Auth prototype" above). Checkout collects shipping/billing addresses and card
details, creates a payment method, then submits the order against the real
`POST /orders` contract: `201` → confirmation, `402` → inline decline with
the card editable, `409` → every failed line with its own Remove action,
`400`/`503`/`500` → error. Failed attempts persist no order. See
`gluon/docs/system-design.md`'s "REST contracts" and Checkout Journey 1.
