# Public API Contract

## Purpose

Этап фиксирует API как стабильную границу между сервером и клиентами. Desktop, web и mobile не читают PostgreSQL, Redis, MinIO/S3, локальные document folders или API stores напрямую.

## Project Tree

```text
code
├── apps/api
│   └── public /api/v1 contract, auth, permissions, domain rules
├── apps/web
│   └── browser shell, same-origin proxy, HttpOnly cookie
├── apps/mobile
│   └── mobile shell, same-origin proxy, offline queue without tokens
├── apps/desktop
│   └── installed API client, server URL, secure token-store boundary
└── packages/shared
    ├── api-contract.ts
    └── runtime-profile.ts
```

## Public Discovery

`GET /api/v1/client/contract` returns the machine-readable client contract:

- `contractVersion` - version of the public API contract;
- `stage` - current implementation stage marker;
- `runtime.profile` and `runtime.publicBaseUrl`;
- client rules for `web`, `desktop`, `mobile`, `worker`, `external`;
- stable route list with method, path, auth mode, client surfaces and permission hints;
- invariants that all clients must follow.

`GET /api/v1/version` also exposes `publicApiContractVersion`.

## Client Rules

### Web

- Browser code calls same-origin `/api/*`.
- `apps/web/server.ts` proxies requests to API through `CARGORUN_API_BASE` or `CARGORUN_PUBLIC_BASE_URL`.
- Browser receives only an HttpOnly shell cookie.
- Bearer and refresh tokens stay in the web shell session store, not in `localStorage`.
- Shell session TTL follows the API `refreshExpiresAt` value.

### Mobile

- Mobile shell calls same-origin `/api/*`.
- Driver, logist and manager modes use scoped mobile login routes.
- Offline queue may store pending domain actions, but not bearer or refresh tokens.
- Mobile permission scope is checked by API through `requireMobileActor`.
- Mobile sessions expose exact `clientType` and grouped `clientFamily = mobile`.

### Desktop

- `apps/desktop` starts as an Electron shell that opens the current web UI inside the application window.
- The saved desktop server address points to the web shell, for example `http://192.168.1.10:4200`.
- Before loading the web UI, desktop checks `/health`, `/api/v1/client/contract` and `/`.
- The loaded web UI uses the web shell HttpOnly cookie model; desktop does not inject bearer or refresh tokens into the renderer.
- The Electron session is isolated in `persist:liner31-crm-desktop-shell` and is cleared when the user switches server.
- The desktop preload bridge is available only on the local connection screen.
- Desktop login uses `POST /api/v1/auth/login` with `clientType = desktop`, `deviceId` and optional `deviceLabel`.
- Desktop token storage must be an OS secure store or a main-process vault. Renderer `localStorage`, `sessionStorage` and plain files are forbidden for tokens.
- Desktop config rejects server-only variables such as `DATABASE_URL`, `REDIS_URL` and object-storage secrets.
- Desktop may keep a read-only local snapshot for offline viewing.
- Offline snapshot refresh is limited to allowlisted `GET` routes and reuses the web shell HttpOnly session cookie from the Electron partition.
- Offline snapshot covers user context, selected master data, latest orders, order document metadata and order document-file metadata.
- Offline snapshot does not cache bearer/refresh tokens, does not store document payloads as source of truth and does not queue domain mutations.
- Document source of truth stays on the server.

## Stable Route Groups

The contract in `packages/shared/src/api-contract.ts` currently covers the main public groups:

- platform discovery: `/api/v1/version`, `/api/v1/client/contract`;
- auth and sessions: login, refresh, logout, password reset, `/me`, `/me/sessions`, `/me/devices/logout`;
- organization and users;
- master data;
- TMS orders and assignments;
- routing, planning, tracking and execution;
- documents, file content, finance and reports;
- integrations and communications;
- mobile driver/logist/manager surfaces;
- support workspace and internal ops endpoints.

Domain-specific docs still hold detailed field-level behavior. This contract is the client-facing map that tells each client which server-owned routes it may call.

## Invariants

- API is the only owner of authorization decisions.
- Client-side permission checks are allowed only for UX hiding/disabling.
- Public session payloads expose `clientFamily`, `status`, `isExpired` and `isRevoked`, but never token hashes.
- Desktop cannot import server stores or database repositories.
- Worker jobs stay server-side and are not packaged into desktop clients.
- All clients use the same `/api/v1` domain lifecycle rules.
- LAN profile requires explicit API base URL; only `local-dev` may use loopback fallback.

## Verification

Automated coverage:

- `packages/shared/test/client-runtime.test.ts` checks client API base resolution and the shared public contract.
- `apps/api/test/public-api-contract.test.ts` checks the contract endpoint, desktop login, desktop session metadata and desktop API-only guard.
- `tools/lan-scenario-check.ts` checks the contract in a `local-lan` multi-client scenario before order/document operations.
- `apps/desktop/test/server-connection.test.mjs` checks desktop URL normalization, saved server URL metadata and web/API availability diagnostics.
- `apps/desktop/test/shell-security.test.mjs` checks Electron partition, webPreferences, navigation and preload exposure rules.
- `apps/desktop/test/offline-cache.test.mjs` checks the read-only offline cache snapshot, route allowlist, cookie forwarding, safe persistence and empty mutation queue.
- Existing web/mobile/API tests continue to call the same `/api/v1` routes and now assert the current stage marker.
