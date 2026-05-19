# Loads, Auctions and Forwarding

Stage 24 implements `loads` as a dedicated sibling runtime node for marketplace load hiring and forwarding workflows. It owns marketplace load orders, partner organizations, available transport offers, carrier responses, watched orders and forwarding selection plans.

`loads` is intentionally not a TMS extension table. It stays separate from `tms` and crosses into `tms` only through a narrow conversion seam that creates an internal operational order.

## Ownership

- `apps/api/src/loads/*` owns marketplace `LoadOrder` records, `LoadOrderPoint` rows, partner network records, transport supply offers, carrier responses, watch rows and forwarding selection plans.
- `apps/api/src/tms/*` remains the owner of internal operational orders, order points, assignments, state machine, comments and history.
- `apps/api/src/master-data/*` remains the owner of counterparties. `loads` can optionally link a `PartnerOrganization` to a `counterpartyId`, but does not take counterparty ownership.
- `apps/api/src/core/*` remains the owner of auth, RBAC, sessions, audit and permission enforcement.
- `apps/web` already exposes a separate loads workspace. Stage 24 still does not mean the TMS registry should absorb marketplace UX.

## Runtime Node

```text
apps/api/src/loads
├── types.ts    # public DTOs, statuses and input contracts
├── store.ts    # LoadsStore lifecycle, selection and conversion logic
└── routes.ts   # /api/v1/loads HTTP boundary
```

Parent wiring:

- `apps/api/src/routes.ts` exposes Stage 24 API version and delegates `/api/v1/loads/*` traffic to `routeLoads`.
- `packages/shared/src/contracts.ts` exposes the permission family `loads.read`, `loads.manage`, `loads.auctions`, `loads.forwarding`.
- `apps/api/src/core/policy.ts` includes the same permission family in role policy bundles.
- `apps/api/src/runtime/local-state.ts` snapshots `loads` maps and `orderSequence` into the shared local runtime snapshot.
- `apps/api/test/loads.test.ts` covers both store behavior and HTTP route flow.

## Permission Family

| Permission | Scope |
|---|---|
| `loads.read` | Read order lists/details, partner list, offer list, responses, watched-order summaries and selection plans |
| `loads.manage` | Create load orders, partner organizations, transport offers, carrier responses and watch rows |
| `loads.auctions` | Select a winning response, create a selection plan and choose a plan candidate |
| `loads.forwarding` | Convert a marketplace load order into an internal TMS order |

## Runtime API

```text
GET    /api/v1/loads/orders
POST   /api/v1/loads/orders
GET    /api/v1/loads/orders/:orderId
POST   /api/v1/loads/orders/:orderId/watch
GET    /api/v1/loads/watched-orders
GET    /api/v1/loads/orders/:orderId/responses
POST   /api/v1/loads/orders/:orderId/responses
POST   /api/v1/loads/orders/:orderId/select-response/:responseId
GET    /api/v1/loads/orders/:orderId/selection-plans
POST   /api/v1/loads/orders/:orderId/selection-plans
POST   /api/v1/loads/selection-plans/:planId/select
POST   /api/v1/loads/orders/:orderId/convert
GET    /api/v1/loads/partners
POST   /api/v1/loads/partners
GET    /api/v1/loads/offers
POST   /api/v1/loads/offers
```

## Main Types

Core public types live in `apps/api/src/loads/types.ts`:

- `LoadOrder`
  - marketplace-facing order with its own `number`, `source`, `contour`, `priceMode`, cargo snapshot and conversion references such as `selectedResponseId`, `selectedOfferId`, `selectedPartnerOrganizationId` and `convertedOrderId`;
- `LoadOrderPoint`
  - load-owned points that stay separate from `tms` points until conversion;
- `PartnerOrganization`
  - forwarding/marketplace partner view with optional `counterpartyId` link into `master-data`;
- `AvailableTransportOffer`
  - external transport supply owned by the loads contour, not by TMS assignments;
- `CarrierResponse`
  - carrier reaction to a specific load order, optionally linked to both a partner and an available transport offer;
- `WatchedLoadOrder`
  - per-user watch row for follow-up and shortlist work;
- `ForwardingSelectionPlan`
  - loads-owned shortlist and hiring decision artifact built from responses and available offers.

Important enum families:

- `LoadOrder.status`: `draft`, `searching_transport`, `responses_received`, `carrier_selected`, `converted`, `cancelled`
- `LoadOrder.priceMode`: `fixed`, `auction`, `price_offer`
- `LoadOrder.contour`: `private_network`, `public_marketplace`
- `CarrierResponse.kind`: `response`, `auction_bid`, `price_offer`
- `CarrierResponse.status`: `new`, `shortlisted`, `winner`, `rejected`, `withdrawn`
- `AvailableTransportOffer.status`: `available`, `reserved`, `assigned`, `withdrawn`
- `ForwardingSelectionPlan.status`: `draft`, `selected`, `converted`, `cancelled`

These are intentionally distinct from the TMS order state machine.

## Core Flows

### Load Orders

`LoadsStore.createOrder` creates a marketplace load order with these invariants:

