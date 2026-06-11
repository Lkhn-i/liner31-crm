import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  InMemorySessionStore,
  ProxyBodyTooLargeError,
  clearCookie,
  contentTypeForPath,
  parseCookies,
  readRequestBody,
  resolveBodyLimitBytes,
  resolvePublicPath,
  serializeCookie,
  stripAuthTokens,
  writeJson,
  writeResponse
} from "../../packages/shared/src/browser-shell.ts";
import { defaultBindHostForProfile, resolveClientApiBase, resolveRuntimeProfile } from "../../packages/shared/src/runtime-profile.ts";

type WebShellSession = {
  accessToken: string;
  refreshToken: string;
  payload: Record<string, unknown>;
};

const port = Number(process.env.CARGORUN_WEB_PORT ?? 4200);
const runtimeProfile = resolveRuntimeProfile();
const host = process.env.CARGORUN_WEB_BIND_HOST ?? process.env.CARGORUN_BIND_HOST ?? defaultBindHostForProfile(runtimeProfile);
const apiBase = resolveClientApiBase(process.env, runtimeProfile);
const serverDir = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(serverDir, "public");
const indexPath = resolve(publicDir, "index.html");
const maxProxyBodyBytes = resolveBodyLimitBytes(process.env);
const secureCookies = process.env.CARGORUN_SECURE_COOKIES === "true";
const sessionCookieName = "liner31_crm_web_session";
const sessionStore = new InMemorySessionStore<WebShellSession>();
const shellSecurity = { allowYandexMaps: true };

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response, url);
    return;
  }

  if (url.pathname === "/health") {
    writeJson(response, 200, { status: "ok", service: "liner31-crm-web" });
    return;
  }

  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = resolvePublicPath(publicDir, requestedPath);
  if (!filePath) {
    writeResponse(response, 404, "Страница не найдена.", "text/plain; charset=utf-8", { security: shellSecurity });
    return;
  }

  try {
    const content = await readFile(filePath);
    writeResponse(response, 200, content, contentTypeForPath(filePath), { security: shellSecurity });
  } catch {
    if (extname(requestedPath)) {
      writeResponse(response, 404, "Файл не найден.", "text/plain; charset=utf-8", { security: shellSecurity });
      return;
    }

    const index = await readFile(indexPath);
    writeResponse(response, 200, index, "text/html; charset=utf-8", { security: shellSecurity });
  }
});

server.listen(port, host, () => {
  console.log(JSON.stringify({ level: "info", service: "liner31-crm-web", message: "web started", runtimeProfile, host, port, apiBase }));
});

async function handleApi(request: IncomingMessage, response: ServerResponse, url: URL) {
  try {
    if (isSessionBootstrapRoute(url.pathname, request.method)) {
      await handleSessionBootstrap(request, response, url);
      return;
    }

    if (url.pathname === "/api/v1/auth/logout" && request.method === "POST") {
      await handleLogout(request, response, url);
      return;
    }

    if (url.pathname === "/api/v1/auth/refresh" && request.method === "POST") {
      await handleSessionRefresh(request, response);
      return;
    }

    if (url.pathname === "/api/v1/maps/config" && request.method === "GET") {
      handleMapsConfig(response);
      return;
    }

    await proxyApi(request, response, url);
  } catch (error) {
    if (error instanceof ProxyBodyTooLargeError) {
      writeJson(response, 413, {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: error.message
        }
      });
      return;
    }

    writeJson(response, 502, {
        error: {
          code: "API_PROXY_FAILED",
          message: error instanceof Error && error.message ? error.message : "Не удалось связаться с сервером приложения."
        }
      });
  }
}

function handleMapsConfig(response: ServerResponse) {
  const apiKey = (
    process.env.CARGORUN_YANDEX_MAPS_BROWSER_KEY ??
    process.env.CARGORUN_YANDEX_MAPS_API_KEY ??
    process.env.YANDEX_MAPS_BROWSER_KEY ??
    process.env.YANDEX_MAPS_API_KEY ??
    ""
  ).trim();
  const scriptUrl = (process.env.CARGORUN_YANDEX_MAPS_SCRIPT_URL ?? "https://api-maps.yandex.ru/v3/").trim();
  writeJson(response, 200, {
    provider: "yandex_maps",
    enabled: Boolean(apiKey),
    apiKey,
    lang: process.env.CARGORUN_YANDEX_MAPS_LANG ?? "ru_RU",
    scriptUrl,
    csp: true
  });
}

async function handleSessionBootstrap(request: IncomingMessage, response: ServerResponse, url: URL) {
  const body = await readRequestBody(request, maxProxyBodyBytes);
  const proxied = await fetchUpstream(url, request.method ?? "GET", body, undefined);
  const payload = await readJsonPayload(proxied);
  if (!proxied.ok || !hasSessionTokens(payload)) {
    await writeUpstreamResponse(response, proxied, payload);
    return;
  }

  const shellSession = upsertSession(request, payload);
  writeJson(response, proxied.status, stripAuthTokens(payload), {
    "set-cookie": serializeCookie(sessionCookieName, shellSession.sessionId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: secureCookies,
      path: "/",
      maxAgeSec: shellSession.maxAgeSec
    })
  });
}

async function handleSessionRefresh(request: IncomingMessage, response: ServerResponse) {
  const shellSession = readShellSession(request);
  if (!shellSession) {
    writeJson(response, 401, {
      error: {
        code: "AUTH_REQUIRED",
        message: "Session cookie is missing or expired"
      }
    });
    return;
  }

  const payload = await refreshShellSession(shellSession);
  if (!payload) {
    clearShellSession(request, response);
    writeJson(response, 401, {
      error: {
        code: "REFRESH_FAILED",
        message: "Refresh token is invalid, expired or revoked"
      }
    });
    return;
  }

  const nextShellSession = upsertSession(request, payload);
  writeJson(response, 200, stripAuthTokens(payload), {
    "set-cookie": serializeCookie(sessionCookieName, shellSession.sessionId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: secureCookies,
      path: "/",
      maxAgeSec: nextShellSession.maxAgeSec
    })
  });
}

