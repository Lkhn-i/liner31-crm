# API Source Tree

Этот файл фиксирует tree-oriented карту `apps/api/src`. Используй его как навигацию перед изменением кода.

## Root Node

```text
apps/api/src
├── index.ts                # server bootstrap
├── routes.ts               # route composition only
├── config.ts               # config
├── health.ts               # health/readiness/metrics payloads
├── http.ts                 # HTTP helpers
├── logger.ts               # logging helper
├── telemetry.ts            # request telemetry, request-id and security counters
├── runtime                 # local runtime checkpointing for Stage 19
├── core                    # platform identity and shared platform services
├── support                 # support diagnostics, audit explorer and backup checks
├── admin-platform          # entitlements, dynamic forms, service users and platform billing
├── communications          # inbox, chats, assistant digests and rule-driven tasks
├── master-data             # reference data
├── tms                     # order management
├── routing                 # geodata and route planning
├── tracking                # telemetry ingest and tracks
├── execution-control       # operational events and incidents
├── planning                # forward planning board, availability, service windows and recommendations
├── fms                     # fleet maintenance, service works, handovers and readiness
├── loads                   # marketplace orders, auctions, watched loads and forwarding selection
├── start                   # CR Start small-business onboarding, trial limits and first-day workflow
├── fuel                    # fuel stations, cards, route fuel plans, actual refuels and plan-fact reports
├── mobile-driver           # driver mobile boundary
├── mobile-logist           # logist mobile workspace boundary
├── mobile-manager          # manager mobile read-only workspace boundary
├── documents               # document boundary, EDI, originals tracking, ETRN and legal signatures
├── finance                 # first-release finance boundary
├── reports                 # management reporting boundary
└── integrations            # productized integration runtime for sync, delivery and operator monitoring
```

## Node Contracts

### Root HTTP

- Purpose: start server, set CORS, expose health/version/client contract, delegate to route modules.
- Public interface: `routeRequest(config, request, response)`.
- Dependencies: route modules, `telemetry.ts` and Stage 19 `localRuntimeStateStore` for local checkpointing.
- Invariant: no business workflow code in `routes.ts`.
- Tests: health tests plus domain route coverage through store/API tests.

### Telemetry

- Purpose: bind `x-request-id`, keep recent request logs, count per-domain HTTP/security metrics.
- Public interface: `bindRequestContext`, `attachActorContext`, `listRecentRequestLogs`, `buildTelemetryMetricsLines`, `recordSecurityEvent`.
- Dependencies: root logger and core security masking helpers only.
- Invariant: telemetry stays cross-cutting and does not become owner of domain data.
- Tests: `support-security.test.ts`, `stage-27-regression.test.ts`, `health.test.ts`.

### Runtime

- Purpose: local restart checkpointing for domain stores that do not yet have explicit repositories.
- Public interface: `LocalRuntimeStateStore`.
- Dependencies: domain store singletons only; no business workflow decisions.
- Invariant: Stage 19 runtime snapshot is a development bridge, not a new source of truth and not a replacement for domain-owned repositories.
- Tests: `runtime-local-state.test.ts`.

### Core

- Purpose: auth, users, organizations, roles, permissions, files, audit, notifications, feature flags, password reset and session recovery.
- Public interface: `CoreStore`, `CoreStorePersistence`, `FileStorage`, backward-compatible `ObjectStorage`, `requireActor`, `routeCore`.
- Dependencies: shared contracts only.
- Invariant: tenant boundary is enforced before returning organization data; Stage 19 file-backed persistence does not change ownership or permission checks; document-owned files enter through document/mobile/legal workflows rather than generic file upload; sensitive payloads are masked in audit/log output.
- Tests: `core-store.test.ts`, `support-security.test.ts`.

### Support

- Purpose: support workspace, audit explorer, backup checks, security summary and integration diagnostics.
- Public interface: `SupportStore`, `routeSupport`.
- Dependencies: `core`, `integrations`, `telemetry` and process/file-system status as read-only inputs.
- Invariant: `support` is a diagnostic aggregation node only and must not take ownership of sibling domain entities or mutate business state.
- Tests: `support-security.test.ts`, `stage-27-regression.test.ts`.

### Communications

- Purpose: communication inbox, channel matrix, chats for orders/drivers/vehicles, assistant digests and rule-driven tasks.
- Public interface: `CommunicationsStore`, `routeCommunications`.
- Dependencies: `core`, `tms`, `master-data`, `reports`, `execution-control` through published contracts and event sink.
- Invariant: deliveries and tasks remain tenant-scoped; browser/mobile/email/push routing respects user settings and quiet-hours without bypassing domain ownership.
- Tests: `communications.test.ts`.

