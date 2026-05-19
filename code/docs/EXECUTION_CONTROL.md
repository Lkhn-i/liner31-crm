# Execution Control

Stage 7 adds plan-fact control on top of the order route and factual telemetry.

## Ownership

- `apps/api/src/execution-control/types.ts` owns execution events, incidents, ETA and evaluation contracts.
- `apps/api/src/execution-control/store.ts` owns in-memory plan-fact evaluation, geofence state, incident lifecycle and ETA history.
- `apps/api/src/execution-control/routes.ts` owns HTTP routes and permission checks.
- `routing` remains the owner of planned route versions and order point geofences.
- `tracking` remains the owner of telemetry ingestion and track queries.
- `tms` remains the owner of order points. Execution control updates arrival/departure through `TmsStore.updatePoint`.

## API

- `POST /api/v1/execution/orders/:orderId/evaluate`
- `GET /api/v1/execution/orders/:orderId/summary`
- `GET /api/v1/execution/orders/:orderId/events`
- `GET /api/v1/execution/orders/:orderId/eta-history`
- `GET /api/v1/execution/incidents?orderId=...&status=open`
- `POST /api/v1/execution/incidents/:incidentId/close`

## Permissions

- `execution.read`: read events, incidents, ETA and summaries.
- `execution.manage`: evaluate an order and close incidents.

## Evaluation Rules

The evaluator reads the order track, route geofences and route geometry, then applies these rules:

- Geofence hit: if a telemetry point is inside a route-derived geofence, create `geofence_entered` and mark the order point as `arrived_auto`.
- Geofence exit: when the vehicle leaves an already entered geofence, create `geofence_exited` and set departure time.
- Route deviation: if the latest telemetry point is farther than the threshold from route geometry, open a `route_deviation` incident.
- Long stop: if the latest points remain within the stop radius longer than the threshold, open a `long_stop` incident.
- Missing coordinates: if the order has no track in the requested period or latest point is stale, open `missing_coordinates`.
- ETA: calculate a basic straight-line ETA to the next unarrived point and append an `EtaSnapshot`.
- Late risk: if ETA is later than the planned arrival window, open `late_risk`.

## Incident Lifecycle

Incidents are de-duplicated while open by organization, order and type. The logistician can close an incident with a reason. Closing creates an `incident_closed` event.

## Notifications

When a new incident opens, the store creates internal notifications for organization admins, logisticians and senior logisticians.

## Stage 23 Mobile Product Line

- `mobile-logist` should consume `summary`, `events`, `eta-history` and `incidents` as its primary at-risk-trip read model.
- Quick actions from mobile logist must still call published execution endpoints; the mobile surface does not own a second incident lifecycle.
- `mobile-manager` should stay read-mostly and consume aggregated execution risk through reports/digests, with drill-down back into execution summaries for critical trips.
- Incident ownership remains inside `execution-control` even when alerts are rendered through mobile inbox and push.

## Current Limits

- Route deviation uses nearest route geometry vertex, not full segment projection.
- ETA uses straight-line distance and an average-speed threshold.
- Geofence state is in-memory for stage 7; migration includes the target persistent table for production.
