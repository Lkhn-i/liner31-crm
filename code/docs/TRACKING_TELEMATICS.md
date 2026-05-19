# Tracking And Telematics

Stage 6 adds the first factual-coordinate layer for the platform.

## Ownership

- `apps/api/src/tracking/types.ts` owns public tracking contracts.
- `apps/api/src/tracking/store.ts` owns trackers, raw telemetry, normalized telemetry, diagnostic events and EGTS relay stubs.
- `apps/api/src/tracking/adapters.ts` owns the mock `MonitoringAdapter`.
- `apps/api/src/tracking/routes.ts` owns HTTP endpoints and permission checks.
- `apps/api/src/master-data` remains the owner of vehicles. Tracking binds a tracker to a vehicle by calling `MasterDataStore.updateVehicle`.
- `apps/api/src/tms` remains the owner of orders and assignments. Tracking uses assignment data to query a track by order.

## API

- `GET /api/v1/tracking/trackers`
- `POST /api/v1/tracking/trackers`
- `POST /api/v1/tracking/trackers/:trackerId/bind`
- `POST /api/v1/tracking/mobile`
- `POST /api/v1/tracking/ingest`
- `POST /api/v1/tracking/monitoring/mock-pull`
- `POST /api/v1/tracking/egts/relay`
- `GET /api/v1/tracking/vehicles/:vehicleId/track?from=...&to=...`
- `GET /api/v1/tracking/orders/:orderId/track?from=...&to=...`
- `GET /api/v1/tracking/diagnostics`

## Permissions

- `tracking.read`: read trackers, tracks and diagnostics.
- `tracking.ingest`: ingest mobile, tracker, monitoring adapter and relay coordinates.
- `tracking.manage`: create and bind trackers.

## Raw And Normalized Telemetry

Each ingest request creates a `TelemetryRawRecord`. Valid non-duplicate points also create a `TelemetryPoint`.

Duplicate detection is based on an organization-scoped dedupe key. Repeated points become raw records with `status = duplicate`, but they do not create another normalized point.

Stage 23 mobile hardening keeps that rule: offline replay and retry from driver/logist surfaces must preserve replay-safe keys so Tracking stays the only owner of telemetry dedupe.

## Sources

Every normalized point includes an explicit source:

- `mobile`
- `tracker`
- `egts`
- `monitoring_adapter`
- `relay`

## Diagnostics

Tracking diagnostics are created for:

- ingest errors;
- duplicate packets;
- missing data for a vehicle/order query;
- empty monitoring adapter pulls;
- EGTS relay stub receipt.

## Stage 23 Mobile Product Line

- `mobile-driver` remains the write path for `source = mobile` telemetry.
- `mobile-logist` and `mobile-manager` are read-model consumers of order tracks, vehicle tracks, diagnostics and provider health; they do not own telemetry state.
- Device context, `capturedAt` and dedupe keys are part of the telemetry contract for mobile replay, not optional presentation metadata.
- Incident/risk interpretation for mobile UIs belongs to `execution-control`, not Tracking itself.

## MonitoringAdapter

`MockMonitoringAdapter` is the pilot implementation. It returns deterministic points for a bound tracker and can intentionally return no data to test diagnostics.

The adapter interface is intentionally narrow:

```ts
fetchTrack({ tracker, vehicleId, from, to, empty })
```

External providers can replace it later without changing TMS or master-data.

## EGTS/Relay Skeleton

`POST /api/v1/tracking/egts/relay` stores an EGTS relay frame with `status = queued_stub` and records a diagnostic event. Actual binary EGTS decoding belongs to a later integration stage.

## Stage 13 Extension

Stage 6 remains the baseline ingest layer. Industrial monitoring provider work is implemented in Stage 13 and documented in [Tracking Industrial Integrations](TRACKING_INDUSTRIAL_INTEGRATIONS.md).

The Stage 13 runtime contract is reflected in tracking types/adapters:

- `MonitoringProviderConnection`
- `TrackerSensor`
- `TrackerLog`
- `ProviderPullResult`
- `VehicleConnectionStatus`
- `IndustrialMonitoringAdapter`
- `WialonMonitoringAdapter`

Stage 13 adds provider connections, vehicle connect-provider flow, industrial sensor/pull endpoints, tracker logs, vehicle connection status, EGTS parsing and mobile fallback rules without changing the ownership boundary between tracking, master-data, TMS and mobile-driver.
