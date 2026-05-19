import type { IncomingMessage, ServerResponse } from "node:http";
import { tooManyRequests } from "../http.ts";
import { recordSecurityEvent } from "../telemetry.ts";

export type RateLimitScope =
  | "auth.login"
  | "auth.refresh"
  | "auth.password_reset_request"
  | "auth.password_reset_confirm";

type RateLimitRule = {
  limit: number;
  windowMs: number;
};

const buckets = new Map<string, number[]>();

const rules: Record<RateLimitScope, RateLimitRule> = {
  "auth.login": { limit: 10, windowMs: 60_000 },
  "auth.refresh": { limit: 20, windowMs: 60_000 },
  "auth.password_reset_request": { limit: 5, windowMs: 15 * 60_000 },
  "auth.password_reset_confirm": { limit: 10, windowMs: 15 * 60_000 }
};

export function enforceRateLimit(
  request: IncomingMessage,
  response: ServerResponse,
  scope: RateLimitScope,
  identity?: string
) {
  const rule = rules[scope];
  const bucketKey = `${scope}:${clientKey(request, identity)}`;
  const now = Date.now();
  const events = (buckets.get(bucketKey) ?? []).filter((entry) => now - entry < rule.windowMs);

  if (events.length >= rule.limit) {
    const retryAfterSec = Math.max(1, Math.ceil((rule.windowMs - (now - events[0])) / 1000));
    buckets.set(bucketKey, events);
    recordSecurityEvent("rate_limit", `Rate limit exceeded for ${scope}`, {
      label: scope,
      severity: "warning",
      request,
      details: {
        retryAfterSec
      }
    });
    tooManyRequests(response, `Too many requests for ${scope}`, retryAfterSec);
    return false;
  }

  events.push(now);
  buckets.set(bucketKey, events);
  return true;
}

function clientKey(request: IncomingMessage, identity?: string) {
  const remoteAddress = resolveClientAddress(request);
  const normalizedIdentity = identity?.trim().toLowerCase();
  return normalizedIdentity ? `${remoteAddress}:${normalizedIdentity}` : remoteAddress;
}

function resolveClientAddress(request: IncomingMessage) {
  const remoteAddress = request.socket.remoteAddress?.trim();
  if (!trustProxy()) return remoteAddress || "local";

  const forwardedFor = request.headers["x-forwarded-for"];
  if (typeof forwardedFor !== "string" || !forwardedFor.trim()) {
    return remoteAddress || "local";
  }

  return forwardedFor.split(",")[0].trim() || remoteAddress || "local";
}

function trustProxy() {
  return process.env.CARGORUN_TRUST_PROXY === "true";
}
