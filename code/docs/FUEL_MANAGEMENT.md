# Fuel Management

Stage 18 implements a dedicated `fuel` runtime node for route-bound fueling control. It covers stations, prices, discounts, cards, limits, fuel policies, route fuel plans, rebuilds, actual refuels, sensor snapshots, proximity push events and plan-vs-fact reports.

## Ownership

- `fuel` owns the station directory, station price snapshots and fuel-specific discount data.
- `fuel` owns fuel cards, card limits and fuel policies.
- `fuel` owns fuel plans, plan stops, rebuild revisions, actual refuels and fuel events.
- `fuel` owns sensor snapshots interpreted from tracking telemetry and report read models.
- `routing` remains the owner of route geometry and `route_versions`.
- `tms` remains the owner of orders, order points and assignments.
- `master-data` remains the owner of vehicles and drivers.
- `tracking` remains the owner of raw telemetry, trackers and tracker sensors.
- `finance` remains the owner of money ledger; Fuel creates only category `fuel` expenses through the public finance API.
- `core` remains the owner of generic notifications.

## Runtime Node

```text
apps/api/src/fuel
├── types.ts    # public DTOs and fuel domain types
├── store.ts    # FuelStore orchestration and in-memory state
└── routes.ts   # /api/v1/fuel HTTP boundary
```

Parent wiring:

- `apps/api/src/routes.ts` creates the Stage 18 API version and delegates to `routeFuel`.
- `packages/shared/src/contracts.ts` exposes `fuel.read`, `fuel.manage`, `fuel.plan`, `fuel.cards`, `fuel.reports`.
- `apps/api/src/core/policy.ts` assigns Fuel permissions to admin/logistics/accounting/manager/support roles.
- `db/seeds/0001_seed_core.sql` seeds the new permissions.

## Runtime API

```text
GET    /api/v1/fuel/stations
POST   /api/v1/fuel/stations
PATCH  /api/v1/fuel/stations/:stationId
POST   /api/v1/fuel/stations/:stationId/archive
GET    /api/v1/fuel/stations/:stationId/prices
POST   /api/v1/fuel/stations/:stationId/prices
GET    /api/v1/fuel/cards
POST   /api/v1/fuel/cards
PATCH  /api/v1/fuel/cards/:cardId
POST   /api/v1/fuel/cards/:cardId/block
POST   /api/v1/fuel/cards/:cardId/unblock
POST   /api/v1/fuel/cards/:cardId/archive
GET    /api/v1/fuel/policies
POST   /api/v1/fuel/policies
PATCH  /api/v1/fuel/policies/:policyId
POST   /api/v1/fuel/policies/:policyId/archive
GET    /api/v1/fuel/plans?orderId=...
POST   /api/v1/fuel/orders/:orderId/plans
GET    /api/v1/fuel/plans/:planId
POST   /api/v1/fuel/plans/:planId/rebuild
GET    /api/v1/fuel/plans/:planId/actual-refuels
POST   /api/v1/fuel/plans/:planId/actual-refuels
GET    /api/v1/fuel/transactions
POST   /api/v1/fuel/vehicles/:vehicleId/sensors/sync
POST   /api/v1/fuel/vehicles/:vehicleId/nearby-stations/check
GET    /api/v1/fuel/events
GET    /api/v1/fuel/reports/plan-fact
```

## Main Types

Core public types live in `apps/api/src/fuel/types.ts`:

- `FuelStation`
- `FuelPrice`
- `FuelCard`
- `FuelPolicy`
- `FuelPlan`
- `FuelPlanStop`
- `ActualRefuel`
- `FuelLimitEvent`
- `FuelSensorSnapshot`
- `FuelReport`

## Planning Flow

`FuelStore.planOrderFuel`:

1. Reads the order and assignment from `TmsStore`.
2. Calculates the order route through `RoutingStore.calculateOrderRoute`.
3. Selects a station with active fuel price and optional policy preference.
4. Splits planned fuel into multiple stops when the required volume exceeds the per-stop refuel limit.
5. Freezes route distance, route version, fuel consumption, reserve, planned liters, base price, discount, price id and net price into a fuel plan.
6. Stores stop-level reasoning and warnings.

