# Tracking Industrial Integrations

Stage 13 implements the industrial monitoring layer on top of Stage 6 telemetry ingest. The runtime keeps the Stage 6 ingest contract and adds provider connections, Wialon sandbox adapter, sensor mirror, tracker logs, connection status, parsed EGTS payloads and mobile fallback.

## Ownership

- `apps/api/src/tracking/types.ts` owns public contracts for `MonitoringProviderConnection`, `TrackerSensor`, `TrackerLog`, `ProviderPullResult`, `VehicleConnectionStatus` and `IndustrialMonitoringAdapter`.
- `apps/api/src/tracking/adapters.ts` owns provider adapters. The first industrial provider is `WialonMonitoringAdapter`.
- `apps/api/src/tracking/store.ts` remains the owner of trackers, provider connections, provider pulls, sensor mirror, tracker logs, vehicle connection status, EGTS parsing and fallback orchestration.
- `apps/api/src/tracking/routes.ts` owns HTTP endpoints and permission checks.
- `apps/api/src/master-data` remains the owner of vehicles. Tracking may connect only existing vehicles to provider trackers.
- `apps/api/src/mobile-driver` remains the owner of mobile login and `/api/v1/mobile/driver/location`. Tracking may use already ingested mobile telemetry as a fallback source only.

## Stage 6 To Stage 13 Boundary

Stage 6 already implements:

- tracker creation and vehicle binding;
- generic telemetry ingest;
- mobile telemetry ingest;
- mock monitoring pull;
- diagnostics and raw/normalized telemetry storage;
- EGTS relay stub.

Stage 13 implements:

- tenant-scoped provider connections with Wialon login/password authentication;
- vehicle to provider connection binding by `externalTrackerId`;
- provider connection testing;
- industrial sensor pull and sensor mirror per tracker;
- industrial track pull with provider logs and fallback logic;
- derived vehicle connection status;
- EGTS relay parsing into normalized telemetry.

## Provider Connections

The first industrial provider contract is Wialon with login/password authentication. Passwords are accepted on write, converted to `credentialsRef`, and never returned in list/read responses.

`MonitoringProviderConnection` target fields:

- `provider`: starts with `wialon`.
- `name`: tenant-visible label.
- `baseUrl`: optional explicit Wialon host.
- `username`: Wialon login.
- `credentialsRef`: secret reference created from the submitted password.
- `status`: `draft | active | error | disabled`.
- `lastCheckedAt`, `lastSuccessfulPullAt`, `lastError`: operational status fields.

API:

- `GET /api/v1/tracking/provider-connections`
- `POST /api/v1/tracking/provider-connections`
- `POST /api/v1/tracking/provider-connections/:connectionId/test`

Create request:

```json
{
  "provider": "wialon",
  "name": "Wialon North Fleet",
  "baseUrl": "https://hst-api.wialon.com",
  "username": "dispatcher@example",
  "password": "secret",
  "status": "active"
}
```

`POST .../test` returns `ProviderConnectionTestResult` and updates `lastCheckedAt`, `status`, and `lastError`.

## Vehicle Connect-Provider

Industrial monitoring extends the existing tracker-to-vehicle bind. The runtime connection flow is:

1. Create provider connection.
2. Connect a vehicle to the provider with `externalTrackerId`.
3. Tracking creates the tracker if it does not exist, sets `tracker.providerConnectionId`, and binds it to the vehicle.

API:

- `POST /api/v1/tracking/vehicles/:vehicleId/connect-provider`

Request:

```json
{
  "providerConnectionId": "mpc_456",
  "externalTrackerId": "wialon-veh-001",
  "label": "Wialon vehicle 001"
}
```

Rules:

- the provider connection must belong to the same organization and be `active` or `draft`;
- if the tracker already exists, its provider must match the connection provider;
- one active tracker can be bound to one vehicle in the current tracking store;
- the operation does not create a new vehicle.

## Provider Test, Sensors, Pull

Stage 13 keeps provider operations inside the `tracking` node.

API:

- `POST /api/v1/tracking/provider-connections/:connectionId/test`
- `POST /api/v1/tracking/provider-connections/:connectionId/sensors`
- `POST /api/v1/tracking/provider-connections/:connectionId/pull`

Both `sensors` and `pull` accept `trackerId`, `vehicleId`, or `externalTrackerId` in the request body. `pull` also accepts `from`, `to`, `empty`, and sandbox `fail` flags for verification scenarios.

`.../sensors` uses `IndustrialMonitoringAdapter.fetchSensors`, upserts `TrackerSensor` rows for the tracker, and writes a `TrackerLog` with `type = sensor_sync`.

`.../pull` uses `IndustrialMonitoringAdapter.fetchTrack` and returns `ProviderPullResult`:

