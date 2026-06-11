import { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } from "electron";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  OFFLINE_CACHE_FILE_NAME,
  buildOfflineCacheSnapshot,
  createCookieHeader,
  getOfflineCacheStatus,
  readOfflineCache,
  writeOfflineCache
} from "./offline-cache.mjs";
import { createAutoUpdateService } from "./auto-update.mjs";
import {
  appendDiagnosticsLog,
  configureDesktopLogging,
  exportSupportLogs
} from "./desktop-log.mjs";
import {
  DEFAULT_DESKTOP_WEB_URL,
  checkServerAvailability,
  readDesktopSettings,
  resolveInitialDesktopWebUrl,
  writeDesktopSettings
} from "./server-connection.mjs";
import {
  createLocalRuntimeManager,
  shouldAutostartLocalRuntime
} from "./local-runtime.mjs";
import {
  formatDiagnosticsSummary,
  runDesktopDiagnostics
} from "./support-diagnostics.mjs";
import {
  DESKTOP_SESSION_PARTITION,
  createDesktopWebPreferences,
  hasShellOriginChanged,
  isAllowedShellNavigation,
  isSafeExternalUrl
} from "./shell-security.mjs";
import { logWindowEvent, revealWindowIfNeeded } from "./window-lifecycle.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rendererEntry = join(__dirname, "../renderer/connect.html");
const offlineEntry = join(__dirname, "../renderer/offline.html");
const appIconPath = join(__dirname, "../renderer/brand-logo-mark.png");
const preloadPath = join(__dirname, "preload.cjs");

let mainWindow = null;
let currentServerUrl = null;
let ipcRegistered = false;
let desktopLog = null;
let updateService = null;
let localRuntime = null;
let appQuitInProgress = false;

app.setName("Liner31 CRM");
app.setAppUserModelId?.("ru.liner31.crm");

await app.whenReady();
desktopLog = configureDesktopLogging(app);
updateService = createAutoUpdateService({
  app,
  logger: desktopLog.logger
});
localRuntime = createLocalRuntimeManager({
  app,
  logger: desktopLog.logger,
  checkServer: checkServerAvailability
});
registerIpcHandlers();
configureMenu();
await createMainWindow();
await updateService.checkOnStartup();

app.on("activate", async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createMainWindow();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", (event) => {
  if (appQuitInProgress) return;
  appQuitInProgress = true;
  event.preventDefault();
  Promise.resolve()
    .then(() => localRuntime?.stop())
    .catch((error) => {
      desktopLog?.logger.warn("Desktop local runtime stop failed during quit", error);
    })
    .finally(() => {
      app.quit();
    });
});

async function createMainWindow() {
  const defaultServerUrl = resolveInitialDesktopWebUrl();
  const settings = await readDesktopSettings(settingsPath(), defaultServerUrl);
  let startupUrl = null;
  let connectAutoOpen = true;
  const preferredServerUrl = shouldAutostartLocalRuntime(defaultServerUrl)
    ? defaultServerUrl
    : settings.serverUrl;

  try {
    const localRuntimeState = await localRuntime?.ensureRunning(preferredServerUrl);
    if (localRuntimeState?.serverUrl) {
      startupUrl = localRuntimeState.serverUrl;
      currentServerUrl = localRuntimeState.serverUrl;
    }
  } catch (error) {
    desktopLog?.logger.warn("Desktop local runtime autostart failed", error);
    currentServerUrl = preferredServerUrl;
    connectAutoOpen = false;
  }

  currentServerUrl = currentServerUrl ?? startupUrl ?? preferredServerUrl;
  configureDesktopSession();

  mainWindow = new BrowserWindow({
    title: "Liner31 CRM",
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: "#00002e",
    icon: appIconPath,
    show: true,
    webPreferences: createDesktopWebPreferences(preloadPath)
  });

  mainWindow.once("ready-to-show", () => {
    revealMainWindow("ready-to-show");
  });

  mainWindow.once("show", () => {
    logWindowEvent(desktopLog?.logger, "show");
  });

  mainWindow.on("closed", () => {
    logWindowEvent(desktopLog?.logger, "closed");
    mainWindow = null;
  });

  mainWindow.webContents.once("did-finish-load", () => {
    revealMainWindow("did-finish-load");
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl) => {
    desktopLog?.logger.warn("Desktop main window load failed", {
      errorCode,
      errorDescription,
      validatedUrl
    });
    revealMainWindow("did-fail-load");
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    desktopLog?.logger.error("Desktop renderer process gone", details);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (isAllowedNavigation(targetUrl)) return;
    event.preventDefault();
    openExternalSafely(targetUrl);
  });

  if (startupUrl) {
    await mainWindow.loadURL(startupUrl);
    revealMainWindow("load-url-resolved");
    return;
  }

  if (connectAutoOpen) {
    await mainWindow.loadFile(rendererEntry, {
      query: {
        autoOpen: "1"
      }
    });
  } else {
    await mainWindow.loadFile(rendererEntry);
  }
  revealMainWindow("load-file-resolved");
}

function configureDesktopSession() {
  const desktopSession = session.fromPartition(DESKTOP_SESSION_PARTITION);
  desktopSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
}

