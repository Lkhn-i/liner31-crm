import type { IncomingMessage, ServerResponse } from "node:http";
import { methodNotAllowed, sendJson } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { supportStore } from "./store.ts";

export async function routeSupport(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/support/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "support.read");
    if (!actor) return true;
    sendJson(response, 200, supportStore.getWorkspace(actor, {
      action: url.searchParams.get("action") ?? undefined,
      entityType: url.searchParams.get("entityType") ?? undefined,
      entityId: url.searchParams.get("entityId") ?? undefined,
      actorUserId: url.searchParams.get("actorUserId") ?? undefined,
      limit: optionalNumber(url.searchParams.get("limit"))
    }));
    return true;
  }

  if (url.pathname === "/api/v1/support/audit") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "support.read");
    if (!actor) return true;
    sendJson(response, 200, supportStore.searchAuditLogs(actor, {
      action: url.searchParams.get("action") ?? undefined,
      entityType: url.searchParams.get("entityType") ?? undefined,
      entityId: url.searchParams.get("entityId") ?? undefined,
      actorUserId: url.searchParams.get("actorUserId") ?? undefined,
      limit: optionalNumber(url.searchParams.get("limit"))
    }));
    return true;
  }

  return false;
}

function optionalNumber(value: string | null) {
  if (!value) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}