- `title` is required;
- the order must have at least one `loading` point and one `unloading` point;
- the order number must be unique inside the organization;
- the runtime starts the order in the marketplace lifecycle, not in TMS lifecycle;
- for `priceMode=auction`, an `auctionStepAmount` is derived when the caller does not provide one.

The stored points remain inside `loads.points`; they do not become TMS order points before conversion.

### Partner Organizations and Transport Offers

`PartnerOrganization` is a loads-owned partner network record. It may mirror or reference a `master-data` counterparty, but it is still a forwarding contour entity with its own contour, status, rating and invite metadata.

`AvailableTransportOffer` is a supply-side availability record. It belongs to the loads hiring flow and can exist without any TMS order assignment.

### Responses, Auctions and Watches

`LoadsStore.createResponse` creates a response for a specific marketplace order:

- it can be linked to a `partnerOrganizationId`, an `availableTransportOfferId`, or both;
- when the response uses an available transport offer, that offer moves from `available` to `reserved`;
- when the first response appears, the load order moves from `searching_transport` to `responses_received`.

`LoadsStore.selectResponse` performs winner selection:

- all sibling responses for the same order are marked `rejected` unless already `withdrawn`;
- the chosen response becomes `winner`;
- the order stores the selected response/offer/partner references and moves to `carrier_selected`;
- the linked offer, if any, moves to `assigned`.

`LoadsStore.watchOrder` is user-scoped. The same `organization + order + user` tuple is updated in place instead of creating duplicate watch rows.

### Forwarding Selection Plans

`LoadsStore.createSelectionPlan` builds a shortlist from two candidate families:

- current carrier responses for the order;
- currently available transport offers filtered by loading/unloading city.

Each `ForwardingSelectionCandidate` stores:

- candidate type: `response` or `offer`;
- price and currency;
- partner rating;
- tracking availability;
- human-readable transport label;
- computed score and reasons.

`LoadsStore.selectPlanCandidate` marks the chosen candidate on the plan and updates the order:

- choosing a `response` candidate delegates to the same winner-selection logic as `selectResponse`;
- choosing an `offer` candidate marks the offer as `assigned` and stores `selectedOfferId` on the order;
- the plan stays a loads-owned decision artifact, not a TMS order.

### Narrow Conversion Seam to TMS

`LoadsStore.convertOrder` is the only runtime bridge from Stage 24 marketplace flow into Stage 4 TMS flow.

Conversion rules:

- the load order cannot be converted twice;
- conversion requires a selected response, a selected offer or a selected selection plan;
- `loads` passes a narrow `CreateOrderInput` into `TmsStore.createOrder`.

The seam translates only published operational fields:

- internal order number override;
- `source="api"`;
- `customerId` from `cargoOwnerId`;
- `responsibleUserId`;
- planned dates;
- hired price and currency;
- cargo snapshot;
- point list.

After conversion:

- the loads order stores `convertedOrderId` and moves to `converted`;
- the selected plan, if present, stores `internalOrderId`, `convertedAt` and status `converted`;
- the internal order continues under TMS ownership and TMS status rules.

There is no reverse shared lifecycle, no shared state machine and no attempt to fold marketplace artifacts into TMS history/comments/assignments.

## Runtime Snapshot

Stage 19 local runtime snapshot support now covers `loads` through `apps/api/src/runtime/local-state.ts`.

When `CARGORUN_RUNTIME_SNAPSHOT_MODE=file`, the shared `runtime-state.json` checkpoint stores:

- `orders`;
- `points`;
- `partnerOrganizations`;
- `transportOffers`;
- `responses`;
- `watches`;
- `selectionPlans`;
- `orderSequence`.

This keeps the local Stage 24 marketplace subtree restart-safe without changing the target architecture where durable persistence should move into PostgreSQL and related infrastructure.

## Web Boundary

Stage 24 runtime does not imply a merged web registry.

The loads contour now exists in web as its own workspace with its own navigation and list/detail flows for:

- marketplace orders;
- responses and auctions;
- partner network;
- available transport;
- forwarding shortlist and conversion actions.

The current TMS web registry does not become the owner or primary UI shell for marketplace lifecycle. `loads` remains a sibling contour, not an extra tab inside the `/orders` workspace.

## Invariants

- Marketplace order, carrier response, available transport offer, selection plan and internal TMS order remain distinct types with distinct ownership.
- All loads entities are organization-scoped; watched orders are also user-scoped.
- Selection and auction logic stays inside `loads`; execution lifecycle stays inside `tms`.
- Conversion is narrow and one-way, guarded by `convertedOrderId`.
- Loads points are separate from TMS points until conversion.
- `PartnerOrganization` may reference a counterparty but does not replace `master-data` ownership.
- Selection plans are derived decision objects and must not become a hidden source of truth for TMS execution.
- Runtime snapshot support improves local survivability but does not change domain ownership.

## Current Status

- Runtime `types.ts`, `store.ts` and `routes.ts` are implemented under `apps/api/src/loads`.
- Stage 24 API version is published through `/api/v1/version`.
- Local runtime snapshot already includes the loads subtree.
- Test coverage lives in `apps/api/test/loads.test.ts`.
- `apps/web/public` includes a separate loads contour with marketplace orders, partner/offer management, watched loads, carrier responses, shortlist selection and conversion into TMS.
