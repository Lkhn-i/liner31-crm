import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import {
  InMemorySessionStore,
  ProxyBodyTooLargeError,
  clearCookie,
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

type MobileMode = "driver" | "logist" | "manager";

type MobileShellSession = {
  accessToken: string;
  refreshToken: string;
  payload: Record<string, unknown>;
};

const port = Number(process.env.CARGORUN_MOBILE_PORT ?? 4300);
const runtimeProfile = resolveRuntimeProfile();
const host = process.env.CARGORUN_MOBILE_BIND_HOST ?? process.env.CARGORUN_BIND_HOST ?? defaultBindHostForProfile(runtimeProfile);
const apiBase = resolveClientApiBase(process.env, runtimeProfile);
const publicDir = resolve(process.cwd(), "apps/mobile/public");
const secureCookies = process.env.CARGORUN_SECURE_COOKIES === "true";
const maxProxyBodyBytes = resolveBodyLimitBytes(process.env);
const sessionStore = new InMemorySessionStore<MobileShellSession>();

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

const loginPathToMode: Record<string, MobileMode> = {
  "/api/v1/mobile/auth/login": "driver",
  "/api/v1/mobile/logist/auth/login": "logist",
  "/api/v1/mobile/manager/auth/login": "manager"
};

const cookieNames: Record<MobileMode, string> = {
  driver: "liner31_crm_mobile_driver_session",
  logist: "liner31_crm_mobile_logist_session",
  manager: "liner31_crm_mobile_manager_session"
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

  if (url.pathname === "/__shell/mobile/sessions" && request.method === "GET") {
    writeJson(response, 200, buildSessionPayload(request));
    return;
  }

  if (url.pathname === "/__shell/mobile/logout" && request.method === "POST") {
    await handleLogout(request, response);
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response, url);
    return;
  }

  if (url.pathname === "/health") {
    writeJson(response, 200, { status: "ok", service: "liner31-crm-mobile" });
    return;
  }

  const filePath = resolvePublicPath(publicDir, url.pathname === "/" ? "/index.html" : url.pathname);
  if (!filePath) {
    writeResponse(response, 404, "Not found");
    return;
  }

  try {
    const content = await readFile(filePath);
    writeResponse(response, 200, content, contentTypes[extname(filePath)] ?? "application/octet-stream");
  } catch {
    writeResponse(response, 404, "Not found");
  }
});

server.listen(port, host, () => {
  console.log(JSON.stringify({ level: "info", service: "liner31-crm-mobile", message: "mobile shell started", runtimeProfile, host, port, apiBase }));
});

async function handleApi(request: IncomingMessage, response: ServerResponse, url: URL) {
  try {
    const loginMode = loginPathToMode[url.pathname];
    if (loginMode && request.method === "POST") {
      await handleLogin(request, response, url, loginMode);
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
        message: error instanceof Error ? error.message : "API proxy request failed"
      }
    });
  }
}

async function handleLogin(request: IncomingMessage, response: ServerResponse, url: URL, mode: MobileMode) {
  const body = await readRequestBody(request, maxProxyBodyBytes);
  const proxied = await fetchUpstream(url, request.method ?? "GET", body, undefined);
  const payload = await readJsonPayload(proxied);
  if (!proxied.ok || !hasSessionTokens(payload)) {
    await writeUpstreamResponse(response, proxied, payload);
    return;
  }

  const shellSession = upsertSession(request, mode, payload);
  writeJson(response, proxied.status, stripAuthTokens(payload), {
    "set-cookie": serializeCookie(cookieNames[mode], shellSession.sessionId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: secureCookies,
      path: "/",
      maxAgeSec: shellSession.maxAgeSec
    })
  });
}

