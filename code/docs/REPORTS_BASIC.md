# Reports Basic

Stage 11 adds first-release management reporting: operational order summaries, plan-fact control, driver, counterparty, logistician and receivables reports, Excel-compatible export and asynchronous report jobs. Stage 19 hardens that slice with explicit job repository modes, worker execution mode and internal worker endpoints.

## Ownership

- `apps/api/src/reports/types.ts` owns report contracts, result shape, columns, rows, Excel export metadata and report job status.
- `apps/api/src/reports/store.ts` owns report aggregation, period filtering, Excel XML generation and report job orchestration.
- `apps/api/src/reports/jobs.ts` owns report job repository modes and default runtime wiring for in-memory vs file-backed jobs.
- `apps/api/src/reports/routes.ts` owns HTTP routes and permission checks.
- `apps/worker/src/*` owns the separate worker process that claims and executes queued report jobs through the API's internal contract.
- `tms`, `finance`, `master-data`, `execution-control` and `core` remain owners of their source data. Reports read them through public store methods only.
- `db/migrations/0013_reports_basic.sql` records the target persistent schema for report jobs and export audit rows.

## Reports

- `orders`: общая ведомость заявок за период с клиентом, логистом, статусом, плановыми датами, количеством назначений и ценой.
- `plan_fact`: план-факт по старту и финишу рейса, отклонениям в минутах и открытым инцидентам.
- `drivers`: агрегат по водителям: заявки, завершенные рейсы, активные рейсы и выручка.
- `counterparties`: агрегат по контрагентам: заявки, завершенные рейсы, выручка и дебиторка.
- `logisticians`: агрегат по логистам: заявки, завершенные и отмененные рейсы, открытые инциденты и выручка.
- `receivables`: дебиторка из неоплаченных счетов Finance с оплатами, остатком, просрочкой и сроком оплаты.

## API

- `GET /api/v1/reports/orders?from=...&to=...`
- `GET /api/v1/reports/plan-fact?from=...&to=...`
- `GET /api/v1/reports/drivers?from=...&to=...`
- `GET /api/v1/reports/counterparties?from=...&to=...`
- `GET /api/v1/reports/logisticians?from=...&to=...`
- `GET /api/v1/reports/receivables?from=...&to=...`
- `GET /api/v1/reports/:type/export?from=...&to=...`
- `POST /api/v1/reports/jobs`
- `GET /api/v1/reports/jobs/:jobId`
- `POST /api/v1/reports/jobs/:jobId/run`
- `POST /internal/report-jobs/claim`
- `POST /internal/report-jobs/:jobId/execute`

Export returns an Excel-compatible SpreadsheetML workbook encoded as base64 with `contentType = application/vnd.ms-excel`, column metadata, period filters and row count.

## Permissions

- All report read, export and job endpoints require `reports.read`.
- Report data is tenant-scoped through the actor organization.
- Report jobs store `organizationId` and are not visible from another tenant.
- Drivers and integration users do not receive `reports.read` in the default policy.

## Invariants

- Reports never read private collections from sibling stores.
- Period filters are validated before report calculation.
- Report rows preserve explicit column metadata so web and Excel export can use the same report contract.
- Heavy report jobs expose `queued`, `running`, `completed` and `failed` statuses.
- Report jobs may execute `in_process` or via a separate `worker` runtime, but ownership and tenant scoping remain in the API reports boundary.
- Export includes filters and columns in response metadata and workbook document properties.
- File-backed report jobs persist under `CARGORUN_DATA_DIR/report-jobs.json` when `CARGORUN_REPORT_JOBS_STORE=file`.

## Stage 23 Mobile Product Line

- `mobile-manager` should reuse report aggregates for KPI, revenue/profit and fleet summary cards instead of introducing a second analytics engine.
- `communications` owns weekly summary and digest delivery; `reports` owns the underlying aggregate data and export contracts.
- `mobile-logist` may consume report snippets for operational context, but action-taking remains inside `execution-control`, `tms`, `tracking` and `documents`.
- Mobile surfaces stay read-model consumers of reports; they do not own report jobs, report persistence or export generation.

## Current Limits

- Excel export is SpreadsheetML `.xls`, not native `.xlsx`.
- Stage 19 only hardens report jobs; the rest of the runtime still uses in-memory stores.
- The separate worker still talks to the API over HTTP and does not yet use Redis or a real queue broker.
- No saved report templates yet.
- Scheduled digest delivery belongs to `communications`; reports own the aggregates and exports that `mobile-manager` and assistant digests consume.
- No cross-currency conversion for aggregated money values.
