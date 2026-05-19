# Support, Observability, Security and Quality

Stage 27 adds the missing operability layer over the existing Liner31 CRM study runtime.

## What changed

### Request telemetry

- every HTTP request gets `x-request-id`;
- `apps/api/src/telemetry.ts` keeps a rolling request log buffer;
- `/metrics` now exports:
  - `liner31_crm_http_requests_total`;
  - `liner31_crm_security_events_total`;
  - `liner31_crm_domain_entities`.
- `/metrics` and `/ready` are no longer public internet endpoints; they are intended for loopback and internal operators only.

### Support node

`apps/api/src/support` is a new read-only sibling node.

It exposes:

- `GET /api/v1/support/workspace`
  - summary;
  - audit explorer snapshot;
  - backup checks;
  - security summary;
  - integration diagnostics;
  - recent request logs;
  - combined alerts.
- `GET /api/v1/support/audit`
  - filters by `action`, `entityType`, `entityId`, `actorUserId`, `limit`.

The node does not own domain state. It only aggregates published read models and singleton stores.

### Core security

`core` now supports:

- `POST /api/v1/auth/password-reset/request`
- `POST /api/v1/auth/password-reset/confirm`
- `GET /api/v1/me/sessions`
- `POST /api/v1/me/sessions/:id/revoke`
- `POST /api/v1/me/devices/logout`
- `GET /api/v1/sessions?userId=...`
- `POST /api/v1/sessions/:id/revoke`

Security rules:

- password reset rotates password hash and revokes previous sessions;
- auth endpoints are rate-limited in-memory for the school runtime;
- public session payloads never expose token hashes;
- audit and logs mask `password`, `secret`, `token`, `authorization`, `cookie`, `credentials`, `base64`;
- file reads require tenant scope plus entity-aware access policy, not only `organizationId`.

### Audit coverage

Stage 27 extends audit coverage for:

- `auth.password_reset_requested`
- `auth.password_reset_completed`
- `session.revoked`
- `device.sessions_revoked`
- `report.exported`
- `report.job_queued`
- `report.job_completed`
- `report.job_failed`

### Backup checks

Readiness and support workspace now report file-backed local artifacts for:

- core store;
- master-data store;
- TMS store;
- runtime snapshot;
- report jobs store;
- object storage root.
- document storage root.

These checks are diagnostic only. They do not change ownership or replace real persistence.

## Support permission model

New permission:

- `support.read`

It is granted to:

- `system_admin`
- `organization_admin`
- `support`

`support` remains read-oriented. Impersonation is explicitly disabled in the school runtime.

## Web surface

`apps/web/public` now contains `#support` with:

- support summary;
- backup checks;
- security summary;
- alerts;
- request logs;
- audit explorer.

The web and mobile shells now proxy auth through same-origin backend shells and keep bearer tokens in server-side memory behind HttpOnly cookies instead of browser `localStorage`.

## Test contour

Stage 27 adds and extends tests for:

- password reset and session revoke;
- request-id and metrics exposure;
- support workspace and audit explorer;
- report audit trail;
- stage regression pack across order -> route -> report -> integrations -> support diagnostics.