### Admin Platform

- Purpose: organization feature modules, dynamic field schemas, service users, platform billing and aggregated admin catalog over templates/integrations/classifications.
- Public interface: `AdminPlatformStore`, `routeAdminPlatform`.
- Dependencies: `core`, `tms`, `routing`, `documents`, `integrations`, `master-data` through published contracts only.
- Invariant: `admin-platform` owns entitlement and schema policy, but does not become the source of truth for orders, documents, routing or finance ledgers.
- Tests: `admin-platform.test.ts`.

### Master Data

- Purpose: vehicles, trailers, drivers, counterparties and import/export rows.
- Public interface: `MasterDataStore`, `MasterDataStorePersistence`, `routeMasterData`.
- Dependencies: `core` Actor/security helpers.
- Invariant: archived entities cannot be assigned as active resources; Stage 19 file-backed persistence does not change tenant or assignability rules.
- Tests: `master-data.test.ts`.

### TMS

- Purpose: orders, points, assignments, lifecycle, comments, order history.
- Public interface: `TmsStore`, `TmsStorePersistence`, `routeTms`.
- Dependencies: `master-data` for assignment validation, shared order contracts and an assignment-policy seam for FMS readiness checks.
- Invariant: status changes use the state machine; terminal orders are not generally editable; assignment may be vetoed only through the published policy seam and not by direct cross-branch reach-through.
- Tests: `tms.test.ts`.

### Routing

- Purpose: geocoding, route versions, templates, geofences.
- Public interface: `RoutingStore`, `routeRouting`.
- Dependencies: `tms` through public methods.
- Invariant: route calculation needs at least two points; route edits create new versions.
- Tests: `routing.test.ts`.

### Tracking

- Purpose: trackers, telemetry ingest, normalized track points, diagnostics and the Stage 13 provider layer for provider connections, industrial pulls, sensor mirror, tracker logs, vehicle connection status, EGTS parsing and mobile fallback.
- Public interface: `TrackingStore`, `routeTracking`, `MonitoringAdapter`, `IndustrialMonitoringAdapter`.
- Dependencies: `master-data`, `tms`; fallback logic must use tracking-owned telemetry instead of reaching into `mobile-driver` internals.
- Invariant: raw telemetry source remains visible; provider credentials stay behind `credentialsRef`; mobile fallback never hides provider failure.
- Tests: `tracking.test.ts`, `tracking-industrial.test.ts`.

### Execution Control

- Purpose: geofence events, ETA, route deviations, incidents.
- Public interface: `ExecutionControlStore`, `routeExecutionControl`.
- Dependencies: `routing`, `tracking`, `tms`, `core`.
- Invariant: incidents and ETA are derived from public route/track/order data.
- Tests: `execution-control.test.ts`.

### Planning

- Purpose: future fleet planning board, city/vehicle availability, projected service windows and handovers, vehicle comments, board revision events and next-trip recommendations.
- Public interface: `PlanningStore`, `routePlanning`.
- Dependencies: `master-data`, `tms`, `execution-control` and `fms` through public store methods and projection events only.
- Invariant: planning never owns orders, assignments or service lifecycle; recommendations assign only after explicit manual accept with a fresh availability re-check.
- Tests: `planning.test.ts`.

### FMS

- Purpose: fleet maintenance, service works, inspection records, resource documents, driver requests, service-point events and release-to-trip readiness.
- Public interface: `FmsStore`, `routeFms`.
- Dependencies: `master-data` for vehicle references, `core` for evidence files and `tms` through an assignment-policy seam only.
- Invariant: `fms` owns maintenance readiness and blocks assignment through its own domain model; `planning` remains a projection and must not become the source of truth for service lifecycle.
- Tests: `fms.test.ts`.

### Loads

- Purpose: marketplace orders, carrier responses, auction bids, available transport offers, watched loads, partner organizations and forwarding selection plans.
- Public interface: `LoadsStore`, `routeLoads`.
- Dependencies: `master-data` for optional carrier/cargo-owner references and `tms` through a narrow conversion seam only.
- Invariant: marketplace order lifecycle stays separate from internal TMS orders and assignments; conversion creates a linked internal order without collapsing load/response/offer entities into TMS ownership.
- Tests: `loads.test.ts`.

### Start

- Purpose: CR Start contour for small-business onboarding, trial limits, quick setup, first order, one-click document, saved addresses, simple finance panel and return-load hints.
- Public interface: `StartStore`, `routeStart`.
- Dependencies: `core`, `master-data`, `tms`, `routing`, `documents`, `finance` through public store methods.
- Invariant: start owns orchestration/read models only and never becomes the source of truth for orders, documents, finance or master data.
- Tests: `start.test.ts`.

