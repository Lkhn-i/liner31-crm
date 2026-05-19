import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { reportsStore, ReportsError } from "./store.ts";
import type { CreateReportJobInput, ReportType } from "./types.ts";
import type { ApiConfig } from "../config.ts";

const reportTypes: ReportType[] = ["orders", "plan_fact", "drivers", "counterparties", "logisticians", "receivables"];
const pathTypeMap: Record<string, ReportType> = {
  orders: "orders",
  "plan-fact": "plan_fact",
  drivers: "drivers",
  counterparties: "counterparties",
  logisticians: "logisticians",
  receivables: "receivables"
};

export async function routeReports(config: ApiConfig, request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/internal/report-jobs/claim") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    if (!requireInternalApiToken(config, request, response)) return true;
    const job = reportsStore.claimNextJobForWorker();
    if (!job) {
      response.writeHead(204);
      response.end();
      return true;
    }
    sendJson(response, 200, job);
    return true;
  }

  const internalExecuteMatch = url.pathname.match(/^\/internal\/report-jobs\/([^/]+)\/execute$/);
  if (internalExecuteMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    if (!requireInternalApiToken(config, request, response)) return true;
    try {
      sendJson(response, 200, reportsStore.executeClaimedJob(internalExecuteMatch[1]));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/reports/jobs") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "reports.read");
    if (!actor) return true;
    const body = await readBodyOr400<CreateReportJobInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 202, reportsStore.createReportJob(actor, {
        ...body,
        type: parseReportType(String(body.type))
      }));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  const jobRunMatch = url.pathname.match(/^\/api\/v1\/reports\/jobs\/([^/]+)\/run$/);
  if (jobRunMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "reports.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, reportsStore.runReportJob(actor, jobRunMatch[1]));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  const jobMatch = url.pathname.match(/^\/api\/v1\/reports\/jobs\/([^/]+)$/);
  if (jobMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "reports.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, reportsStore.getReportJob(actor, jobMatch[1]));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  const exportMatch = url.pathname.match(/^\/api\/v1\/reports\/([^/]+)\/export$/);
  if (exportMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "reports.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, reportsStore.exportExcel(actor, parseReportType(exportMatch[1]), periodFromUrl(url)));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  const reportMatch = url.pathname.match(/^\/api\/v1\/reports\/([^/]+)$/);
  if (reportMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "reports.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, reportsStore.buildReport(actor, parseReportType(reportMatch[1]), periodFromUrl(url)));
    } catch (error) {
      sendReportsError(response, error);
    }
    return true;
  }

  return false;
}

function parseReportType(value: string): ReportType {
  const type = pathTypeMap[value] ?? (value as ReportType);
  if (!reportTypes.includes(type)) throw new ReportsError("REPORT_TYPE_UNSUPPORTED", `Unsupported report type: ${value}`);
  return type;
}

function periodFromUrl(url: URL) {
  return {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined
  };
}

function sendReportsError(response: ServerResponse, error: unknown) {
  if (error instanceof ReportsError) {
    sendJson(response, error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? {}
      }
    });
    return;
  }
  badRequest(response, error instanceof Error ? error.message : String(error));
}


function requireInternalApiToken(config: ApiConfig, request: IncomingMessage, response: ServerResponse) {
  const expected = config.internalApiToken;
  const headerToken = request.headers["x-liner31-internal-token"];
  const authorization = request.headers.authorization;
  const bearerToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;
  const received = typeof headerToken === "string" && headerToken.trim()
    ? headerToken.trim()
    : bearerToken;
  if (!expected || received !== expected) {
    sendJson(response, 401, {
      error: {
        code: "INTERNAL_AUTH_REQUIRED",
        message: "Internal API token is missing or invalid"
      }
    });
    return false;
  }
  return true;
}