The plan stores `routeVersionId`; any geometry on the plan is a cached display snapshot and routing remains the source of truth.

## Rebuild Flow

`FuelStore.rebuildPlan` creates a new plan revision using the current order route/policy inputs. The previous plan is marked `cancelled`; fact totals are carried into the new revision for local plan-fact continuity.

## Actual Refuels And Finance

`FuelStore.recordActualRefuel` stores a factual refuel from manual, fuel-card or sensor source. Each fact has `source` and `sourceTrust`, and plan-fact reports expose trusted actual liters. For every monetary fact it calls `FinanceStore.addExpense` with category `fuel`, so the order finance summary and fuel plan-fact stay aligned. Sensor-only facts update fuel liters and trust metrics without creating finance expenses.

`GET /api/v1/fuel/transactions` and `GET /api/v1/fuel/plans/:planId/actual-refuels` expose the FuelTransaction read API over recorded factual refuels.

Limit checks create `FuelLimitEvent` rows and core notifications for:

- policy max refuel exceeded;
- fuel card transaction limit exceeded;
- daily card liters exceeded;
- monthly card amount exceeded;
- actual fuel above plan by more than 10%.

## Sensors

`FuelStore.syncFuelSensors` reads public tracking points for a vehicle and extracts fuel level values from known sensor keys such as `fuelLevelLiters`, `fuel_liters` and `fuel`. It stores fuel-owned snapshots without mutating raw telemetry and is idempotent by telemetry source point.

## Proximity Push

`FuelStore.checkNearbyStations` checks vehicle coordinates against station coordinates. Nearby stations produce `near_station_push` fuel events and core notifications.

## Reports

`GET /api/v1/fuel/reports/plan-fact` returns:

- number of fuel plans;
- planned and actual liters;
- trusted actual liters and weighted source trust;
- planned and actual amount;
- liters and amount deviation;
- number of limit events;
- per-plan rows.

## Target Persistence

The target PostgreSQL model lives in `db/migrations/0020_fuel_management.sql` and adds fuel-owned tables for:

- stations;
- cards and limits;
- policies and rules;
- price and discount snapshots;
- route fuel plans and stops;
- plan rebuilds;
- sensor links/events;
- transactions and reconciliation;
- proximity alerts;
- report snapshots.

The SQL model is the persistence target for a future repository-backed FuelStore. The current skeleton remains in-memory to match earlier platform stages.

## Invariants

- Fuel uses `routing` route versions and does not recompute or own route geometry.
- Rebuild creates a new plan revision instead of mutating historical plan facts.
- Price/discount decisions are frozen at plan stop level.
- Actual refuels preserve source and trust score; only monetary facts create finance expenses.
- Fuel card limit, binding and status changes are audited through Core audit logs.
- Sensor snapshots do not overwrite raw telemetry.
- Proximity push is stored as a fuel event and generic core notification.
- Report rows are derived read models, not source-of-truth transactions.

## Tests

- `apps/api/test/fuel.test.ts`
  - plan creation from route, policy and station price;
  - actual refuel, finance expense and card-limit event;
  - sensor sync and nearby station notification;
  - rebuild and plan-fact report deviation;
- lifecycle updates and audit for fuel cards, stations and policies;
  - FuelTransaction read API and source-trust reporting;
  - HTTP route flow plus permission denial for driver.
- `apps/api/test/fuel-routes.test.ts`
  - HTTP auth, permission and validation envelopes;
  - lifecycle routes for cards, policies and stations;
  - plan/rebuild/fact/sensor/nearby/report integration.

## Current Status

- Runtime API/store/routes are implemented.
- Shared permissions, role policy and seed permissions are updated.
- Web shell has a Fuel demo surface, including transaction history lookup.
- Stage 18 SQL target schema is defined.
- Navigation and stage acceptance files are updated.
