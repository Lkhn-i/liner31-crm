import type { IncomingMessage, ServerResponse } from "node:http";

export type JsonBody = Record<string, unknown> | Record<string, unknown>[];

export function sendJson(response: ServerResponse, statusCode: number, body: JsonBody) {
  applyCommonSecurityHeaders(response);
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.end(JSON.stringify(body, null, 2));
}

export function sendText(response: ServerResponse, statusCode: number, body: string, contentType = "text/plain; charset=utf-8") {
  applyCommonSecurityHeaders(response);
  response.statusCode = statusCode;
  response.setHeader("content-type", contentType);
  response.setHeader("cache-control", "no-store");
  response.end(body);
}

export async function readJsonBody<T = Record<string, unknown>>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  const maxBytes = resolveBodyLimitBytes();
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.byteLength;
    if (totalBytes > maxBytes) {
      throw new RequestBodyTooLargeError(maxBytes);
    }
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

export async function readBodyOr400<T>(request: IncomingMessage, response: ServerResponse): Promise<T | null> {
  try {
    return await readJsonBody<T>(request);
  } catch (error) {
    sendBodyReadError(response, error);
    return null;
  }
}

export async function readObjectBodyOr400<T extends object>(request: IncomingMessage, response: ServerResponse): Promise<T | null> {
  try {
    const body = await readJsonBody<unknown>(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      badRequest(response, "Запрос должен быть передан в корректном формате.");
      return null;
    }
    return body as T;
  } catch (error) {
    sendBodyReadError(response, error);
    return null;
  }
}

export function badRequest(response: ServerResponse, message: string) {
  sendJson(response, 400, {
    error: {
      code: "BAD_REQUEST",
      message
    }
  });
}

export function notFound(request: IncomingMessage, response: ServerResponse) {
  sendJson(response, 404, {
    error: {
      code: "NOT_FOUND",
      message: "Такого адреса в приложении нет."
    }
  });
}

export function methodNotAllowed(response: ServerResponse) {
  sendJson(response, 405, {
    error: {
      code: "METHOD_NOT_ALLOWED",
      message: "Это действие недоступно для выбранного адреса."
    }
  });
}

export function tooManyRequests(response: ServerResponse, message: string, retryAfterSec?: number) {
  if (typeof retryAfterSec === "number" && Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    response.setHeader("retry-after", String(Math.ceil(retryAfterSec)));
  }
  sendJson(response, 429, {
    error: {
      code: "RATE_LIMITED",
      message
    }
  });
}

export function isRequestBodyTooLargeError(error: unknown): error is RequestBodyTooLargeError {
  return error instanceof RequestBodyTooLargeError;
}

export function payloadTooLarge(response: ServerResponse, message = "В запросе слишком много данных.") {
  sendJson(response, 413, {
    error: {
      code: "PAYLOAD_TOO_LARGE",
      message
    }
  });
}

export function sendBodyReadError(response: ServerResponse, error: unknown) {
  if (isRequestBodyTooLargeError(error)) {
    payloadTooLarge(response, error.message);
    return;
  }
  badRequest(response, "Запрос должен быть передан в корректном формате.");
}

function applyCommonSecurityHeaders(response: ServerResponse) {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("referrer-policy", "no-referrer");
}

function resolveBodyLimitBytes() {
  const configured = Number(process.env.CARGORUN_MAX_JSON_BODY_BYTES ?? 1024 * 1024);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 1024 * 1024;
}

class RequestBodyTooLargeError extends Error {
  constructor(limitBytes: number) {
    super(`В запросе слишком много данных. Максимальный размер: ${limitBytes} байт.`);
    this.name = "RequestBodyTooLargeError";
  }
}