- `pulled`, `accepted`, `duplicates`;
- `trackerId`, `vehicleId`, `providerConnectionId`;
- `fallbackUsed` and optional `fallbackPoint`;
- `errorCode`, `errorMessage` on provider failure;
- detailed `results` with ingest outcomes.

Each successful pull updates:

- `tracker.lastProviderPullAt`;
- provider connection `lastSuccessfulPullAt`;
- tracker `lastSeenAt` when a valid point was normalized.

Each failed or empty pull writes both:

- `TrackingDiagnosticEvent` with `type = provider_failure` or `mobile_fallback_used`;
- `TrackerLog` with `type = pull` or `fallback`.

## Tracker Sensors And Logs

Read API:

- `GET /api/v1/tracking/trackers/:trackerId/sensors`
- `GET /api/v1/tracking/trackers/:trackerId/logs`

`TrackerSensor` mirrors the latest provider-visible sensor state per tracker:

- `externalId`, `name`, `type`, `unit`;
- `status`;
- `lastValue`, `lastCapturedAt`.

`TrackerLog` is the operational journal for provider orchestration and differs from `tracking/diagnostics`:

- logs answer "what the integration layer did";
- diagnostics answer "what went wrong or became risky for operations".

Log types:

- `connection`
- `pull`
- `sensor_sync`
- `egts_relay`
- `fallback`
- `ingest`

## Vehicle Connection Status

Read API:

- `GET /api/v1/tracking/vehicles/:vehicleId/connection-status`

The route returns `VehicleConnectionStatus` derived from tracker binding, provider connection state, provider points, mobile points and diagnostics.

Status rules:

- `not_configured`: vehicle has no bound tracker and no fallback mobile point.
- `connected`: provider telemetry exists and the provider connection is not in error.
- `mobile_fallback`: provider failed or provider telemetry is absent, but mobile telemetry exists.
- `degraded`: provider connection exists and reports an error without mobile fallback.
- `offline`: tracker is configured, but neither provider nor mobile coordinates are available.

The response also exposes:

- `lastSeenAt`
- `lastProviderPointAt`
- `lastMobilePointAt`
- `sensorCount`
- `diagnosticsCount`
- `message`

## EGTS Relay Parsing

Stage 6 stores EGTS relay frames as a stub through:

- `POST /api/v1/tracking/egts/relay`

Stage 13 keeps the same ingress route and upgrades its behavior:

- supported EGTS position frames are parsed into normalized telemetry;
- successful parse changes `EgtsRelayFrame.status` from `queued_stub` to `parsed`;
- parsed frames may store `telemetryPointId`;
- each parse attempt writes a `TrackerLog` with `type = egts_relay`;
- malformed or unsupported payloads remain visible through diagnostics instead of being dropped silently.

This preserves the external relay ingress while moving parsing and normalization into the `tracking` subtree.

## Mobile Fallback On Provider Failure

Fallback uses telemetry that already entered Tracking through `POST /api/v1/tracking/mobile` or the mobile-driver flow. No new mobile API is introduced for Stage 13.

Fallback flow:

1. Provider pull or EGTS parse attempts to produce normalized provider data.
2. If the provider call fails or returns no points, Tracking searches the latest acceptable mobile telemetry point for the same vehicle.
3. If a fresh mobile point exists, `ProviderPullResult.fallbackUsed` becomes `true`, `fallbackPoint` is returned, a `mobile_fallback_used` diagnostic is written, and vehicle status becomes `mobile_fallback`.
4. If no fallback point exists, the vehicle becomes `degraded` or `offline` depending on recency and diagnostics.

Fallback is additive:

- it does not overwrite provider raw payloads;
- it does not rewrite provider source to `mobile`;
- it keeps the failure visible through logs and diagnostics.

## Permissions

- `tracking.read`: sensors, logs, vehicle connection status, diagnostics.
- `tracking.manage`: provider connections, vehicle connect-provider.
- `tracking.ingest`: provider pulls and EGTS relay ingest/parse.

## Persistence Scope

Migration `0015_tracking_industrial_integrations.sql` records the persistence model:

- new `monitoring_provider_connections`;
- new `tracker_sensors`;
- new `tracker_logs`;
- `provider_connection_id` and `last_provider_pull_at` on `trackers`;
- `sensors` on normalized telemetry storage;
- `telemetry_point_id` on `egts_relay_frames`.

## Invariants

- Provider connection, tracker, vehicle, sensor and log rows remain tenant-scoped.
- Passwords are write-only and leave the API surface as `credentialsRef` only.
- Tracking remains the only owner of provider pulls, fallback decisions and EGTS parsing.
- Mobile fallback never hides provider failure.
- Master-data still owns vehicles; tracking only links existing nodes together.
