# Core Platform

Stage 2 implements the first executable core-platform slice. Later stages extend the same core subtree without changing its ownership boundaries.

## Implemented runtime capabilities

- Organization registration.
- Login.
- Refresh token.
- Logout.
- Password reset request/confirm.
- Web/desktop login client type.
- Current user endpoint.
- Session list/self-revoke and operator session revoke.
- Organization read/update.
- Users list/create/update/disable.
- Invitations create/list/accept.
- Roles and permissions listing.
- Tenant-scoped audit log.
- Feature flags.
- File metadata records.
- File payload storage for local base64 uploads.
- Internal notifications.

## Demo credentials

Local seed users:

| Email | Password | Organization | Role |
|---|---|---|---|
| `admin@demo.local` | `demo-admin-123` | `org_demo` | organization admin |
| `logistician@demo.local` | `demo-logistician-123` | `org_demo` | logistician |
| `admin@second.local` | `second-admin-123` | `org_second` | organization admin |

These credentials exist only when demo seed is enabled. The current runtime enables demo seed for `local` and `test` by default, can be overridden with `CARGORUN_ENABLE_DEMO_SEED`, and refuses startup if demo seed is enabled in a production-like environment.

## API examples

Login:

```bash
curl -s http://localhost:4100/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@demo.local","password":"demo-admin-123"}'
```

Desktop login:

```bash
curl -s http://localhost:4100/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@demo.local","password":"demo-admin-123","clientType":"desktop","deviceId":"office-pc-01","deviceLabel":"Office PC 01"}'
```

Use token:

```bash
curl -s http://localhost:4100/api/v1/me \
  -H "authorization: Bearer $TOKEN"
```

Create user:

```bash
curl -s http://localhost:4100/api/v1/users \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"email":"new@demo.local","fullName":"New User","password":"new-user-123","roleCodes":["logistician"]}'
```

## Security boundaries

- All tenant data is filtered by `organizationId`.
- Disabled users cannot use existing sessions.
- Permissions are checked per route.
- Integration users are role-scoped and should not receive web UI login in production.
- Password reset rotates the password hash and revokes older active sessions.
- Auth recovery endpoints are rate-limited in-memory in the school runtime.
- Audit log records auth, organization, user, invitation, file, feature flag, session and report export/job events.
- Audit and request logs mask `password`, `secret`, `token`, `authorization`, `cookie`, `credentials` and `base64`.
- File content reads are tenant-scoped and entity-aware, not only metadata-based.
- Public API contract is available at `GET /api/v1/client/contract`; clients must use API routes instead of direct stores or databases.

## Stage 22 platform-control seam

- `core/auth.ts` exposes a shared permission-guard hook that can block a request even after role permission is granted.
- `admin-platform` uses that hook to enforce module entitlements such as `communications`, `integrations`, `planning` and other tenant modules.
- `admin_platform.read` and `admin_platform.manage` are platform-control permissions for the admin contour itself.
- Service users are created through `admin-platform`, but they remain real core users with role `integration_user`, tenant audit entries and session revocation on rotate/disable.

## Stage 23 mobile-access seam

- `core/mobile-access.ts` defines `mobile_driver`, `mobile_logist` and `mobile_manager` client kinds plus role bundles `driver`, `logist` and `manager`.
- `Session` now has room for `clientType`, `deviceId`, `deviceLabel` and `mobileRoleBundle`.
- Session lifetime policy is no longer web-only:
  - `web`: `30m access / 14d refresh`;
  - `desktop`: `8h / 14d`;
  - `mobile_driver`: `12h / 30d`;
  - `mobile_logist`: `10h / 21d`;
  - `mobile_manager`: `8h / 14d`.
- Creating a new non-web session for the same `userId + clientType + deviceId` revokes the previous session for that device/client pair.
- `core/auth.ts` exposes `requireMobileActor` so route families can reject tokens that are valid in general but bound to the wrong mobile surface.
- The permission registry already declares `mobile_driver.*`, `mobile_logist.*` and `mobile_manager.*`; Stage 23 persona-specific runtimes must wire those families without collapsing back into a single shared mobile shell.

## Stage 27 support, recovery and observability seam

- `POST /api/v1/auth/password-reset/request` creates a short-lived reset request; debug token payload is returned only when `CARGORUN_EXPOSE_DEBUG_RESET_TOKEN=true`.
- `POST /api/v1/auth/password-reset/confirm` rotates credentials, marks the reset request as consumed and revokes previous sessions for that user.
- `GET /api/v1/me/sessions` and `POST /api/v1/me/sessions/:id/revoke` let a user inspect and revoke their own sessions.
- `GET /api/v1/sessions?userId=...` and `POST /api/v1/sessions/:id/revoke` are operator/support surfaces guarded by `users.read` or `support.read`.
- `Session` has a stable `id`; file-backed snapshots persist only token hashes for sessions, invitations and password reset requests, and older raw-token snapshots are upgraded on load.
- Root HTTP request handling now binds `x-request-id` and pushes request/security events into telemetry so support and `/metrics` can inspect runtime behavior without touching domain stores.

## LAN-05 auth and sessions hardening

- Public session payloads now include `clientFamily`, `status`, `isExpired` and `isRevoked`, and explicitly omit token hashes.
- `POST /api/v1/me/devices/logout` revokes all current-user sessions for a selected `deviceId` plus `clientType` or `clientFamily`.
- Login, refresh, logout, single-session revoke and device logout audit records include client family and device context.
- Web/mobile shell sessions expire by `refreshExpiresAt`; bearer/refresh tokens stay server-side and are never stored in browser Web Storage.
- Mobile wrong-role login is rejected before creating the scoped mobile session.
- Detailed rules are documented in [Auth And Sessions](AUTH_SESSIONS.md).

## Persistence note

Stage 19 adds an optional file-backed snapshot seam for the `core` subtree in local runtime. When `CARGORUN_CORE_STORE_MODE=file`, the API stores organizations, users, session metadata, roles, invitations, audit log, notifications, feature flags and file metadata in `CARGORUN_DATA_DIR/core-store.json`. Session, invitation and password-reset secrets are persisted only as hashes.

When `CARGORUN_DOCUMENT_STORAGE_MODE=local`, document/file uploads that include `base64` content are written under `CARGORUN_DOCUMENT_STORAGE_DIR` and can be read through `GET /api/v1/files/{fileId}/content`. Existing metadata-only file records remain valid; they simply do not have a readable local payload. Legacy `CARGORUN_OBJECT_STORAGE_MODE=file` maps to the same local storage adapter for compatibility.

Stage 19 also adds a local runtime snapshot for remaining non-core stores. SQL migrations remain the target model for the final PostgreSQL implementation.

## Next work

Next hardening work should continue with persistent repositories for adjacent domains while implementing master data:

- vehicles;
- trailers;
- drivers;
- counterparties;
- addresses;
- geozones;
- import/export.
