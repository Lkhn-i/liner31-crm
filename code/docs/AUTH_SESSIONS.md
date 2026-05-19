# Auth And Sessions

## Purpose

Этот документ фиксирует LAN-05 правила авторизации для web, desktop и mobile клиентов. Сервер остается единственным владельцем входа, сессий, RBAC и audit trail.

## Tree Ownership

```text
code
├── apps/api/src/core
│   ├── mobile-access.ts     # clientType, clientFamily, lifetimes, mobile bundles
│   ├── auth.ts              # Bearer token resolution and API permission guards
│   ├── store.ts             # users, sessions, password checks, audit, revocation
│   └── routes.ts            # login, refresh, logout, session/device APIs
├── apps/web                 # HttpOnly shell cookie, no browser token storage
├── apps/mobile              # mode-specific HttpOnly shell cookies, no token queue
├── apps/desktop             # server URL and renderer shell, no localStorage tokens
└── packages/shared
    ├── api-contract.ts      # public client contract and storage rules
    └── browser-shell.ts     # expiring shell session store
```

## Client Types

Public session payloads expose both fields:

- `clientType`: exact session source: `web`, `desktop`, `mobile_driver`, `mobile_logist`, `mobile_manager`.
- `clientFamily`: coarse client family for UI and audit: `web`, `desktop`, `mobile`.

Mobile keeps exact `clientType` values because driver, logist and manager sessions have different scopes and lifetimes. UI can group them by `clientFamily = mobile`.

## Session Lifetime

- `web`: 30 minute access token, 14 day refresh token.
- `desktop`: 8 hour access token, 14 day refresh token.
- `mobile_driver`: 12 hour access token, 30 day refresh token.
- `mobile_logist`: 10 hour access token, 21 day refresh token.
- `mobile_manager`: 8 hour access token, 14 day refresh token.

`requireActor()` rejects expired or revoked access sessions. Refresh rejects expired or revoked refresh sessions. Web and mobile shell stores now also expire local shell sessions using `refreshExpiresAt`, so an old HttpOnly cookie cannot keep a stale shell session alive indefinitely.

## Device Logout

Available routes:

- `POST /api/v1/auth/logout` revokes the current session.
- `GET /api/v1/me/sessions` lists current-user sessions without token hashes.
- `POST /api/v1/me/sessions/:id/revoke` revokes one selected current-user session.
- `POST /api/v1/me/devices/logout` revokes all current-user sessions for a selected `deviceId` plus `clientType` or `clientFamily`.
- `GET /api/v1/sessions?userId=...` and `POST /api/v1/sessions/:id/revoke` remain support/operator APIs.

The device logout request body must include:

```json
{
  "deviceId": "office-pc-01",
  "clientFamily": "desktop"
}
```

or:

```json
{
  "deviceId": "phone-01",
  "clientType": "mobile_driver"
}
```

## Audit

Successful login, refresh, logout, single-session revoke and device logout write audit records with device context:

- `clientType`;
- `clientFamily`;
- `deviceId`;
- `deviceLabel`;
- expiry metadata where relevant;
- revoked session ids for device logout.

Mobile role validation runs before session creation. A user with valid credentials but the wrong mobile role receives `403` without creating a mobile session for that device.

## Token Storage Rule

- Browser code never stores bearer or refresh tokens in `localStorage` or `sessionStorage`.
- Web and mobile shells keep upstream tokens only in server-side shell session memory and expose HttpOnly cookies to the browser.
- Desktop renderer must not store bearer or refresh tokens in `localStorage`, `sessionStorage` or plain files.
- Offline cache stores only read-only domain snapshots and must strip token-like fields.

## RBAC Rule

Roles and permissions are authoritative only in API handlers through `requireActor()`, `requireMobileActor()` and permission checks in stores/routes. Desktop, web and mobile may hide or disable UI controls from the returned permission list, but clients must not be treated as an authorization boundary.
