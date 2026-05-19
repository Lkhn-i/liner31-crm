# Observability

## Health endpoints

API:

- `GET /health` - process is alive.
- `GET /ready` - dependencies are configured. Exposed only on loopback or with internal auth (`x-liner31-internal-token` / internal bearer token).
- `GET /metrics` - Prometheus-style metrics text. Exposed only on loopback or with internal auth (`x-liner31-internal-token` / internal bearer token).

Stage 19 readiness also reports:

- `objectStorage`: configured when local file object storage or an external object storage endpoint is configured.
- `documentStorage`: `configured` when document storage uses local or future S3 mode, otherwise `memory`.
- `runtimeSnapshot`: `configured` when local runtime snapshot checkpointing is enabled, otherwise `memory`.

Stage 27 extends readiness with `backups`, including file-backed status for:

- core store;
- master-data store;
- TMS store;
- runtime snapshot;
- report jobs store;
- object storage root.
- document storage root.

Web:

- `GET /health`.

Mobile shell:

- `GET /health`.

Worker:

- no HTTP health endpoint in Stage 19; supervise the process directly and watch startup, shutdown and polling logs.

## Logging

Stage 1 API logs JSON lines:

```json
{
  "level": "info",
  "message": "api started",
  "service": "liner31-crm-api",
  "at": "2026-05-11T00:00:00.000Z"
}
```

Stage 27 runtime logs now include:

- `requestId`;
- `method` and `path`;
- `statusCode` and `durationMs`;
- `actorUserId` when authenticated;
- `organizationId` when available.

Security masking applies to:

- `password`;
- `secret`;
- `token`;
- `authorization`;
- `cookie`;
- `credentials`;
- `base64`.

Worker logs still must include API target and queue request failures without leaking internal auth tokens.

## Stage 27 metrics

Implemented:

- `liner31_crm_http_requests_total{domain,method,status_class}`;
- `liner31_crm_security_events_total{category,label}`;
- `liner31_crm_domain_entities{domain,metric}`;
- `liner31_crm_api_info`;
- `liner31_crm_api_uptime_seconds`.

Future domain metrics to deepen before production:

- `orders_created_total`.
- `order_status_changes_total`.
- `telemetry_points_ingested_total`.
- `telemetry_ingest_errors_total`.
- `integration_jobs_total`.
- `integration_job_failures_total`.
- `documents_generated_total`.
- `report_runs_total`.
- `report_worker_poll_failures_total`.

## Alerts to add before production

- API 5xx rate.
- API p95 latency.
- Queue delay.
- Failed integration jobs.
- Telemetry ingest drop.
- Database connection saturation.
- Disk/object storage errors.
- Failed backups.

## Tracing

Distributed tracing is deferred. When added, traces must cross:

- API request;
- domain service;
- database query;
- queue job;
- external provider call.
