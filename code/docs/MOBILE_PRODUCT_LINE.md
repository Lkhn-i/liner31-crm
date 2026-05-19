# Mobile Product Line

Stage 23 documents Liner31 CRM mobile as a product line with three persona branches: `driver`, `logist` and `manager`.

Stage 23 is implemented in runtime code, mobile shell and tests. This document captures the resulting product-line structure.

## Product Line Tree

```text
mobile product line
├── shared mobile access
│   ├── client kinds
│   ├── role bundles
│   ├── device-bound sessions
│   └── session lifetime policy
├── driver branch
│   ├── assigned trips
│   ├── mobile statuses and location
│   ├── proof media
│   └── driver chat and push
├── logist branch
│   ├── incidents and at-risk trips
│   ├── driver/order chat
│   ├── quick actions
│   └── mobile inbox and push
└── manager branch
    ├── KPI snapshots
    ├── fleet activity
    ├── weekly summary
    └── drill-down to critical trips
```

## Shared Owners

- `apps/api/src/core/mobile-access.ts` owns mobile client kinds, role bundles and session lifetimes.
- `apps/api/src/core/types.ts` owns the session contract fields `clientType`, `deviceId`, `deviceLabel` and `mobileRoleBundle`.
- `apps/api/src/core/auth.ts` owns mobile session-scope enforcement through `requireMobileActor`.
- `apps/api/src/mobile-driver/*` owns the existing driver trip workflow.
- `apps/api/src/communications/*` owns inbox delivery, shared chats, push channel routing, quiet-hours and digest delivery.
- `apps/api/src/tracking/*` owns telemetry ingest, dedupe and track queries.
- `apps/api/src/execution-control/*` owns incidents, ETA and risk evaluation.
- `apps/api/src/documents/*` owns order documents, attachments and document/file projections.
- `apps/api/src/reports/*` owns KPI/report aggregation and export.
- `apps/mobile` owns the current mobile shell surface.

## Mobile Client Kinds And Bundles

`core/mobile-access.ts` currently defines these product-line identities:

| Client kind | Role bundle | Required read permission | Session lifetime |
|---|---|---|---|
| `mobile_driver` | `driver` | `mobile_driver.read` | `12h access / 30d refresh` |
| `mobile_logist` | `logist` | `mobile_logist.read` | `10h access / 21d refresh` |
| `mobile_manager` | `manager` | `mobile_manager.read` | `8h access / 14d refresh` |
| `web` | n/a | web route permission | `30m access / 14d refresh` |
| `desktop` | n/a | desktop route permission | `8h access / 14d refresh` |

The permission registry in `packages/shared/src/contracts.ts` already reserves:

- `mobile_driver.read`, `mobile_driver.status`, `mobile_driver.location`, `mobile_driver.documents`, `mobile_driver.chat`, `mobile_driver.push`;
- `mobile_logist.read`, `mobile_logist.incidents`, `mobile_logist.chat`, `mobile_logist.push`;
- `mobile_manager.read`, `mobile_manager.push`.

## Stage 23 Branches

### Driver Hardening

The driver branch is the current runtime baseline. Stage 23 hardening is about:

- device-scoped login and session enforcement;
- offline queue and replay safety;
- idempotent status/location/document/chat actions;
- background sync;
- real binary media/object upload;
- real push-provider delivery.

### Mobile Logist

The logist branch should stay an orchestration/read-model surface over sibling owners:

- `execution-control` for incidents, late risk and quick operational actions;
- `tracking` for live position, stale coordinates and provider health;
- `communications` for inbox, order chat, driver chat and push delivery;
- `documents` for proof photos and order files;
- `tms` / `planning` for explicitly published commands only.

### Mobile Manager

The manager branch should be read-mostly and should reuse:

- `reports` for KPI and period aggregates;
- `execution-control` for critical-trip and risk summaries;
- `tracking` for fleet activity snapshots;
- `communications` for weekly summaries and critical alerts.

## Stage 23 Invariants

- One session, one mobile surface: `session.clientType` must match the mobile route family.
- Device context is real security state: `deviceId` and `deviceLabel` are not cosmetic metadata.
- Re-creating a session for the same `userId + clientType + deviceId` revokes the previous session.
- Mobile RBAC is product-line RBAC, not web navigation by another name.
- Mobile shells never become the source of truth for orders, telemetry, incidents, documents, reports or chats.
- Mobile and web shells resolve API base through the shared runtime-profile helper; LAN mode must be explicit.
- Offline and retry flows must carry replay-safe identifiers and rely on sibling public APIs.
- Shared chats, inbox, quiet-hours and digest schedules remain inside `communications`.
- Driver evidence remains `core/files + documents`, telemetry remains `tracking`, risk state remains `execution-control`, KPI remains `reports`.

## Runtime State After Stage 23

- `core/mobile-access.ts` and the shared permission registry now back three runtime surfaces: `mobile_driver`, `mobile_logist`, `mobile_manager`.
- `mobile-driver` now uses scoped device-bound login, idempotent mutation replay and binary/base64 document evidence upload.
- `mobile-logist` now exposes runtime routes and workspace logic for incidents, risk trips, tasks, inbox and scoped chats.
- `mobile-manager` now exposes runtime routes and read-only KPI/fleet/critical-trip workspace logic.
- `apps/mobile` now acts as a persona-aware shell with driver offline queue, logist workspace and manager dashboard.
- The remaining follow-through after Stage 23 is provider-grade mobile push delivery and deeper native/mobile-specific polish, not missing core runtime branches.
