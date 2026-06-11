import type { IncomingMessage, ServerResponse } from "node:http";
import { API_STAGE, PUBLIC_API_CONTRACT_VERSION, buildPublicApiContract } from "../../../packages/shared/src/api-contract.ts";
import { routeAdminPlatform } from "./admin-platform/routes.ts";
import { routeCarriers } from "./carriers/routes.ts";
import { buildHealthPayload, buildMetricsPayload, buildReadinessPayload } from "./health.ts";
import { notFound, sendJson, sendText } from "./http.ts";
import { routeCommunications } from "./communications/routes.ts";
import { routeCommercialOffice } from "./commercial-office/routes.ts";
import type { ApiConfig } from "./config.ts";
import { routeCore } from "./core/routes.ts";
import { routeDocuments } from "./documents/routes.ts";
import { routeExecutionControl } from "./execution-control/routes.ts";
import { routeFinance } from "./finance/routes.ts";
import { routeFms } from "./fms/routes.ts";
import { routeFuel } from "./fuel/routes.ts";
import { routeIntegrations } from "./integrations/routes.ts";
import { routeLoads } from "./loads/routes.ts";
import { routeMasterData } from "./master-data/routes.ts";
import { routeMobileDriver } from "./mobile-driver/routes.ts";
import { routeMobileLogist } from "./mobile-logist/routes.ts";
import { routeMobileManager } from "./mobile-manager/routes.ts";
import { routePlanning } from "./planning/routes.ts";
import { routeReports } from "./reports/routes.ts";
import { routeRouting } from "./routing/routes.ts";
import { safeCompare } from "./core/security.ts";
import { routeStart } from "./start/routes.ts";
import { routeSupport } from "./support/routes.ts";
import { bindRequestContext } from "./telemetry.ts";
import { routeTracking } from "./tracking/routes.ts";
import { routeTms } from "./tms/routes.ts";

export async function routeRequest(config: ApiConfig, request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  bindRequestContext(request, response);

  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("referrer-policy", "no-referrer");
  const corsOrigin = resolveCorsOrigin(config, request.headers.origin);
  if (corsOrigin) response.setHeader("access-control-allow-origin", corsOrigin);
  response.setHeader("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
  response.setHeader("access-control-allow-headers", "content-type,authorization,idempotency-key,x-liner31-internal-token");
  response.setHeader("vary", "origin");

  if (!isAllowedHost(config, request.headers.host)) {
    sendJson(response, 421, {
      error: {
        code: "HOST_NOT_ALLOWED",
        message: "Request host is not allowed for this Liner31 CRM runtime profile"
      }
    });
    return;
  }

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, buildHealthPayload(config));
    return;
  }

  if (request.method === "GET" && url.pathname === "/ready") {
    if (!isInternalOpsRequest(config, request)) {
      notFound(request, response);
      return;
    }
    sendJson(response, 200, buildReadinessPayload(config));
    return;
  }

  if (request.method === "GET" && url.pathname === "/metrics") {
    if (!isInternalOpsRequest(config, request)) {
      notFound(request, response);
      return;
    }
    if (!config.metricsEnabled) {
      notFound(request, response);
      return;
    }
    sendText(response, 200, buildMetricsPayload());
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/v1/version") {
    sendJson(response, 200, buildApiVersion(config));
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/v1/client/contract") {
    sendJson(response, 200, buildPublicApiContract({
      runtimeProfile: config.runtimeProfile ?? "local-dev",
      publicBaseUrl: config.publicBaseUrl ?? `http://localhost:${config.port}`,
      stage: API_STAGE
    }));
    return;
  }

  if (await routeCore(request, response, url)) {
    return;
  }

  if (await routeSupport(request, response, url)) {
    return;
  }

  if (await routeCommunications(request, response, url)) {
    return;
  }

  if (await routeCommercialOffice(request, response, url)) {
    return;
  }

  if (await routeAdminPlatform(request, response, url)) {
    return;
  }

  if (await routeStart(request, response, url)) {
    return;
  }

  if (await routeMasterData(request, response, url)) {
    return;
  }

  if (await routeCarriers(request, response, url)) {
    return;
  }

  if (await routeRouting(request, response, url)) {
    return;
  }

  if (await routeTracking(request, response, url)) {
    return;
  }

  if (await routeExecutionControl(request, response, url)) {
    return;
  }

  if (await routeMobileDriver(request, response, url)) {
    return;
  }

  if (await routeMobileLogist(request, response, url)) {
    return;
  }

  if (await routeMobileManager(request, response, url)) {
    return;
  }

  if (await routePlanning(request, response, url)) {
    return;
  }

  if (await routeFms(request, response, url)) {
    return;
  }

  if (await routeLoads(request, response, url)) {
    return;
  }

  if (await routeFuel(request, response, url)) {
    return;
  }

  if (await routeDocuments(request, response, url)) {
    return;
  }

  if (await routeFinance(request, response, url)) {
    return;
  }

  if (await routeReports(config, request, response, url)) {
    return;
  }

  if (await routeIntegrations(request, response, url)) {
    return;
  }

  if (await routeTms(request, response, url)) {
    return;
  }

  notFound(request, response);
}

export function resolveCorsOrigin(config: ApiConfig, requestOrigin?: string) {
  if (!requestOrigin) return undefined;

  try {
    const requested = new URL(requestOrigin);
    const allowedOrigins = config.allowedOrigins?.length ? config.allowedOrigins : [config.webOrigin].filter(Boolean);
    if (allowedOrigins.includes(requested.origin)) return requested.origin;

    if (config.runtimeProfile && config.runtimeProfile !== "local-dev") return undefined;

    const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
    return allowedOrigins.some((origin) => {
      const configured = new URL(origin);
      return configured.protocol === requested.protocol &&
        configured.port === requested.port &&
        localHosts.has(configured.hostname) &&
        localHosts.has(requested.hostname);
    }) ? requested.origin : undefined;
  } catch {
    return undefined;
  }
}

export function isAllowedHost(config: ApiConfig, hostHeader?: string) {
  const allowedHosts = config.allowedHosts?.length ? config.allowedHosts : ["localhost", "127.0.0.1", "::1"];
  const normalized = normalizeHostHeader(hostHeader);
  if (!normalized) return false;
  return allowedHosts.includes(normalized);
}

function buildApiVersion(config: ApiConfig) {
  return {
    service: config.serviceName,
    version: "0.1.0",
    stage: API_STAGE,
    publicApiContractVersion: PUBLIC_API_CONTRACT_VERSION
  };
}

function isInternalOpsRequest(config: ApiConfig, request: IncomingMessage) {
  if (isLoopbackAddress(request.socket.remoteAddress)) return true;

  const headerToken = request.headers["x-liner31-internal-token"];
  const authorization = request.headers.authorization;
  const bearerToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;
  const received = typeof headerToken === "string" && headerToken.trim()
    ? headerToken.trim()
    : bearerToken;

  return safeCompare(config.internalApiToken, received);
}

function isLoopbackAddress(value?: string | null) {
  if (!value) return false;
  return value === "127.0.0.1" || value === "::1" || value === "::ffff:127.0.0.1";
}

function normalizeHostHeader(value?: string) {
  if (!value) return undefined;
  try {
    return new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}
