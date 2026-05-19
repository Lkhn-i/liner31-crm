# Planning Advanced

Stage 16 introduces a dedicated `planning` node for forward-looking fleet planning. The current runtime implementation is an in-memory MVP with HTTP routes, shared permissions, web-shell controls and focused tests; the SQL section fixes the richer PostgreSQL target model for persistence.

## Ownership

- `planning` owns city boards, vehicle boards, board revisions, realtime board events and board-row snapshots.
- `planning` owns service windows, shift handovers, aggregated vehicle availability blocks and vehicle planning comments.
- `planning` owns next-trip recommendations and the manual accept/reject decision log.
- `tms` remains the owner of orders and order assignments.
- `master-data` remains the owner of vehicles, trailers and drivers.
- `execution-control` remains the owner of ETA, factual arrival/departure and incident signals that planning reads as inputs.

## Runtime Implementation

Runtime files:

- `apps/api/src/planning/types.ts`
- `apps/api/src/planning/store.ts`
- `apps/api/src/planning/routes.ts`
- `apps/api/test/planning.test.ts`
- `apps/web/public/index.html`
- `apps/web/public/app.js`

Permissions:

- `planning.read` - board, availability, comments, events and recommendation reads.
- `planning.manage` - service windows, shift handovers and vehicle comments.
- `planning.recommend` - recommendation generation and manual accept/reject.

## Board Views

Planning exposes read surfaces built on the same domain data:

- City board: groups vehicles by predicted city presence and highlights free/busy/blocked counts.
- Vehicle board rows: show current trip, next trip, service/handover windows, comments count, recommendation count and blockers.

Each board snapshot is append-only through `planning_board_revisions`, while `planning_board_rows` stores per-vehicle snapshot rows for that revision.

The in-memory MVP returns the same board in one response:

```text
GET /api/v1/planning/board?from&to&city
```

## Availability Model

Vehicle availability is not a single flag. The target model merges several interval sources into `planning_availability_blocks`:

- active or upcoming `order_assignments`;
- `planning_service_windows`;
- `planning_shift_handovers`;
- manual dispatcher blocks and recommendation holds.

The board must always show the reason of unavailability, not only the status.

## Service Windows And Shift Handovers

- `planning_service_windows` stores scheduled maintenance, repair and other service intervals that make a vehicle unavailable or available with warning.
- `planning_shift_handovers` stores the operational handover interval between drivers/crews for a vehicle and can optionally reference the current order.

Both entities are tenant-scoped and have their own idempotency keys because they may be synced repeatedly from future maintenance or dispatch flows.

## Vehicle Comments

`planning_vehicle_comments` stores dispatcher/mechanic/planning notes for a vehicle. Comments may optionally reference the current board or order but remain owned by `planning` because they describe planning context rather than TMS order history.

## Realtime Revisions And Events

Realtime synchronization uses two layers:

- `planning_board_revisions` is the append-only revision log with a monotonic `revision_no` per board.
- `planning_board_events` is the publishable event journal for websocket/SignalR style fan-out.

Both layers use idempotency keys to prevent duplicate publications during retries.

The in-memory MVP exposes a monotonic organization-local revision and event journal:

```text
GET /api/v1/planning/board/updates?sinceRevision=N
GET /api/v1/planning/events?afterRevision=N
```

## Next-Trip Recommendations

`planning_next_trip_recommendations` stores explainable candidate trips for a vehicle. A recommendation contains:

- the current vehicle and optional current order;
- the proposed next order;
- score, reason summary and structured reason details;
- predicted availability city/time and deadhead estimate.

`planning_recommendation_decisions` stores the manual decision:

- `accepted`;
- `rejected` with a required human reason.

Planning may propose a trip, but it must not auto-assign it to the vehicle without a separate confirmed action.

## Runtime API

Implemented Stage 16 runtime interfaces:

```text
GET    /api/v1/planning/board?from&to&city
GET    /api/v1/planning/availability?from&to&vehicleId
GET    /api/v1/planning/events?afterRevision=N
GET    /api/v1/planning/board/updates?sinceRevision=N
GET    /api/v1/planning/service-windows?vehicleId
POST   /api/v1/planning/service-windows
POST   /api/v1/planning/service-windows/:serviceWindowId/cancel
GET    /api/v1/planning/shift-handovers?vehicleId
POST   /api/v1/planning/shift-handovers
POST   /api/v1/planning/shift-handovers/:handoverId/complete
POST   /api/v1/planning/shift-handovers/:handoverId/cancel
GET    /api/v1/planning/vehicles/:vehicleId/comments
POST   /api/v1/planning/vehicles/:vehicleId/comments
GET    /api/v1/planning/recommendations?status&orderId&vehicleId
POST   /api/v1/planning/recommendations/generate
POST   /api/v1/planning/recommendations/:recommendationId/accept
POST   /api/v1/planning/recommendations/:recommendationId/reject
```

## Target Persistence

The target PostgreSQL model lives in `db/migrations/0018_planning_advanced.sql` and adds richer persistence tables for a future DB-backed implementation:

- `planning_boards`
- `planning_board_revisions`
- `planning_board_rows`
- `planning_board_events`
- `planning_service_windows`
- `planning_shift_handovers`
- `planning_availability_blocks`
- `planning_vehicle_comments`
- `planning_next_trip_recommendations`
- `planning_recommendation_decisions`

## Invariants

- A vehicle is not considered free if any overlapping availability block marks it as `busy`, `service`, `handover` or `blocked`.
- Planning rows are derived snapshots and never replace the source orders, vehicles or execution facts they refer to.
- Revisions and realtime events are append-only; retries must be de-duplicated by idempotency key.
- Recommendations remain advisory until a user records an explicit decision.
- All planning data is tenant-scoped through `organization_id`.

## Current Status

- SQL target schema is defined.
- Module documentation and stage artifacts are defined.
- Runtime API/store/routes are implemented in the `planning` node.
- Web shell has a manual Stage 16 planning scenario.
- Focused planning API/store tests are implemented.
