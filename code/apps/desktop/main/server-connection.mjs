import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const DEFAULT_DESKTOP_WEB_URL = "http://127.0.0.1:4200";
export const CONNECTION_TIMEOUT_MS = 3500;

export function resolveInitialDesktopWebUrl(env = process.env) {
  return normalizeServerUrl(
    env.CARGORUN_DESKTOP_WEB_URL
      ?? env.CARGORUN_WEB_ORIGIN
      ?? DEFAULT_DESKTOP_WEB_URL
  );
}

export function normalizeServerUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("Server URL is required");

  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error("Server URL must be a valid URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Server URL must use http or https");
  }

  url.username = "";
  url.password = "";
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

export async function readDesktopSettings(filePath, fallbackServerUrl = DEFAULT_DESKTOP_WEB_URL) {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return {
      serverUrl: normalizeServerUrl(parsed.serverUrl ?? fallbackServerUrl)
    };
  } catch {
    return {
      serverUrl: normalizeServerUrl(fallbackServerUrl)
    };
  }
}

export async function writeDesktopSettings(filePath, settings) {
  const payload = {
    serverUrl: normalizeServerUrl(settings.serverUrl),
    updatedAt: new Date().toISOString()
  };
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

export async function checkServerAvailability(inputUrl, options = {}) {
  const serverUrl = normalizeServerUrl(inputUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? CONNECTION_TIMEOUT_MS;

  try {
    const [health, contract, webRoot] = await Promise.all([
      fetchWithTimeout(fetchImpl, new URL("/health", serverUrl), timeoutMs),
      fetchWithTimeout(fetchImpl, new URL("/api/v1/client/contract", serverUrl), timeoutMs),
      fetchWithTimeout(fetchImpl, new URL("/", serverUrl), timeoutMs)
    ]);

    if (!health.ok) {
      return failedCheck(serverUrl, "HEALTH_FAILED", `Сервер ответил на /health со статусом ${health.status}.`);
    }

    if (!contract.ok) {
      return failedCheck(serverUrl, "API_CONTRACT_FAILED", `Публичный API-контракт недоступен: HTTP ${contract.status}.`);
    }

    const contractPayload = await safeJson(contract);
    if (!contractPayload?.contractVersion || !Array.isArray(contractPayload.routes)) {
      return failedCheck(serverUrl, "API_CONTRACT_INVALID", "Ответ API не похож на Liner31 CRM-compatible сервер.");
    }

    const contentType = webRoot.headers.get("content-type") ?? "";
    if (!webRoot.ok || !contentType.includes("text/html")) {
      return failedCheck(
        serverUrl,
        "WEB_UI_NOT_FOUND",
        "API доступен, но web-интерфейс не найден. Укажите адрес web shell, например http://192.168.1.10:4200."
      );
    }

    return {
      ok: true,
      serverUrl,
      healthStatus: health.status,
      contractVersion: contractPayload.contractVersion,
      routeCount: contractPayload.routes.length,
      stage: contractPayload.stage
    };
  } catch (error) {
    return failedCheck(
      serverUrl,
      "SERVER_NOT_FOUND",
      error instanceof Error ? error.message : "Сервер не найден."
    );
  }
}

async function fetchWithTimeout(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json, text/html;q=0.9, */*;q=0.8"
      }
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function safeJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function failedCheck(serverUrl, code, message) {
  return {
    ok: false,
    serverUrl,
    code,
    message
  };
}
