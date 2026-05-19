# Desktop Distribution

## Purpose

This document defines how `apps/desktop` becomes an installable employee client for the LAN server topology.

## Build Commands

Run from `code/`:

```bash
npm run desktop:icons
npm run desktop:pack
npm run desktop:dist
npm run desktop:dist:win
npm run desktop:dist:mac
npm run desktop:dist:all
```

- `desktop:icons` generates `apps/desktop/build/icon.png`, `icon.ico` and, on macOS, `icon.icns`.
- `desktop:pack` creates an unpacked Electron directory for smoke checks.
- `desktop:dist` creates platform artifacts for the current OS.
- `desktop:dist:win` creates the Windows x64 NSIS installer.
- `desktop:dist:mac` creates macOS universal DMG and ZIP artifacts.
- `desktop:dist:all` runs the explicit Windows and macOS artifact commands.

Validate final installers on their target OS. macOS can build the local DMG/ZIP and prepare Windows artifacts, but it is not the acceptance environment for a Windows office rollout.

## Installer Contract

- Product name: `Liner31 CRM`.
- App id: `ru.liner31.crm`.
- Windows target: NSIS x64 `.exe`.
- macOS target: ad-hoc signed universal `.dmg` plus `.zip`.
- Install mode: per-user by default.
- Start Menu/Desktop shortcut name: `Liner31 CRM`.
- User settings, desktop session and offline cache live under Electron user paths and are not reset by installer rebuilds.

## Employee Install Flow

Windows:

1. Run `Liner31 CRM-<version>-win-x64.exe`.
2. Choose the install location or keep the per-user default.
3. Start `Liner31 CRM` from the Start Menu or Desktop shortcut.
4. Enter the LAN web server address, for example `http://192.168.1.10:4200`.

macOS:

1. Open `Liner31 CRM-<version>-mac-universal.dmg`.
2. Drag `Liner31 CRM.app` into `/Applications`.
3. Start the app from Applications.
4. Enter the same LAN web server address as Windows users.

The installed desktop app is a client shell. It does not contain the company database or document source of truth; it connects to the local server API/web shell and keeps only local settings, secure session state, logs and read-only offline cache.

## macOS Signing Boundary

The current macOS build uses an ad-hoc signature for the study/local LAN project. It can be installed manually from the DMG on the developer's Mac, but it is not notarized. For a real company rollout, add Apple Developer ID signing and notarization in CI; those credentials must not be committed into the repository.

## Updates

Manual update is always supported: distribute a newer installer and run it over the installed version.

Automatic checks are disabled until an update feed is configured:

```bash
CARGORUN_DESKTOP_UPDATE_URL=http://192.168.1.10/releases/liner31-crm/
CARGORUN_DESKTOP_AUTO_UPDATE=true
```

The current auto-update implementation supports Windows NSIS and macOS DMG/ZIP update feeds through `electron-updater`. If the feed is unavailable, the app keeps running and writes the error to logs.

## Logs And Support Export

Desktop configures Electron's logs path and writes `main.log` through `electron-log`.

The user can:

- open the logs folder;
- run connection diagnostics;
- export support logs into a selected local folder.

Support export creates a `liner31-crm-support-logs-*` folder with sanitized log files and `manifest.json`. The export does not include cookies, tokens, passwords, raw document payloads or full offline cache content.

## Diagnostics

Diagnostics include:

- app name, version, platform and packaged mode;
- selected server URL and availability result;
- public API contract status;
- offline cache status and counts;
- update status;
- logs path.

Diagnostics are local and explicit. Nothing is uploaded automatically.
