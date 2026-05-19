# Integrations ERP MVP

Stage 12 adds the first integration framework for 1C/ERP exchange through API-like or file-like adapters.

## Ownership

- `apps/api/src/integrations/types.ts` owns sync system, mapping, task, log and adapter contracts.
- `apps/api/src/integrations/store.ts` owns orchestration: system settings, external mappings, task queue, sync logs, idempotent imports, exports and retries.
- `apps/api/src/integrations/adapters.ts` owns the first file adapter contract implementation.
- `apps/api/src/integrations/routes.ts` owns HTTP routes and permission checks.
- `master-data` remains the owner of vehicles, trailers and drivers.
- `tms` remains the owner of orders, points, assignments and statuses.

## Sync Objects

- `SyncSystem`: external 1C/ERP/file system settings, transport, auth type and status.
- `ExternalMapping`: tenant-scoped external ID to internal entity mapping.
- `SyncTask`: queued import/export job with attempts, payload, result and object errors.
- `SyncLogEntry`: per-object sync journal for successful and failed rows.
- `IntegrationAdapter`: pull/push contract for adapters.

## API

- `GET /api/v1/integrations/systems`
- `POST /api/v1/integrations/systems`
- `PATCH /api/v1/integrations/systems/:systemId`
- `POST /api/v1/integrations/systems/:systemId/import/vehicles`
- `POST /api/v1/integrations/systems/:systemId/import/trailers`
- `POST /api/v1/integrations/systems/:systemId/import/drivers`
- `POST /api/v1/integrations/systems/:systemId/import/orders`
- `POST /api/v1/integrations/systems/:systemId/export/order_statuses`
- `POST /api/v1/integrations/systems/:systemId/export/execution_facts`
- `GET /api/v1/integrations/tasks`
- `GET /api/v1/integrations/tasks/:taskId`
- `POST /api/v1/integrations/tasks/:taskId/run`
- `POST /api/v1/integrations/tasks/:taskId/retry`
- `GET /api/v1/integrations/logs`
- `GET /api/v1/integrations/mappings`

All routes require `integrations.manage` in the first-release implementation.

## Implemented Flows

- Import vehicles, trailers and drivers by `externalId`.
- Repeated import updates the existing mapped object instead of creating duplicates.
- Import orders by `externalId`, with optional customer creation by `customerExternalId`.
- Create order assignment from imported vehicle/trailer/driver external IDs.
- Export order statuses to external IDs.
- Export execution facts from TMS points and completion state.
- Retry failed tasks with the same or corrected payload.
- Adapter contract for file-style pull/push.

## Invariants

- Integrations never write directly to private collections of sibling stores.
- Every external object imported into master-data or TMS gets an `ExternalMapping`.
- Object-level failures include row number, external ID, code and message where available.
- Retry is idempotent because successful rows can safely be reprocessed through mapping upsert.
- Exported order statuses and facts require an order external mapping.
- Integration data is tenant-scoped by actor organization.

## Current Limits

- The file adapter is an in-memory contract adapter, not real filesystem IO.
- Secrets are represented by settings/auth type only; secret storage comes in a later stage.
- Export does not yet schedule automatic delivery.
- Order update does not replace already-created route points; it updates order header fields and preserves existing TMS point ownership.
