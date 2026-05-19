const { contextBridge, ipcRenderer } = require("electron");

const shouldExposeBridge = globalThis.location?.protocol === "file:";

const allowedChannels = {
  getConfig: "desktop:get-config",
  checkServer: "desktop:check-server",
  saveServerUrl: "desktop:save-server-url",
  openWeb: "desktop:open-web",
  clearSession: "desktop:clear-session",
  showConnection: "desktop:show-connection",
  refreshOfflineCache: "desktop:refresh-offline-cache",
  getOfflineStatus: "desktop:get-offline-status",
  getOfflineCache: "desktop:get-offline-cache",
  openOfflineCache: "desktop:open-offline-cache",
  runDiagnostics: "desktop:run-diagnostics",
  exportSupportLogs: "desktop:export-support-logs",
  openLogsFolder: "desktop:open-logs-folder",
  checkUpdates: "desktop:check-updates"
};

if (shouldExposeBridge) {
  const desktopBridge = {
    getConfig: () => ipcRenderer.invoke(allowedChannels.getConfig),
    checkServer: (serverUrl) => ipcRenderer.invoke(allowedChannels.checkServer, { serverUrl }),
    saveServerUrl: (serverUrl) => ipcRenderer.invoke(allowedChannels.saveServerUrl, { serverUrl }),
    openWeb: (serverUrl) => ipcRenderer.invoke(allowedChannels.openWeb, { serverUrl }),
    clearSession: () => ipcRenderer.invoke(allowedChannels.clearSession),
    showConnection: () => ipcRenderer.invoke(allowedChannels.showConnection),
    refreshOfflineCache: () => ipcRenderer.invoke(allowedChannels.refreshOfflineCache),
    getOfflineStatus: () => ipcRenderer.invoke(allowedChannels.getOfflineStatus),
    getOfflineCache: () => ipcRenderer.invoke(allowedChannels.getOfflineCache),
    openOfflineCache: () => ipcRenderer.invoke(allowedChannels.openOfflineCache),
    runDiagnostics: (serverUrl) => ipcRenderer.invoke(allowedChannels.runDiagnostics, { serverUrl }),
    exportSupportLogs: () => ipcRenderer.invoke(allowedChannels.exportSupportLogs),
    openLogsFolder: () => ipcRenderer.invoke(allowedChannels.openLogsFolder),
    checkUpdates: () => ipcRenderer.invoke(allowedChannels.checkUpdates)
  };

contextBridge.exposeInMainWorld("liner31CrmDesktop", desktopBridge);
}
