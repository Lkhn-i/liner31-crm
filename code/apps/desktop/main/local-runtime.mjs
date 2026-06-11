import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOOPBACK_HOST = "127.0.0.1";
const DEFAULT_API_PORT = 4100;
const DEFAULT_WEB_PORT = 4200;
const DEFAULT_START_TIMEOUT_MS = 15000;
const DEFAULT_RETRY_INTERVAL_MS = 250;

export function shouldAutostartLocalRuntime(serverUrl, env = process.env) {
  const explicit = parseOptionalBoolean(env.CARGORUN_DESKTOP_AUTOSTART_LOCAL);
  if (explicit !== null) return explicit;
  return true;
}

export function isLoopbackServerUrl(serverUrl) {
  try {
    const url = new URL(serverUrl);
    return url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "::1";
  } catch {
    return false;
  }
}

export function resolveLocalRuntimeLayout(options = {}) {
  const isPackaged = options.isPackaged ?? false;
  const resourcesPath = options.resourcesPath ?? process.resourcesPath;
  const desktopMainDir = options.desktopMainDir ?? __dirname;
  const runtimeRoot = isPackaged
    ? join(resourcesPath, "runtime")
    : join(desktopMainDir, "../../..");

  return {
    runtimeRoot,
    apiEntry: join(runtimeRoot, "apps/api/src/index.ts"),
    webEntry: join(runtimeRoot, "apps/web/server.ts")
  };
}

export function resolveLocalRuntimeDataDir(app) {
  return join(app.getPath("userData"), "runtime-data");
}

export function resolveLocalRuntimeEnvPath(app) {
  return join(app.getPath("userData"), "runtime.env");
}

