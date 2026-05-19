export const DESKTOP_SESSION_PARTITION = "persist:liner31-crm-desktop-shell";

export function createDesktopWebPreferences(preloadPath) {
  return {
    preload: preloadPath,
    partition: DESKTOP_SESSION_PARTITION,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false
  };
}

export function shouldExposeDesktopBridge(locationLike = globalThis.location) {
  return locationLike?.protocol === "file:";
}

export function isAllowedShellNavigation(targetUrl, currentServerUrl) {
  try {
    const target = new URL(targetUrl);
    if (target.protocol === "file:") return true;
    if (target.protocol !== "http:" && target.protocol !== "https:") return false;
    if (!currentServerUrl) return false;
    return target.origin === new URL(normalizeShellOrigin(currentServerUrl)).origin;
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(targetUrl) {
  try {
    const target = new URL(targetUrl);
    return target.protocol === "http:" || target.protocol === "https:" || target.protocol === "mailto:";
  } catch {
    return false;
  }
}

export function hasShellOriginChanged(previousServerUrl, nextServerUrl) {
  if (!previousServerUrl) return false;
  try {
    return new URL(normalizeShellOrigin(previousServerUrl)).origin !== new URL(normalizeShellOrigin(nextServerUrl)).origin;
  } catch {
    return true;
  }
}

function normalizeShellOrigin(value) {
  const url = new URL(value);
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.toString();
}
