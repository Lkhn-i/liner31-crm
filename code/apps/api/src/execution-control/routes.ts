import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { coreStore } from "../core/store.ts";
import { executionControlStore, ExecutionControlError } from "./store.ts";
import type { ExecutionEvaluationInput } from "./types.ts";

export async function routeExecutionControl(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  const evaluateMatch = url.pathname.match(/^\/api\/v1\/execution\/orders\/([^/]+)\/evaluate$/);
  if (evaluateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.manage");
    if (!actor) return true;
    const body = await readBodyOr400<ExecutionEvaluationInput>(request, response);
    if (!body) return true;
    try {
      const result = executionControlStore.evaluateOrder(actor, evaluateMatch[1], body);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "execution.order_evaluated", "order", evaluateMatch[1], {
        events: result.events.length,
        incidents: result.incidents.length,
        etaId: result.eta?.id
      });
      sendJson(response, 200, result);
    } catch (error) {
      sendExecutionError(response, error);
    }
    return true;
  }

  const summaryMatch = url.pathname.match(/^\/api\/v1\/execution\/orders\/([^/]+)\/summary$/);
  if (summaryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, executionControlStore.getOrderSummary(actor, summaryMatch[1]));
    } catch (error) {
      sendExecutionError(response, error);
    }
    return true;
  }

  const eventsMatch = url.pathname.match(/^\/api\/v1\/execution\/orders\/([^/]+)\/events$/);
  if (eventsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: executionControlStore.listOrderEvents(actor, eventsMatch[1]) });
    } catch (error) {
      sendExecutionError(response, error);
    }
    return true;
  }

  const etaMatch = url.pathname.match(/^\/api\/v1\/execution\/orders\/([^/]+)\/eta-history$/);
  if (etaMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: executionControlStore.listEtaHistory(actor, etaMatch[1]) });
    } catch (error) {
      sendExecutionError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/execution/incidents") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.read");
    if (!actor) return true;
    sendJson(response, 200, {
      data: executionControlStore.listIncidents(actor, {
        orderId: url.searchParams.get("orderId") ?? undefined,
        status: (url.searchParams.get("status") as any) ?? undefined
      })
    });
    return true;
  }

  const closeIncidentMatch = url.pathname.match(/^\/api\/v1\/execution\/incidents\/([^/]+)\/close$/);
  if (closeIncidentMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "execution.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      const incident = executionControlStore.closeIncident(actor, closeIncidentMatch[1], body.reason ?? "");
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "execution.incident_closed", "execution_incident", incident.id, {
        reason: incident.closeReason
      });
      sendJson(response, 200, incident);
    } catch (error) {
      sendExecutionError(response, error);
    }
    return true;
  }

  return false;
}

function sendExecutionError(response: ServerResponse, error: unknown) {
  if (error instanceof ExecutionControlError) {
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