export function createLocalRuntimeManager(options) {
  const app = options?.app;
  const env = options?.env ?? process.env;
  const logger = options?.logger;
  const spawnProcess = options?.spawnProcess ?? spawn;
  const reservePort = options?.reservePort ?? reserveLoopbackPort;
  const checkServer = options?.checkServer;
  const processExecPath = options?.processExecPath ?? process.execPath;
  const readRuntimeEnvFile = options?.readRuntimeEnvFile ?? readFile;
  const runtimeLayout = options?.runtimeLayout ?? resolveLocalRuntimeLayout({
    isPackaged: app?.isPackaged,
    resourcesPath: process.resourcesPath
  });
  const startTimeoutMs = options?.startTimeoutMs ?? DEFAULT_START_TIMEOUT_MS;
  const retryIntervalMs = options?.retryIntervalMs ?? DEFAULT_RETRY_INTERVAL_MS;

  let activeServerUrl = null;
  let ownedChildren = [];
  let startPromise = null;

  return {
    ensureRunning,
    getServerUrl: () => activeServerUrl,
    stop
  };

  async function ensureRunning(preferredServerUrl) {
    if (!shouldAutostartLocalRuntime(preferredServerUrl, env)) return null;
    if (activeServerUrl) return { serverUrl: activeServerUrl, owned: ownedChildren.length > 0 };
    if (startPromise) return await startPromise;

    startPromise = startLocalRuntime(preferredServerUrl)
      .finally(() => {
        startPromise = null;
      });
    return await startPromise;
  }

  async function startLocalRuntime(preferredServerUrl) {
    const reused = await tryReuseExistingServer(preferredServerUrl);
    if (reused) {
      activeServerUrl = reused.serverUrl;
      logInfo(logger, "Reusing existing local desktop server", { serverUrl: reused.serverUrl });
      return { serverUrl: reused.serverUrl, owned: false };
    }

    const preferredWebPort = portFromServerUrl(preferredServerUrl) ?? DEFAULT_WEB_PORT;
    const apiPort = await pickAvailablePort(DEFAULT_API_PORT, []);
    const webPort = await pickAvailablePort(preferredWebPort, [apiPort]);
    const serverUrl = `http://${LOOPBACK_HOST}:${webPort}`;
    const apiBase = `http://${LOOPBACK_HOST}:${apiPort}`;
    const dataDir = resolveLocalRuntimeDataDir(app);
    const runtimeEnv = await loadLocalRuntimeEnv(app, readRuntimeEnvFile, logger);
    const sharedSpawnEnv = {
      ...process.env,
      ...env,
      ...runtimeEnv
    };
    const managedRuntimeEnv = {
      ELECTRON_RUN_AS_NODE: "1",
      CARGORUN_RUNTIME_PROFILE: "local-dev",
      CARGORUN_BIND_HOST: LOOPBACK_HOST,
      CARGORUN_WEB_BIND_HOST: LOOPBACK_HOST,
      CARGORUN_API_PORT: String(apiPort),
      CARGORUN_WEB_PORT: String(webPort),
      CARGORUN_PUBLIC_BASE_URL: apiBase,
      CARGORUN_API_BASE: apiBase,
      CARGORUN_WEB_ORIGIN: serverUrl,
      CARGORUN_DATA_DIR: dataDir
    };

    const apiChild = spawnRuntimeProcess("api", runtimeLayout.apiEntry, {
      cwd: runtimeLayout.runtimeRoot,
      env: {
        ...sharedSpawnEnv,
        ...managedRuntimeEnv,
        CARGORUN_CORE_STORE_MODE: "file",
        CARGORUN_MASTER_DATA_STORE_MODE: "file",
        CARGORUN_TMS_STORE_MODE: "file",
        CARGORUN_RUNTIME_SNAPSHOT_MODE: "file",
        CARGORUN_REPORT_JOBS_MODE: "in_process",
        CARGORUN_REPORT_JOBS_STORE: "file",
        CARGORUN_DOCUMENT_STORAGE_MODE: "local",
        CARGORUN_OBJECT_STORAGE_MODE: "file"
      }
    });
    const webChild = spawnRuntimeProcess("web", runtimeLayout.webEntry, {
      cwd: runtimeLayout.runtimeRoot,
      env: {
        ...sharedSpawnEnv,
        ...managedRuntimeEnv
      }
    });

    ownedChildren = [apiChild, webChild];

    try {
      await waitForLocalRuntime(serverUrl, {
        checkServer,
        timeoutMs: startTimeoutMs,
        intervalMs: retryIntervalMs,
        processes: ownedChildren
      });
      activeServerUrl = serverUrl;
      logInfo(logger, "Desktop local runtime started", {
        serverUrl,
        apiBase,
        runtimeRoot: runtimeLayout.runtimeRoot
      });
      return { serverUrl, apiBase, owned: true };
    } catch (error) {
      logWarn(logger, "Desktop local runtime failed to start", {
        message: error instanceof Error ? error.message : String(error),
        serverUrl,
        apiBase
      });
      await stopChildren(ownedChildren, logger);
      ownedChildren = [];
      activeServerUrl = null;
      throw error;
    }
  }

  async function tryReuseExistingServer(serverUrl) {
    if (!checkServer || !isLoopbackServerUrl(serverUrl)) return null;
    try {
      const result = await checkServer(serverUrl);
      return result?.ok ? result : null;
    } catch {
      return null;
    }
  }

  async function pickAvailablePort(preferredPort, blockedPorts) {
    if (preferredPort > 0 && !blockedPorts.includes(preferredPort)) {
      try {
        return await reservePort(preferredPort, LOOPBACK_HOST);
      } catch {
        // Fall through to an ephemeral local port.
      }
    }

    for (;;) {
      const port = await reservePort(0, LOOPBACK_HOST);
      if (!blockedPorts.includes(port)) return port;
    }
  }

  function spawnRuntimeProcess(label, scriptPath, childOptions) {
    const child = spawnProcess(processExecPath, [scriptPath], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      ...childOptions
    });

    attachChildLogging(logger, label, child.stdout, "info");
    attachChildLogging(logger, label, child.stderr, "warn");
    child.on("exit", (code, signal) => {
      logInfo(logger, `Desktop local runtime ${label} exited`, {
        code,
        signal
      });
    });
    child.on("error", (error) => {
      logWarn(logger, `Desktop local runtime ${label} process error`, {
        message: error instanceof Error ? error.message : String(error)
      });
    });
    return child;
  }

  async function stop() {
    await stopChildren(ownedChildren, logger);
    ownedChildren = [];
    activeServerUrl = null;
  }
}

