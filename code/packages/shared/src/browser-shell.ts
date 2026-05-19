import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve, sep } from "node:path";

export class InMemorySessionStore<T> {
  private sessions = new Map<string, { value: T; expiresAtMs?: number }>();

  create(value: T, options: { expiresAt?: string; ttlMs?: number } = {}) {
    const id = `shs_${randomBytes(24).toString("base64url")}`;
    this.sessions.set(id, {
      value: structuredClone(value),
      expiresAtMs: resolveExpiresAtMs(options)
    });
    return id;
  }

  get(id: string) {
    const entry = this.sessions.get(id);
    if (!entry) return null;
    if (entry.expiresAtMs !== undefined && entry.expiresAtMs <= Date.now()) {
      this.sessions.delete(id);
      return null;
    }
    return structuredClone(entry.value);
  }

  set(id: string, value: T, options: { expiresAt?: string; ttlMs?: number } = {}) {
    this.sessions.set(id, {
      value: structuredClone(value),
      expiresAtMs: resolveExpiresAtMs(options)
    });
  }

  delete(id: string) {
    this.sessions.delete(id);
  }
}

function resolveExpiresAtMs(options: { expiresAt?: string; ttlMs?: number }) {
  if (typeof options.ttlMs === "number" && Number.isFinite(options.ttlMs)) {
    return Date.now() + Math.max(0, options.ttlMs);
  }
  if (!options.expiresAt) return undefined;
  const expiresAtMs = Date.parse(options.expiresAt);
  return Number.isFinite(expiresAtMs) ? expiresAtMs : undefined;
}

export function parseCookies(header: string | string[] | undefined) {
  const source = Array.isArray(header) ? header.join(";") : header ?? "";
  return Object.fromEntries(
    source
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const [name, ...valueParts] = item.split("=");
        return [name, decodeURIComponent(valueParts.join("=") || "")];
      })
  );
}

export function serializeCookie(
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    sameSite?: "Lax" | "Strict" | "None";
    secure?: boolean;
    path?: string;
    maxAgeSec?: number;
  } = {}
) {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path ?? "/"}`);
  if (options.httpOnly !== false) segments.push("HttpOnly");
  segments.push(`SameSite=${options.sameSite ?? "Lax"}`);
  if (options.secure) segments.push("Secure");
  if (typeof options.maxAgeSec === "number") segments.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`);
  return segments.join("; ");
}

export function clearCookie(name: string, options: { path?: string } = {}) {
  return `${name}=; Path=${options.path ?? "/"}; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function applyShellSecurityHeaders(response: ServerResponse) {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader("content-security-policy", "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'");
}

export function resolvePublicPath(publicDir: string, requestPath: string) {
  const filePath = resolve(publicDir, `.${requestPath}`);
  if (filePath === publicDir || filePath.startsWith(`${publicDir}${sep}`)) return filePath;
  return null;
}

export function writeResponse(response: ServerResponse, statusCode: number, body: string | Buffer, contentType = "text/plain; charset=utf-8") {
  applyShellSecurityHeaders(response);
  response.writeHead(statusCode, { "content-type": contentType, "cache-control": "no-store" });
  response.end(body);
}

export function writeJson(response: ServerResponse, statusCode: number, payload: unknown, extraHeaders?: Record<string, string>) {
  applyShellSecurityHeaders(response);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...(extraHeaders ?? {})
  });
  response.end(JSON.stringify(payload, null, 2));
}

export async function readRequestBody(request: IncomingMessage, maxBytes: number) {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.byteLength;
    if (totalBytes > maxBytes) throw new ProxyBodyTooLargeError(maxBytes);
    chunks.push(buffer);
  }
  return chunks.length ? Buffer.concat(chunks) : null;
}

export function resolveBodyLimitBytes(env = process.env, envKey = "CARGORUN_MAX_PROXY_BODY_BYTES") {
  const configured = Number(env[envKey] ?? env.CARGORUN_MAX_JSON_BODY_BYTES ?? 1024 * 1024);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 1024 * 1024;
}

export function stripAuthTokens<T extends Record<string, unknown> | null>(payload: T): T {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const { accessToken: _accessToken, refreshToken: _refreshToken, ...safePayload } = payload;
  return safePayload as T;
}

export class ProxyBodyTooLargeError extends Error {
  constructor(limitBytes: number) {
    super(`Request body exceeds ${limitBytes} bytes`);
    this.name = "ProxyBodyTooLargeError";
  }
}
