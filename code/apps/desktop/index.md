# Desktop App Index

`apps/desktop` is the installed employee-client node for LAN/server mode.

## Ownership

- launches the Electron desktop shell;
- shows and validates the local server connection screen;
- stores the configured web shell server URL;
- opens the current web interface inside the desktop window;
- owns desktop session handling through a token-store interface;
- owns read-only offline cache for reference data, recent orders and document metadata;
- owns desktop packaging, Windows/macOS installer configuration, logs, diagnostics and update checks;
- calls only public `/api/v1/*` routes;
- may later own deeper diagnostics and local opened-document byte cache.

## Boundaries

- no direct PostgreSQL, Redis, MinIO/S3 or document-folder access;
- no role or permission enforcement in the desktop client;
- no bearer or refresh tokens in renderer `localStorage`, `sessionStorage` or plain files;
- no offline domain mutations or conflict-resolution queue;
- no primary document storage on employee workstations;
- no automatic support upload without explicit user action;
- no update feed secrets in renderer code;
- domain mutations go through `DesktopApiClient.request()`.

## Files

```text
apps/desktop
├── build
│   ├── icon.ico                # generated Windows installer/app icon
│   ├── icon.icns               # generated macOS installer/app icon
│   ├── icon.png                # generated app icon source artifact
│   └── README.md               # icon generation note
├── main
│   ├── auto-update.mjs         # manual/auto update policy over electron-updater
│   ├── desktop-log.mjs         # electron-log setup and sanitized support export
│   ├── main.mjs                # Electron lifecycle, window, IPC and navigation guard
│   ├── offline-cache.mjs       # read-only cache snapshot over allowlisted web shell API routes
│   ├── preload.cjs             # narrow contextBridge API for renderer
│   ├── server-connection.mjs   # URL persistence and server availability checks
│   ├── shell-security.mjs      # Electron session, navigation and bridge rules
│   └── support-diagnostics.mjs # local diagnostic snapshot
├── renderer
│   ├── connect.html            # connection screen
│   ├── connect.css             # connection screen styles
│   ├── connect.js              # connection screen orchestration
│   ├── offline.html            # read-only offline cache screen
│   ├── offline.css             # offline cache screen styles
│   └── offline.js              # offline cache rendering and refresh actions
├── src
│   ├── config.ts               # desktop runtime config and data-source guard
│   ├── api-client.ts           # API-only desktop client adapter
│   └── index.ts                # public exports for tests and future shell runtime
└── test
    ├── auto-update.test.mjs
    ├── offline-cache.test.mjs
    ├── server-connection.test.mjs
    ├── support-diagnostics.test.mjs
    └── shell-security.test.mjs
```

## Run

Start API and web shell first:

```bash
npm run dev:api
npm run dev:web
```

Then run the desktop shell:

```bash
npm run dev:desktop
```

The desktop address should point to the web shell, for example `http://127.0.0.1:4200` in `local-dev` or `http://192.168.1.10:4200` in `local-lan`.

Build desktop resources and packages:

```bash
npm run desktop:icons
npm run desktop:pack
npm run desktop:dist:win
npm run desktop:dist:mac
```

## Stage 7 Behavior

- `main/server-connection.mjs` checks `/health`, `/api/v1/client/contract` and `/`.
- the app saves only normalized server URL metadata in Electron `userData`;
- if an API-only address is entered, the shell reports that the web interface is missing;
- successful connection loads the current web UI in the Electron window;
- no business rules are copied into desktop.

## Stage 8 Behavior

- desktop uses the current web UI as the application body;
- web UI runs inside a dedicated Electron session partition: `persist:liner31-crm-desktop-shell`;
- switching server clears cookies, localStorage, IndexedDB, CacheStorage, service workers and cache for the desktop partition;
- preload exposes `window.liner31CrmDesktop` only to the local `file://` connection screen, not to the remote web UI;
- navigation is restricted to the selected web shell origin; external HTTP/HTTPS/mailto links are opened by the OS browser;
- permissions such as camera/location/filesystem are denied by default.

## Stage 9 Behavior

- desktop keeps a read-only snapshot in Electron `userData/offline-cache.json`;
- the snapshot is refreshed by the main process through the selected web shell URL and the current HttpOnly web session cookie;
- refresh is limited to allowlisted `GET` routes: `/api/v1/me`, master-data lists, `/api/v1/orders`, order documents and order document-file metadata;
- cached master data covers vehicles, trailers, drivers, counterparties and addresses;
- cached orders are the latest `20` orders by update/create/date timestamp;
- cached document data is metadata only; file content and document source of truth remain on the server;
- the offline screen shows cached data with a clear "server unavailable" mode and does not allow editing;
- `pendingMutations` is always empty, because full offline editing and conflict resolution are intentionally out of scope;
- switching server or clearing desktop session removes the offline cache together with Electron cookies/storage.

## Stage 10 Behavior

- desktop package metadata is set to `Liner31 CRM` with stable `appId = ru.liner31.crm`;
- Windows distribution uses `electron-builder` NSIS x64 installer configuration;
- macOS distribution uses `electron-builder` DMG and ZIP universal artifacts from the same shell;
- generated icon assets live in `apps/desktop/build` and are produced by `npm run desktop:icons`;
- root scripts expose `desktop:pack`, `desktop:dist`, `desktop:dist:win`, `desktop:dist:mac` and `desktop:dist:all`;
- app logs are written through `electron-log` into Electron's logs path;
- the connection screen and app menu expose diagnostics, logs folder, support log export and update check actions;
- support export copies sanitized log files plus `manifest.json` into a user-selected folder;
- update checks are disabled until `CARGORUN_DESKTOP_UPDATE_URL` is configured;
- updater selection supports Windows NSIS and macOS DMG/ZIP feeds; manual installer update remains the fallback path.
