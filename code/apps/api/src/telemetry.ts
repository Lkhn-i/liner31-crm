import type { IncomingMessage, ServerResponse } from "node:http";
import { createId, nowIso } from "./core/security.ts";
import type { Actor } from "./core/types.ts";
import { log } from "./logger.ts";

export type RequestContext = {
  requestId: string;
  method: string;
  path: string;
  startedAt: string;
  startedAtMs: number;
  actorUserId?: string;
  organizationId?: string;
};

export type RequestLogEntry = {
  requestId: string;
  method: string;
  path: string;
  domain: string;
  statusCode: number;
  statusClass: string;
  durationMs: number;
  actorUserId?: string;
  organizationId?: string;
  createdAt: string;
};

export type SecurityEvent = {
  id: string;
  category: string;
  label: string;
  severity: "info" | "warning" | "error";
  message: string;
  createdAt: string;
  requestId?: string;
  actorUserId?: string;
  organizationId?: string;
  details: Record<string, unknown>;
};

export type SecurityCounter = {
  category: string;
  label: string;
  value: number;
};

const requestContexts = new WeakMap<IncomingMessage, RequestContext>();
const responseContexts = new WeakMap<ServerResponse, RequestContext>();
const requestCounters = new Map<string, number>();
const securityCounters = new Map<string, number>();
const recentRequestLogs: RequestLogEntry[] = [];
const recentSecurityEvents: SecurityEvent[] = [];

export function bindRequestContext(request: IncomingMessage, response: ServerResponse) {
  const existing = requestContexts.get(request);
  if (existing) {
    responseContexts.set(response, existing);
    response.setHeader("x-request-id", existing.requestId);
    return existing;
  }
  const requestId = createId("req");
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const context: RequestContext = {
    requestId,
    method: request.method ?? "GET",
    path: url.pathname,
    startedAt: nowIso(),
    startedAtMs: Date.now()
  };

  requestContexts.set(request, context);
  responseContexts.set(response, context);
  response.setHeader("x-request-id", requestId);
  response.once("finish", () => finalizeRequest(response));
  return context;
}

export function attachActorContext(request: IncomingMessage, actor: Actor) {
  const context = requestContexts.get(request);
  if (!context) return;
  context.actorUserId = actor.user.id;
  context.organizationId = actor.organization.id;
}

export function getRequestContext(source: IncomingMessage | ServerResponse) {
  return "statusCode" in source ? responseContexts.get(source) : requestContexts.get(source);
}

export function listRecentRequestLogs(limit = 20, organizationId?: string) {
  const filtered = organizationId
    ? recentRequestLogs.filter((entry) => entry.organizationId === organizationId)
    : recentRequestLogs;
  return structuredClone(filtered.slice(0, Math.max(0, limit)));
}

export function listRecentSecurityEvents(limit = 20, organizationId?: string) {
  const filtered = organizationId
    ? recentSecurityEvents.filter((entry) => entry.organizationId === organizationId)
    : recentSecurityEvents;
  return structuredClone(filtered.slice(0, Math.max(0, limit)));
}

export function incrementSecurityCounter(category: string, label = "total") {
  const key = `${category}:${label}`;
  securityCounters.set(key, (securityCounters.get(key) ?? 0) + 1);
}

export function recordSecurityEvent(
  category: string,
  message: string,
  options: {
    label?: string;
    severity?: "info" | "warning" | "error";
    request?: IncomingMessage;
    organizationId?: string;
    actorUserId?: string;
    details?: Record<string, unknown>;
  } = {}
) {
  const label = options.label ?? "total";
  incrementSecurityCounter(category, label);
  const context = options.request ? getRequestContext(options.request) : undefined;
  const event: SecurityEvent = {
    id: createId("sevt"),
    category,
    label,
    severity: options.severity ?? "warning",
    message,
    createdAt: nowIso(),
    requestId: context?.requestId,
    organizationId: options.organizationId ?? context?.organizationId,
    actorUserId: options.actorUserId ?? context?.actorUserId,
    details: structuredClone(options.details ?? {})
  };

  recentSecurityEvents.unshift(event);
  recentSecurityEvents.splice(100);
  log(event.severity === "error" ? "error" : event.severity === "warning" ? "warn" : "info", "security event", {
    requestId: event.requestId,
    category: event.category,
    label: event.label,
    organizationId: event.organizationId,
    actorUserId: event.actorUserId,
    details: event.details,
    message: event.message
  });
  return structuredClone(event);
}

export function getSecurityCounters(): SecurityCounter[] {
  return [...securityCounters.entries()].map(([key, value]) => {
    const [category, ...labelParts] = key.split(":");
    return {
      category,
      label: labelParts.join(":") || "total",
      value
    };
  });
}

export function buildTelemetryMetricsLines() {
  const lines = [
    "# HELP liner31_crm_http_requests_total Total HTTP requests by domain, method and status class.",
    "# TYPE liner31_crm_http_requests_total counter"
  ];

  for (const [key, value] of [...requestCounters.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const [domain, method, statusClass] = key.split("|");
    lines.push(`liner31_crm_http_requests_total{domain="${domain}",method="${method}",status_class="${statusClass}"} ${value}`);
  }

  lines.push("# HELP liner31_crm_security_events_total Security-related events by category and label.");
  lines.push("# TYPE liner31_crm_security_events_total counter");
  for (const entry of getSecurityCounters().sort((left, right) =>
    left.category.localeCompare(right.category) || left.label.localeCompare(right.label)
  )) {
    lines.push(`liner31_crm_security_events_total{category="${entry.category}",label="${entry.label}"} ${entry.value}`);
  }

  return lines.join("\n");
}

function finalizeRequest(response: ServerResponse) {
  const context = responseContexts.get(response);
  if (!context) return;
  const statusCode = response.statusCode || 0;
  const durationMs = Date.now() - context.startedAtMs;
  const entry: RequestLogEntry = {
    requestId: context.requestId,
    method: context.method,
    path: context.path,
    domain: domainFromPath(context.path),
    statusCode,
    statusClass: `${Math.floor(statusCode / 100)}xx`,
    durationMs,
    actorUserId: context.actorUserId,
    organizationId: context.organizationId,
    createdAt: nowIso()
  };

  const counterKey = `${entry.domain}|${entry.method}|${entry.statusClass}`;
  requestCounters.set(counterKey, (requestCounters.get(counterKey) ?? 0) + 1);
  recentRequestLogs.unshift(entry);
  recentRequestLogs.splice(200);
  log(statusCode >= 500 ? "error" : statusCode >= 400 ? "warn" : "info", "request completed", entry);
}

function domainFromPath(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "root";
  if (parts[0] === "health" || parts[0] === "ready" || parts[0] === "metrics") return parts[0];
  if (parts[0] === "internal") return parts[1] ?? "internal";
  if (parts[0] === "api" && parts[1] === "v1") return parts[2] ?? "api";
  return parts[0];
}