function registerIpcHandlers() {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.handle("desktop:get-config", async () => {
    const fallbackServerUrl = resolveInitialDesktopWebUrl();
    const settings = await readDesktopSettings(settingsPath(), fallbackServerUrl);
    const activeLocalServerUrl = localRuntime?.getServerUrl();
    currentServerUrl = currentServerUrl ?? activeLocalServerUrl ?? settings.serverUrl;
    return {
      serverUrl: currentServerUrl,
      defaultServerUrl: activeLocalServerUrl ?? DEFAULT_DESKTOP_WEB_URL,
      offline: await getOfflineCacheStatus(offlineCachePath()),
      desktop: desktopInfo(),
      update: updateService.getStatus()
    };
  });

  ipcMain.handle("desktop:check-server", async (_event, input) => {
    return await checkServerAvailability(input?.serverUrl);
  });

  ipcMain.handle("desktop:save-server-url", async (_event, input) => {
    const settings = await writeDesktopSettings(settingsPath(), {
      serverUrl: input?.serverUrl
    });
    currentServerUrl = settings.serverUrl;
    return settings;
  });

  ipcMain.handle("desktop:open-web", async (_event, input) => {
    return await openCabinet({ serverUrl: input?.serverUrl });
  });

  ipcMain.handle("desktop:refresh-offline-cache", async () => {
    return await refreshOfflineCache();
  });

  ipcMain.handle("desktop:get-offline-status", async () => {
    return await getOfflineCacheStatus(offlineCachePath());
  });

  ipcMain.handle("desktop:get-offline-cache", async () => {
    return await readOfflineCache(offlineCachePath());
  });

  ipcMain.handle("desktop:open-offline-cache", async () => {
    await mainWindow?.loadFile(offlineEntry);
    return { ok: true };
  });

  ipcMain.handle("desktop:run-diagnostics", async (_event, input) => {
    return await runDiagnostics(input?.serverUrl ?? currentServerUrl);
  });

  ipcMain.handle("desktop:export-support-logs", async () => {
    return await exportSupportLogsWithDialog();
  });

  ipcMain.handle("desktop:open-logs-folder", async () => {
    const error = await shell.openPath(desktopLog.logsPath);
    return {
      ok: !error,
      logsPath: desktopLog.logsPath,
      error: error || null
    };
  });

  ipcMain.handle("desktop:check-updates", async () => {
    return await updateService.checkForUpdates();
  });

  ipcMain.handle("desktop:clear-session", async () => {
    const result = await openCabinet({ clearSession: true, clearOfflineCache: true });
    if (!result.ok) await mainWindow?.loadFile(rendererEntry);
    return { ok: true };
  });

  ipcMain.handle("desktop:show-connection", async () => {
    const result = await openCabinet();
    if (!result.ok) await mainWindow?.loadFile(rendererEntry);
    return { ok: true };
  });
}

