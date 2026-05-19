# Security Audit 2026-05-13

## Scope

- `apps/api`
- `apps/web`
- `apps/mobile`
- `tools/lint.ts`
- runtime file-backed storage paths

## Fixed in this pass

### 1. Request-body abuse / memory pressure

- Added a global JSON body limit with `413 PAYLOAD_TOO_LARGE`.
- Centralized oversized-body handling via `sendBodyReadError`.
- Files:
  - `apps/api/src/http.ts`
  - route helpers in API domains

### 2. Spoofable request correlation

- Stopped trusting client-supplied `x-request-id`.
- Request ids are now server-generated only.
- File:
  - `apps/api/src/telemetry.ts`

### 3. Rate-limit bypass through spoofed proxy headers

- `x-forwarded-for` is ignored unless `CARGORUN_TRUST_PROXY=true`.
- Applied the same auth rate limit to all mobile login endpoints.
- Files:
  - `apps/api/src/core/rate-limit.ts`
  - `apps/api/src/mobile-driver/routes.ts`
  - `apps/api/src/mobile-logist/routes.ts`
  - `apps/api/src/mobile-manager/routes.ts`

### 4. Password reset token leakage

- Reset debug payload is no longer exposed by default.
- It now requires explicit `CARGORUN_EXPOSE_DEBUG_RESET_TOKEN=true`.
- File:
  - `apps/api/src/core/routes.ts`

### 5. File-backed object storage traversal

- Removed user-controlled filename from `storageKey`.
- Added filename sanitization at the Core layer.
- Added containment checks for file-backed object storage paths.
- Files:
  - `apps/api/src/core/store.ts`
  - `apps/api/src/core/object-storage.ts`

### 6. Static shell hardening

- Closed path traversal in web/mobile static servers.
- Missing assets now return `404` instead of silently serving `index.html`.
- Added basic hardening headers.
- Mobile proxy now returns structured `502` on upstream failure and enforces request-body size limits.
- Files:
  - `apps/web/server.ts`
  - `apps/mobile/server.ts`

### 7. Runtime artifact hygiene

- Added `.liner31-crm-data/` to `.gitignore`.
- Excluded runtime artifacts from the custom lint walker.
- Files:
  - `.gitignore`
  - `tools/lint.ts`

### 8. Minor frontend escaping hardening

- Mobile `escapeHtml()` now escapes apostrophes too.
- File:
  - `apps/mobile/public/app.js`

### 9. Demo seed gating

- Demo users remain available only for `local` / `test` runtime by default.
- `CARGORUN_ENABLE_DEMO_SEED` can override that policy explicitly.
- API startup now fails if demo seed is enabled in a production-like environment.
- File:
  - `apps/api/src/core/store.ts`

### 10. Secret persistence at rest

- File-backed persistence no longer stores raw access tokens, refresh tokens, invitation tokens or password reset tokens.
- Session, invitation and password-reset records persist only token hashes and rebuild lookup indices on load.
- Older snapshots with raw tokens are upgraded on read.
- Files:
  - `apps/api/src/core/security.ts`
  - `apps/api/src/core/types.ts`
  - `apps/api/src/core/store.ts`
  - `apps/api/src/core/persistence.ts`
  - `db/migrations/0004_core_platform.sql`

### 11. Browser auth hardening

- Web and mobile shells no longer store bearer tokens in `localStorage`.
- Same-origin shell proxies keep upstream tokens in server-side memory and expose only HttpOnly session cookies to the browser.
- Shell proxies retry once through refresh flow and clear the cookie/session on failure.
- Files:
  - `packages/shared/src/browser-shell.ts`
  - `apps/web/server.ts`
  - `apps/mobile/server.ts`
  - `apps/web/public/session-client.js`
  - `apps/web/public/app.js`
  - `apps/mobile/public/app.js`

### 12. Internal-only readiness and metrics

- `/ready` and `/metrics` are now restricted to loopback callers or requests with internal auth token.
- External callers receive `404`.
- Files:
  - `apps/api/src/routes.ts`
  - `apps/api/src/config.ts`
  - `apps/api/src/index.ts`

### 13. Shared route-body parsing

- Duplicated request-body helpers were replaced with shared `readBodyOr400` / `readObjectBodyOr400`.
- Object-only endpoints now reject arrays and `null` payloads with a `400`.
- Files:
  - `apps/api/src/http.ts`
  - API route modules under `apps/api/src/*/routes.ts`
  - `apps/api/test/fuel-routes.test.ts`

### 14. Web shell decomposition

- Extracted browser shell state factories, catalogs, display helpers and generic browser utilities out of the main web app file.
- New leaf modules reduce cross-branch coupling and narrow the review surface for future UI hardening.
- Files:
  - `apps/web/public/app-catalogs.js`
  - `apps/web/public/app-display.js`
  - `apps/web/public/app-state.js`
  - `apps/web/public/app-utils.js`
  - `apps/web/public/app.js`

## Current audit status

- No unresolved high-severity findings from the previous audit remain in code.
- No unresolved medium-severity findings from the previous audit remain in code.
- Dependency-audit limitation is removed: repository now includes `package-lock.json`, and `npm audit --workspaces` is actionable.

## Follow-up refactors

1. Continue decomposing `apps/web/public/app.js` by feature branch (`orders`, `documents`, `integrations`, `support`) to improve ownership and review speed.
2. Add integration tests that exercise web/mobile shell cookie sessions end-to-end across login, refresh and logout paths.
3. When production deployment is introduced, back the shell session stores with a bounded shared session backend instead of process memory.

## Verification

- `npm --prefix cargorun/code run lint`
- `node --test cargorun/code/apps/api/test/core-store.test.ts`
- `node --test cargorun/code/apps/api/test/fuel-routes.test.ts`
- `node --test cargorun/code/apps/api/test/support-security.test.ts`
- `npm --prefix cargorun/code audit --workspaces`
- `npm --prefix cargorun/code test`
- Manual checks:
  - web shell: traversal returns `404`, missing asset returns `404`
  - mobile shell: traversal returns `404`, dead API upstream returns `502`