async function handleLogout(request: IncomingMessage, response: ServerResponse, url: URL) {
  const shellSession = readShellSession(request);
  if (shellSession) {
    try {
      await fetchUpstream(url, "POST", null, shellSession.accessToken);
    } catch {
      // Ignore upstream transport errors; local cookie cleanup is authoritative for the shell.
    }
  }
  clearShellSession(request, response);
  writeJson(response, 200, { status: "ok" });
}

async function proxyApi(request: IncomingMessage, response: ServerResponse, url: URL) {
  const body = await readRequestBody(request, maxProxyBodyBytes);
  const shellSession = readShellSession(request);
  let proxied = await fetchUpstream(url, request.method ?? "GET", body, shellSession?.accessToken);

  if (proxied.status === 401 && shellSession?.refreshToken) {
    const refreshed = await refreshShellSession(shellSession);
    if (refreshed) {
      const refreshedShellSession = upsertSession(request, refreshed);
      response.setHeader("set-cookie", serializeCookie(sessionCookieName, refreshedShellSession.sessionId, {
        httpOnly: true,
        sameSite: "Lax",
        secure: secureCookies,
        path: "/",
        maxAgeSec: refreshedShellSession.maxAgeSec
      }));
      proxied = await fetchUpstream(url, request.method ?? "GET", body, refreshed.accessToken);
    } else {
      clearShellSession(request, response);
    }
  }

  const payload = await readMaybeJsonPayload(proxied);
  await writeUpstreamResponse(response, proxied, payload);
}

async function fetchUpstream(url: URL, method: string, body: Buffer | null, accessToken?: string) {
  const target = new URL(`${url.pathname}${url.search}`, apiBase);
  return fetch(target, {
    method,
    headers: {
      ...forwardHeaders(method, body ? "application/json; charset=utf-8" : undefined, accessToken),
      ...forwardRequestHeaders(method)
    },
    body: body ?? undefined
  });
}

function forwardHeaders(method: string, defaultContentType?: string, accessToken?: string) {
  return {
    ...(defaultContentType && method !== "GET" && method !== "HEAD" ? { "content-type": defaultContentType } : {}),
    ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {})
  };
}

function forwardRequestHeaders(_method: string) {
  return {};
}

function readShellSession(request: IncomingMessage) {
  const cookies = parseCookies(request.headers.cookie);
  const sessionId = cookies[sessionCookieName];
  return sessionId ? sessionStore.get(sessionId) : null;
}

function upsertSession(request: IncomingMessage, payload: Record<string, unknown>) {
  const cookies = parseCookies(request.headers.cookie);
  const existingSessionId = cookies[sessionCookieName];
  const refreshExpiresAt = typeof payload.refreshExpiresAt === "string" ? payload.refreshExpiresAt : undefined;
  const sessionState: WebShellSession = {
    accessToken: String(payload.accessToken),
    refreshToken: String(payload.refreshToken),
    payload: stripAuthTokens(payload)
  };
  if (existingSessionId) {
    sessionStore.set(existingSessionId, sessionState, { expiresAt: refreshExpiresAt });
    return {
      sessionId: existingSessionId,
      maxAgeSec: maxAgeSeconds(refreshExpiresAt)
    };
  }
  return {
    sessionId: sessionStore.create(sessionState, { expiresAt: refreshExpiresAt }),
    maxAgeSec: maxAgeSeconds(refreshExpiresAt)
  };
}

function clearShellSession(request: IncomingMessage, response: ServerResponse) {
  const cookies = parseCookies(request.headers.cookie);
  const sessionId = cookies[sessionCookieName];
  if (sessionId) sessionStore.delete(sessionId);
  response.setHeader("set-cookie", clearCookie(sessionCookieName));
}

async function refreshShellSession(session: WebShellSession) {
  const response = await fetch(new URL("/api/v1/auth/refresh", apiBase), {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({ refreshToken: session.refreshToken })
  });
  const payload = await readJsonPayload(response);
  return response.ok && hasSessionTokens(payload) ? payload : null;
}

function isSessionBootstrapRoute(pathname: string, method?: string | null) {
  if (method !== "POST") return false;
  return pathname === "/api/v1/auth/login"
    || pathname === "/api/v1/organizations"
    || pathname === "/api/v1/invitations/accept";
}

async function readJsonPayload(response: Response) {
  const raw = await response.text();
  return raw ? JSON.parse(raw) as Record<string, unknown> : {};
}

async function readMaybeJsonPayload(response: Response) {
  const raw = response.status === 204 ? "" : await response.text();
  if (!raw) return null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return JSON.parse(raw);
  return raw;
}

async function writeUpstreamResponse(response: ServerResponse, upstream: Response, payload: unknown) {
  if (typeof payload === "string") {
    writeResponse(response, upstream.status, payload, upstream.headers.get("content-type") ?? "text/plain; charset=utf-8");
    return;
  }

  const headers = Object.fromEntries(
    [...upstream.headers.entries()].filter(([key]) => !["content-length", "connection", "set-cookie", "transfer-encoding"].includes(key))
  );
  writeJson(response, upstream.status, payload, headers);
}

function hasSessionTokens(payload: Record<string, unknown>) {
  return typeof payload.accessToken === "string" && typeof payload.refreshToken === "string";
}

function maxAgeSeconds(expiresAt?: string) {
  if (!expiresAt) return undefined;
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 0;
  return Math.ceil(diffMs / 1000);
}