### Fuel

- Purpose: fuel stations, prices, cards, policies, route fuel plans, rebuilds, actual refuels, sensor snapshots, proximity push events and plan-fact reports.
- Public interface: `FuelStore`, `routeFuel`.
- Dependencies: `core`, `master-data`, `tms`, `routing`, `tracking`, `finance` through public store methods.
- Invariant: fuel owns fuel planning/facts/read models only and does not own route geometry, orders, vehicles, raw telemetry or finance ledger.
- Tests: `fuel.test.ts`.

### Mobile Driver

- Purpose: driver mobile login, trip list/card, statuses, coordinates, photos, chat, push and Stage 23 idempotent/offline replay support.
- Public interface: `MobileDriverStore`, `routeMobileDriver`.
- Dependencies: `core`, `master-data`, `tms`, `tracking`, `routing`, `execution-control`, `communications`.
- Invariant: driver can only access assigned trips; mutation replay must stay idempotent per driver/session scope.
- Tests: `mobile-driver.test.ts`, `mobile-product-line.test.ts`.

### Mobile Logist

- Purpose: logist mobile workspace over incidents, risk trips, tasks, inbox and scoped order/driver chats.
- Public interface: `MobileLogistStore`, `routeMobileLogist`.
- Dependencies: `core`, `master-data`, `tms`, `execution-control`, `communications`.
- Invariant: logist mobile is an orchestration/read-model boundary only; it does not own incidents, tasks or chat persistence.
- Tests: `mobile-product-line.test.ts`.

### Mobile Manager

- Purpose: manager mobile read-only KPI dashboard over orders, incidents, fleet connectivity, finance and digest summaries.
- Public interface: `MobileManagerStore`, `routeMobileManager`.
- Dependencies: `core`, `master-data`, `tms`, `tracking`, `execution-control`, `finance`, `communications`.
- Invariant: manager mobile does not mutate domain state and stays read-only.
- Tests: `mobile-product-line.test.ts`.

### Documents

- Purpose: templates, generated documents, attachments, document statuses, email logs, Diadoc EDI sends, original delivery tracking through Russian Post/CDEK, ETRN titles, legal signatures and Astral EPD status exchange.
- Public interface: `DocumentsStore`, `routeDocuments`, `EdoAdapter`, `ParcelAdapter`, `CadesSignatureAdapter`, `EpdOperatorAdapter`.
- Dependencies: `core`, `master-data`, `tms`.
- Invariant: generated documents keep immutable snapshots and versions; provider statuses are mapped into internal document/title statuses without hiding provider errors; signed source documents receive a non-overwritten lock.
- Tests: `documents.test.ts`.

### Finance

- Purpose: price history, expenses, incomes, invoices, acts, payments, receivables, export.
- Public interface: `FinanceStore`, `routeFinance`.
- Dependencies: `tms` through `updateOrderPrice` and order read methods.
- Invariant: price changes are append-only, money is rounded to two decimals, payments cannot exceed outstanding amount.
- Tests: `finance.test.ts`.

### Reports

- Purpose: management reports, period aggregation, Excel-compatible export and asynchronous report jobs.
- Public interface: `ReportsStore`, `routeReports`, `ReportJobRepository`.
- Dependencies: `core`, `master-data`, `tms`, `finance`, `execution-control` through public store methods.
- Invariant: report jobs and report data are tenant-scoped and require `reports.read`; worker mode changes execution placement but not ownership.
- Tests: `reports.test.ts`.

### Integrations

- Purpose: productized integration runtime for sync systems, external mappings, import/export tasks, delivery providers, dead-letter replay, operator feed, alerts and monitoring overview.
- Public interface: `IntegrationsStore`, `routeIntegrations`, `IntegrationAdapter`.
- Dependencies: `master-data`, `tms`, plus `tracking` and `documents` through published read models only, and `communications` as a client of outbound send surface.
- Invariant: repeated import by external ID updates mapped entities, delivery/send idempotency stays explicit, and integrations never read sibling private maps directly or take ownership of tracking/documents internals.
- Tests: `integrations.test.ts`.

## Change Protocol

1. Pick the lowest affected node.
2. Check its public interface: `types.ts`, `store.ts`, `routes.ts`.
3. Keep sibling modules private; use only published methods/types.
4. Update tests for the changed node.
5. Update parent docs/index when the tree or public API changes.
6. Verify leaf -> parent -> root:

```bash
npm run lint
npm test
```