function configureMenu() {
  const template = [
    {
      label: "Liner31 CRM",
      submenu: [
        {
          label: "Открыть кабинет",
          click: async () => {
            const result = await openCabinet();
            if (!result.ok) await mainWindow?.loadFile(rendererEntry);
          }
        },
        {
          label: "Выйти из аккаунта",
          click: async () => {
            const result = await openCabinet({ clearSession: true, clearOfflineCache: true });
            if (!result.ok) await mainWindow?.loadFile(rendererEntry);
          }
        },
        {
          label: "Обновить сохраненные данные",
          click: async () => {
            await refreshOfflineCacheWithDialog();
          }
        },
        {
          label: "Сохраненные данные",
          click: async () => {
            await mainWindow?.loadFile(offlineEntry);
          }
        },
        {
          label: "Проверить обновления",
          click: async () => {
            await checkUpdatesWithDialog();
          }
        },
        { role: "reload", label: "Обновить окно" },
        { type: "separator" },
        { role: "quit", label: "Выйти" }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function settingsPath() {
  return join(app.getPath("userData"), "desktop-settings.json");
}

function offlineCachePath() {
  return join(app.getPath("userData"), OFFLINE_CACHE_FILE_NAME);
}

async function refreshOfflineCache() {
  const serverUrl = currentServerUrl ?? (await readDesktopSettings(settingsPath(), resolveInitialDesktopWebUrl())).serverUrl;
  const cookieHeader = await readDesktopCookieHeader(serverUrl);
  const snapshot = await buildOfflineCacheSnapshot(serverUrl, {
    cookieHeader
  });
  await writeOfflineCache(offlineCachePath(), snapshot);
  return await getOfflineCacheStatus(offlineCachePath());
}

async function refreshOfflineCacheWithDialog() {
  try {
    const status = await refreshOfflineCache();
    desktopLog.logger.info("Offline cache refreshed", status.counts);
    await dialog.showMessageBox(mainWindow, {
      type: "info",
      message: "Сохраненные данные обновлены",
      detail: `Заявки: ${status.counts.orders}; документы: ${status.counts.documents}; файлы: ${status.counts.files}.`
    });
  } catch (error) {
    desktopLog.logger.warn("Offline cache refresh failed", error);
    await dialog.showMessageBox(mainWindow, {
      type: "warning",
      message: "Сохраненные данные не обновлены",
      detail: error instanceof Error ? error.message : "Кабинет временно недоступен."
    });
  }
}

async function readDesktopCookieHeader(serverUrl) {
  const desktopSession = session.fromPartition(DESKTOP_SESSION_PARTITION);
  const cookies = await desktopSession.cookies.get({
    url: serverUrl
  });
  return createCookieHeader(cookies);
}

async function runDiagnostics(serverUrl) {
  const report = await runDesktopDiagnostics({
    serverUrl,
    checkConnection: checkServerAvailability,
    getOfflineStatus: () => getOfflineCacheStatus(offlineCachePath()),
    getUpdateStatus: () => updateService.getStatus(),
    desktop: desktopInfo(),
    logsPath: desktopLog.logsPath
  });
  await appendDiagnosticsLog(app, report);
  desktopLog.logger.info("Desktop diagnostics completed", {
    ok: report.ok,
    serverUrl: report.serverUrl,
    code: report.connection?.code
  });
  return report;
}

async function runDiagnosticsWithDialog() {
  const report = await runDiagnostics(currentServerUrl);
  await dialog.showMessageBox(mainWindow, {
    type: report.ok ? "info" : "warning",
    message: report.ok ? "Диагностика пройдена" : "Диагностика нашла проблему",
    detail: formatDiagnosticsSummary(report)
  });
}

async function openCabinet(options = {}) {
  if (options.clearSession) {
    await clearDesktopSession({ clearOfflineCache: Boolean(options.clearOfflineCache) });
  }

  const fallbackServerUrl = resolveInitialDesktopWebUrl();
  const preferredServerUrl = options.serverUrl ?? currentServerUrl ?? fallbackServerUrl;
  let targetServerUrl = preferredServerUrl;

  try {
    const localRuntimeState = await localRuntime?.ensureRunning(preferredServerUrl);
    if (localRuntimeState?.serverUrl) {
      targetServerUrl = localRuntimeState.serverUrl;
    }
  } catch (error) {
    desktopLog?.logger.warn("Desktop local runtime open failed", error);
  }

  const result = await checkServerAvailability(targetServerUrl);
  if (!result.ok) return result;

  if (hasShellOriginChanged(currentServerUrl, result.serverUrl)) {
    await clearDesktopSession({ clearOfflineCache: true });
  }
  await writeDesktopSettings(settingsPath(), {
    serverUrl: result.serverUrl
  });
  currentServerUrl = result.serverUrl;
  await mainWindow?.loadURL(result.serverUrl);
  return result;
}

async function exportSupportLogsWithDialog() {
  const destination = await dialog.showOpenDialog(mainWindow, {
    title: "Куда экспортировать логи Liner31 CRM",
    properties: ["openDirectory", "createDirectory"]
  });
  if (destination.canceled || destination.filePaths.length === 0) {
    return {
      ok: false,
      canceled: true
    };
  }

  const result = await exportSupportLogs(app, destination.filePaths[0]);
  desktopLog.logger.info("Support logs exported", {
    exportDir: result.exportDir,
    fileCount: result.fileCount
  });
  await dialog.showMessageBox(mainWindow, {
    type: "info",
    message: "Логи экспортированы",
    detail: `${result.exportDir}\nФайлов: ${result.fileCount}.`
  });
  return result;
}

async function checkUpdatesWithDialog() {
  const status = await updateService.checkForUpdates();
  await dialog.showMessageBox(mainWindow, {
    type: status.state === "error" ? "warning" : "info",
    message: "Проверка обновлений",
    detail: status.message
  });
  return status;
}

async function clearDesktopSession(options = {}) {
  const desktopSession = session.fromPartition(DESKTOP_SESSION_PARTITION);
  await desktopSession.clearStorageData({
    storages: [
      "cookies",
      "localstorage",
      "indexdb",
      "cachestorage",
      "serviceworkers",
      "filesystem"
    ]
  });
  await desktopSession.clearCache();
  if (options.clearOfflineCache) {
    await rm(offlineCachePath(), { force: true });
  }
  desktopLog.logger.info("Desktop session cleared", {
    clearOfflineCache: Boolean(options.clearOfflineCache)
  });
}

async function returnToConnectionScreen(options = {}) {
  if (options.clearSession) {
    await clearDesktopSession({ clearOfflineCache: Boolean(options.clearOfflineCache) });
  }
  const result = await openCabinet();
  if (!result.ok) await mainWindow?.loadFile(rendererEntry);
}

function isAllowedNavigation(targetUrl) {
  return isAllowedShellNavigation(targetUrl, currentServerUrl);
}

function openExternalSafely(targetUrl) {
  if (isSafeExternalUrl(targetUrl)) {
    shell.openExternal(targetUrl);
  }
}

function desktopInfo() {
  return {
    appName: app.getName(),
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    logsPath: desktopLog?.logsPath ?? app.getPath("logs")
  };
}

function revealMainWindow(reason) {
  revealWindowIfNeeded(mainWindow, desktopLog?.logger, reason);
}