async function handleLogout(request: IncomingMessage, response: ServerResponse) {
  const body = await readRequestBody(request, maxProxyBodyBytes);
  const payload = body ? JSON.parse(body.toString("utf8")) as { mode?: string } : {};
  const mode = payload.mode === "driver" || payload.mode === "logist" || payload.mode === "manager" ? payload.mode : null;
  if (!mode) {
    writeJson(response, 400, {
      error: {
        code: "BAD_REQUEST",
        message: "mode is required"
      }
    });
    return;
  }

  const shellSession = readShellSession(request, mode);
  if (shellSession) {
    try {
      await fetch(new URL("/api/v1/auth/logout", apiBase), {
        method: "POST",
        headers: {
          authorization: `Bearer ${shellSession.accessToken}`
        }
      });
    } catch {
      // Ignore upstream failures; cookie cleanup is authoritative for the shell.
    }
  }

  clearShellSession(request, response, mode);
  writeJson(response, 200, { status: "ok" });
}

async function proxyApi(request: IncomingMessage, response: ServerResponse, url: URL) {
  const body = await readRequestBody(request, maxProxyBodyBytes);
  const mode = resolveMode(request, url.pathname);
  const shellSession = mode ? readShellSession(request, mode) : null;
  let proxied = await fetchUpstream(url, request.method ?? "GET", body, shellSession?.accessToken);

  if (proxied.status === 401 && mode && shellSession?.refreshToken) {
    const refreshed = await refreshShellSession(mode, shellSession);
    if (refreshed) {
      const refreshedShellSession = upsertSession(request, mode, refreshed);
      response.setHeader("set-cookie", serializeCookie(cookieNames[mode], refreshedShellSession.sessionId, {
        httpOnly: true,
        sameSite: "Lax",
        secure: secureCookies,
        path: "/",
        maxAgeSec: refreshedShellSession.maxAgeSec
      }));
      proxied = await fetchUpstream(url, request.method ?? "GET", body, refreshed.accessToken);
    } else {
      clearShellSession(request, response, mode);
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
      ...(body && method !== "GET" && method !== "HEAD" ? { "content-type": "application/json; charset=utf-8" } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {})
    },
    body: body ?? undefined
  });
}

function resolveMode(request: IncomingMessage, pathname: string): MobileMode | null {
  if (pathname.startsWith("/api/v1/mobile/driver/") || pathname === "/api/v1/mobile/auth/login") return "driver";
  if (pathname.startsWith("/api/v1/mobile/logist/") || pathname === "/api/v1/mobile/logist/auth/login") return "logist";
  if (pathname.startsWith("/api/v1/mobile/manager/") || pathname === "/api/v1/mobile/manager/auth/login") return "manager";

  const header = request.headers["x-liner31-crm-mobile-mode"];
  if (header === "driver" || header === "logist" || header === "manager") return header;
  return null;
}

function buildSessionPayload(request: IncomingMessage) {
  return {
    driver: readShellSession(request, "driver")?.payload ?? null,
    logist: readShellSession(request, "logist")?.payload ?? null,
    manager: readShellSession(request, "manager")?.payload ?? null
  };
}

function readShellSession(request: IncomingMessage, mode: MobileMode) {
  const cookies = parseCookies(request.headers.cookie);
  const sessionId = cookies[cookieNames[mode]];
  return sessionId ? sessionStore.get(sessionId) : null;
}

function upsertSession(request: IncomingMessage, mode: MobileMode, payload: Record<string, unknown>) {
  const cookies = parseCookies(request.headers.cookie);
  const cookieName = cookieNames[mode];
  const existingSessionId = cookies[cookieName];
  const refreshExpiresAt = typeof payload.refreshExpiresAt === "string" ? payload.refreshExpiresAt : undefined;
  const sessionState: MobileShellSession = {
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

function clearShellSession(request: IncomingMessage, response: ServerResponse, mode: MobileMode) {
  const cookies = parseCookies(request.headers.cookie);
  const cookieName = cookieNames[mode];
  const sessionId = cookies[cookieName];
  if (sessionId) sessionStore.delete(sessionId);
  response.setHeader("set-cookie", clearCookie(cookieName));
}

async function refreshShellSession(mode: MobileMode, session: MobileShellSession) {
  const response = await fetch(new URL("/api/v1/auth/refresh", apiBase), {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({ refreshToken: session.refreshToken, mode })
  });
  const payload = await readJsonPayload(response);
  return response.ok && hasSessionTokens(payload) ? payload : null;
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
