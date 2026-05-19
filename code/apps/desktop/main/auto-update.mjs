export const DEFAULT_UPDATE_STATUS = {
  state: "not_configured",
  message: "Канал обновлений не настроен.",
  checkedAt: null
};

export function resolveUpdateConfig(env = process.env) {
  const updateFeedUrl = normalizeOptionalUrl(env.CARGORUN_DESKTOP_UPDATE_URL);
  return {
    updateFeedUrl,
    autoCheck: parseBoolean(env.CARGORUN_DESKTOP_AUTO_UPDATE),
    allowPrerelease: parseBoolean(env.CARGORUN_DESKTOP_ALLOW_PRERELEASE)
  };
}

export function createAutoUpdateService(options = {}) {
  const logger = options.logger ?? console;
  const platform = options.platform ?? process.platform;
  const app = options.app ?? {
    isPackaged: false,
    getVersion: () => "0.0.0"
  };
  const config = options.config ?? resolveUpdateConfig(options.env);
  let updaterPromise = null;
  let lastStatus = config.updateFeedUrl
    ? status("idle", "Канал обновлений настроен.")
    : { ...DEFAULT_UPDATE_STATUS };

  return {
    getConfig: () => ({ ...config }),
    getStatus: () => ({ ...lastStatus }),
    async checkOnStartup() {
      if (!config.autoCheck || !app.isPackaged) return { ...lastStatus };
      return await this.checkForUpdates();
    },
    async checkForUpdates() {
      if (!config.updateFeedUrl) {
        lastStatus = status("not_configured", "Укажите CARGORUN_DESKTOP_UPDATE_URL для проверки обновлений.");
        return { ...lastStatus };
      }
      if (!isSupportedUpdaterPlatform(platform)) {
        lastStatus = status("unsupported", "Автообновление поддерживается только для Windows NSIS и macOS DMG/ZIP сборок.");
        return { ...lastStatus };
      }

      try {
        const updater = await resolveUpdater();
        lastStatus = status("checking", "Проверяем обновления...");
        const result = await updater.checkForUpdates();
        lastStatus = status(
          result?.updateInfo ? "available" : "not_available",
          result?.updateInfo
            ? `Доступна версия ${result.updateInfo.version}.`
            : "Новых обновлений нет.",
          result?.updateInfo
        );
        return { ...lastStatus };
      } catch (error) {
        lastStatus = status("error", error instanceof Error ? error.message : "Проверка обновлений не выполнена.");
        logger.warn?.("Desktop update check failed", error);
        return { ...lastStatus };
      }
    }
  };

  async function resolveUpdater() {
    updaterPromise ??= createUpdater({ ...options, config, logger });
    return await updaterPromise;
  }
}

async function createUpdater(options) {
  if (options.updaterFactory) return await options.updaterFactory(options.config);
  const electronUpdater = await import("electron-updater");
  const Updater = resolveUpdaterConstructor(electronUpdater, options.platform);
  const updater = new Updater({
    provider: "generic",
    url: options.config.updateFeedUrl
  });
  updater.autoDownload = false;
  updater.allowPrerelease = options.config.allowPrerelease;
  updater.logger = options.logger;
  updater.on("checking-for-update", () => options.logger.info?.("Checking for desktop update"));
  updater.on("update-available", (info) => options.logger.info?.("Desktop update available", info));
  updater.on("update-not-available", (info) => options.logger.info?.("Desktop update not available", info));
  updater.on("error", (error) => options.logger.warn?.("Desktop updater error", error));
  return updater;
}

function isSupportedUpdaterPlatform(platform) {
  return platform === "win32" || platform === "darwin";
}

function resolveUpdaterConstructor(electronUpdater, platform) {
  const exportName = platform === "darwin" ? "MacUpdater" : "NsisUpdater";
  const Updater = electronUpdater[exportName] ?? electronUpdater.default?.[exportName];
  if (!Updater) {
    throw new Error(`electron-updater does not export ${exportName}`);
  }
  return Updater;
}

function status(state, message, updateInfo = null) {
  return {
    state,
    message,
    updateInfo,
    checkedAt: new Date().toISOString()
  };
}

function normalizeOptionalUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("CARGORUN_DESKTOP_UPDATE_URL must use http or https");
  }
  return url.toString().replace(/\/?$/, "/");
}

function parseBoolean(value) {
  return ["1", "true", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());
}
