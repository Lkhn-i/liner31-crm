import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireMobileActor } from "../core/auth.ts";
import { enforceRateLimit } from "../core/rate-limit.ts";
import { mobileLogistStore, MobileLogistError } from "./store.ts";
import type { MobileLogistChatInput, MobileLogistLoginInput } from "./types.ts";

export async function routeMobileLogist(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/mobile/logist/auth/login") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const body = await readBodyOr400<MobileLogistLoginInput>(request, response);
    if (!body) return true;
    if (!body.email || !body.password) {
      badRequest(response, "email and password are required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.login", body.email)) return true;
    try {
      sendJson(response, 200, mobileLogistStore.login(body));
    } catch (error) {
      sendMobileLogistError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/logist/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_logist", "mobile_logist.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, mobileLogistStore.getWorkspace(actor));
    } catch (error) {
      sendMobileLogistError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/logist/chat") {
    if (request.method === "GET") {
      const actor = requireMobileActor(request, response, "mobile_logist", "mobile_logist.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, mobileLogistStore.listChat(actor, {
          orderId: url.searchParams.get("orderId") ?? undefined,
          driverId: url.searchParams.get("driverId") ?? undefined
        }));
      } catch (error) {
        sendMobileLogistError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireMobileActor(request, response, "mobile_logist", "mobile_logist.chat");
      if (!actor) return true;
      const body = await readBodyOr400<MobileLogistChatInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, mobileLogistStore.sendChatMessage(actor, body));
      } catch (error) {
        sendMobileLogistError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const incidentCloseMatch = url.pathname.match(/^\/api\/v1\/mobile\/logist\/incidents\/([^/]+)\/close$/);
  if (incidentCloseMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_logist", "mobile_logist.incidents");
    if (!actor) return true;
    const body = await readBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, mobileLogistStore.closeIncident(actor, incidentCloseMatch[1], body.reason ?? ""));
    } catch (error) {
      sendMobileLogistError(response, error);
    }
    return true;
  }

  const taskCloseMatch = url.pathname.match(/^\/api\/v1\/mobile\/logist\/tasks\/([^/]+)\/close$/);
  if (taskCloseMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_logist", "mobile_logist.incidents");
    if (!actor) return true;
    const body = await readBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, mobileLogistStore.closeTask(actor, taskCloseMatch[1], body.reason ?? ""));
    } catch (error) {
      sendMobileLogistError(response, error);
    }
    return true;
  }

  return false;
}

function sendMobileLogistError(response: ServerResponse, error: unknown) {
  if (error instanceof MobileLogistError) {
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