export async function reserveLoopbackPort(preferredPort, host = LOOPBACK_HOST) {
  const server = createServer();

  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({
      host,
      port: preferredPort
    }, () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Failed to resolve local runtime port"));
        return;
      }
      resolve(address.port);
    });
  });

  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });

  return port;
}

async function loadLocalRuntimeEnv(app, readRuntimeEnvFile, logger) {
  if (!app?.getPath) return {};

  const envPath = resolveLocalRuntimeEnvPath(app);

  try {
    const source = await readRuntimeEnvFile(envPath, "utf8");
    return dotenv.parse(source);
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    logWarn(logger, "Desktop local runtime env file load failed", {
      envPath,
      message: error instanceof Error ? error.message : String(error)
    });
    return {};
  }
}

async function waitForLocalRuntime(serverUrl, options) {
  const checkServer = options?.checkServer;
  if (!checkServer) {
    throw new Error("Desktop local runtime requires a server availability checker");
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_START_TIMEOUT_MS;
  const intervalMs = options?.intervalMs ?? DEFAULT_RETRY_INTERVAL_MS;
  const processes = options?.processes ?? [];
  const deadline = Date.now() + timeoutMs;
  let lastMessage = null;

  while (Date.now() < deadline) {
    const exited = processes.find((process) => process.exitCode !== null);
    if (exited && exited.exitCode !== 0) {
      throw new Error(`Bundled desktop runtime exited with code ${exited.exitCode}`);
    }

    try {
      const result = await checkServer(serverUrl);
      if (result?.ok) return result;
      lastMessage = result?.message ?? null;
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : String(error);
    }

    await delay(intervalMs);
  }

  throw new Error(lastMessage ?? `Bundled desktop runtime did not become ready at ${serverUrl}`);
}

async function stopChildren(children, logger) {
  await Promise.allSettled(children.map((child) => stopChildProcess(child, logger)));
}

async function stopChildProcess(child, logger) {
  if (!child || child.exitCode !== null) return;

  await new Promise((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      resolve();
    };

    const timeout = setTimeout(() => {
      logWarn(logger, "Desktop local runtime process did not exit in time", null);
      finish();
    }, 3000);
    timeout.unref?.();

    child.once("exit", () => {
      clearTimeout(timeout);
      finish();
    });

    try {
      child.kill();
    } catch {
      clearTimeout(timeout);
      finish();
    }
  });
}

function portFromServerUrl(value) {
  try {
    const url = new URL(value);
    return url.port ? Number(url.port) : undefined;
  } catch {
    return undefined;
  }
}

function parseOptionalBoolean(value) {
  if (value == null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized) return null;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return null;
}

function attachChildLogging(logger, label, stream, level) {
  if (!stream?.on) return;
  stream.on("data", (chunk) => {
    const message = String(chunk ?? "").trim();
    if (!message) return;
    if (level === "warn") {
      logWarn(logger, `Desktop local runtime ${label}`, { output: message });
      return;
    }
    logInfo(logger, `Desktop local runtime ${label}`, { output: message });
  });
}

function logInfo(logger, message, meta) {
  logger?.info?.(message, meta ?? undefined);
}

function logWarn(logger, message, meta) {
  logger?.warn?.(message, meta ?? undefined);
}

function delay(timeoutMs) {
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, timeoutMs);
    timeout.unref?.();
  });
}
