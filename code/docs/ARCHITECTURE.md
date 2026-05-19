# Architecture

## Stage 1 stack

The scaffold uses a lightweight TypeScript-ready Node.js foundation.

Chosen now:

- Node.js 25+ runtime.
- npm workspaces.
- Explicit module folders: `apps/api`, `apps/web`, `apps/mobile`, `packages/shared`.
- PostgreSQL as system of record.
- Redis as queue/cache target.
- S3-compatible document/object storage target.
- Docker Compose for local infrastructure.

Deferred framework decisions:

- API framework: NestJS, Fastify, Hono or another framework.
- Web framework: React/Vite, Next.js or another SPA approach.
- Mobile framework: Expo/React Native or PWA.
- ORM/migrations: Prisma, Drizzle, Kysely, node-pg-migrate or raw SQL.
- Queue: BullMQ, Temporal or another job runner.

## Module boundaries

```text
Core Platform
├── Auth
├── Users and roles
├── Organizations
├── Files
├── Audit
└── Notifications

Platform Control
├── Feature modules and editions
├── Dynamic field schemas
├── Service users
└── Platform billing

Operations / TMS
├── Orders
├── Order points
├── Assignments
├── Status events
└── Comments

Routing and Tracking
├── Routes
├── Geocoding
├── Telemetry ingest
├── Track points
└── Incidents

Documents and Finance
├── Templates
├── Documents
├── Invoices
├── Expenses
└── Receivables

Integrations
├── Sync systems
├── External mappings
├── Jobs
└── Provider adapters
```

## Architectural invariants

- Every business table has `organization_id`, unless it is global metadata.
- API handlers must call domain services; integration adapters must not write domain tables directly.
- Telemetry raw messages and normalized track points are separate.
- External IDs are stored in `external_mappings`, not scattered across domain tables.
- Audit log is append-only.
- Heavy reports and integrations run as background jobs.
- Mobile actions use `clientActionId` for idempotency.
- Entitlements and dynamic form policy are enforced in a shared platform-control layer and must not be re-implemented ad hoc in individual UI forms.

## Runtime entrypoints

- API: `apps/api/src/index.ts`.
- Worker: `apps/worker/src/index.ts`.
- Web shell: `apps/web/server.ts`.
- Mobile shell: `apps/mobile/server.ts`.
- Shared contracts: `packages/shared/src/contracts.ts`.

## LAN server and desktop target

The next target topology is a local company server inside LAN plus installed desktop clients on employee workstations.

Ownership rule:

- API remains the only owner of business mutations, permissions, audit and domain lifecycle rules.
- Worker runs beside API on the local server and owns background jobs.
- Web and mobile remain first-class clients.
- Desktop is planned as a sibling client that connects to API, stores connection/session/cache data locally and never becomes the source of truth for the database or documents.

The detailed contract is maintained in [LAN Server and Desktop Clients](LAN_DESKTOP_ARCHITECTURE.md).

## Local runtime persistence

The runtime keeps domain boundaries intact and supports restart-safe persistence modes:

- `core`, `master-data` and `tms` have explicit file-backed store seams.
- report jobs have a file-backed repository and can be executed by the separate worker process.
- remaining local domain stores are checkpointed through `CARGORUN_RUNTIME_SNAPSHOT_MODE=file` into `runtime-state.json`.
- the same store seams support `postgres` mode, where snapshots are stored in `cargorun.runtime_snapshots`.
- document payloads can be stored under `CARGORUN_DOCUMENT_STORAGE_DIR` through `CARGORUN_DOCUMENT_STORAGE_MODE=local`.
- legacy file payloads can still map from `CARGORUN_OBJECT_STORAGE_MODE=file` to the local document storage adapter.

For `local-lan`, the server-kit defaults business/runtime stores to PostgreSQL-backed snapshots. This is the durable bridge for the study project; the later production-class architecture should replace broad JSONB snapshots with normalized PostgreSQL repositories per domain.

## Next architecture work

- Pick API framework and persistence library.
- Define OpenAPI generation process.
- Implement real auth/session storage.
- Implement migration runner.
- Replace PostgreSQL snapshot persistence with normalized PostgreSQL repositories where query/reporting complexity needs it.
- Add integration adapter interface package.
