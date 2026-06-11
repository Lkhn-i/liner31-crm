import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";

export type ShellSecurityOptions = {
  allowYandexMaps?: boolean;
};

type ShellWriteOptions = {
  headers?: Record<string, string>;
  security?: ShellSecurityOptions;
};

export class InMemorySessionStore<T> {
  private sessions = new Map<string, { value: T; expiresAtMs?: number; createdAtMs: number }>();
  private maxEntries: number;

  constructor(options: { maxEntries?: number } = {}) {
    this.maxEntries = Number.isFinite(options.maxEntries) && Number(options.maxEntries) > 0
      ? Math.floor(Number(options.maxEntries))
      : 1000;
  }

  create(value: T, options: { expiresAt?: string; ttlMs?: number } = {}) {
    this.prune();
    const id = `shs_${randomBytes(24).toString("base64url")}`;
    this.sessions.set(id, {
      value: structuredClone(value),
      expiresAtMs: resolveExpiresAtMs(options),
      createdAtMs: Date.now()
    });
    this.enforceMaxEntries();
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
    this.prune();
    this.sessions.set(id, {
      value: structuredClone(value),
      expiresAtMs: resolveExpiresAtMs(options),
      createdAtMs: Date.now()
    });
    this.enforceMaxEntries();
  }

  delete(id: string) {
    this.sessions.delete(id);
  }

  size() {
    this.prune();
    return this.sessions.size;
  }

  private prune() {
    const now = Date.now();
    for (const [id, entry] of this.sessions.entries()) {
      if (entry.expiresAtMs !== undefined && entry.expiresAtMs <= now) this.sessions.delete(id);
    }
  }

  private enforceMaxEntries() {
    if (this.sessions.size <= this.maxEntries) return;
    const ordered = [...this.sessions.entries()].sort(([, left], [, right]) => left.createdAtMs - right.createdAtMs);
    for (const [id] of ordered.slice(0, this.sessions.size - this.maxEntries)) {
      this.sessions.delete(id);
    }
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

export function applyShellSecurityHeaders(response: ServerResponse, options: ShellSecurityOptions = {}) {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader("content-security-policy", buildShellContentSecurityPolicy(options));
}

export function resolvePublicPath(publicDir: string, requestPath: string) {
  const filePath = resolve(publicDir, `.${requestPath}`);
  if (filePath === publicDir || filePath.startsWith(`${publicDir}${sep}`)) return filePath;
  return null;
}

export function writeResponse(
  response: ServerResponse,
  statusCode: number,
  body: string | Buffer,
  contentType = "text/plain; charset=utf-8",
  options: ShellWriteOptions = {}
) {
  applyShellSecurityHeaders(response, options.security);
  response.writeHead(statusCode, {
    "content-type": contentType,
    "cache-control": "no-store",
    ...(options.headers ?? {})
  });
  response.end(body);
}

export function writeJson(response: ServerResponse, statusCode: number, payload: unknown, options: Record<string, string> | ShellWriteOptions = {}) {
  const normalized = normalizeWriteOptions(options);
  applyShellSecurityHeaders(response, normalized.security);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...(normalized.headers ?? {})
  });
  response.end(JSON.stringify(payload, null, 2));
}

export function contentTypeForPath(filePath: string) {
  return contentTypes[extname(filePath).toLowerCase()] ?? "application/octet-stream";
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
    super(`В запросе слишком много данных. Максимальный размер: ${limitBytes} байт.`);
    this.name = "ProxyBodyTooLargeError";
  }
}

function normalizeWriteOptions(options: Record<string, string> | ShellWriteOptions): ShellWriteOptions {
  if ("headers" in options || "security" in options) return options;
  return { headers: options };
}

function buildShellContentSecurityPolicy(options: ShellSecurityOptions) {
  const yandexSources = [
    "https://api-maps.yandex.ru",
    "https://*.api-maps.yandex.ru",
    "https://enterprise.api-maps.yandex.ru",
    "https://suggest-maps.yandex.ru",
    "https://*.maps.yandex.net",
    "https://yandex.ru"
  ];
  const imgSrc = ["'self'", "data:"];
  const scriptSrc = ["'self'"];
  const styleSrc = ["'self'", "'unsafe-inline'"];
  const connectSrc = ["'self'"];
  const frameSrc = ["'none'"];
  const childSrc = ["'none'"];

  if (options.allowYandexMaps) {
    imgSrc.push(...yandexSources);
    scriptSrc.push(...yandexSources);
    styleSrc.push("blob:");
    connectSrc.push(...yandexSources);
    frameSrc.splice(0, frameSrc.length, "https://api-maps.yandex.ru");
    childSrc.splice(0, childSrc.length, "https://api-maps.yandex.ru");
  }

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `img-src ${unique(imgSrc).join(" ")}`,
    `script-src ${unique(scriptSrc).join(" ")}`,
    `style-src ${unique(styleSrc).join(" ")}`,
    `connect-src ${unique(connectSrc).join(" ")}`,
    `frame-src ${unique(frameSrc).join(" ")}`,
    `child-src ${unique(childSrc).join(" ")}`
  ].join("; ");
}

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

function unique(values: string[]) {
  return [...new Set(values)];
}
