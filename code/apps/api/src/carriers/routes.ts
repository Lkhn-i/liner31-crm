import type { IncomingMessage, ServerResponse } from "node:http";
import { requireActor } from "../core/auth.ts";
import { methodNotAllowed, sendJson } from "../http.ts";
import { CarriersError, carriersStore } from "./store.ts";

export async function routeCarriers(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  const profileMatch = url.pathname.match(/^\/api\/v1\/carriers\/([^/]+)\/profile$/);
  if (profileMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, carriersStore.getProfile(actor, profileMatch[1]));
    } catch (error) {
      sendCarrierError(response, error);
    }
    return true;
  }

  const recalculateMatch = url.pathname.match(/^\/api\/v1\/carriers\/([^/]+)\/quality\/recalculate$/);
  if (recalculateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, carriersStore.recalculateQuality(actor, recalculateMatch[1]));
    } catch (error) {
      sendCarrierError(response, error);
    }
    return true;
  }

  return false;
}

function sendCarrierError(response: ServerResponse, error: unknown) {
  if (error instanceof CarriersError) {
    sendJson(response, error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details
      }
    });
    return;
  }

  sendJson(response, 400, {
    error: {
      code: "CARRIER_PROFILE_ERROR",
      message: error instanceof Error ? error.message : String(error)
    }
  });
}

