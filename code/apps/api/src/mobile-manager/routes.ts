import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireMobileActor } from "../core/auth.ts";
import { enforceRateLimit } from "../core/rate-limit.ts";
import { mobileManagerStore, MobileManagerError } from "./store.ts";
import type { MobileManagerLoginInput } from "./types.ts";

export async function routeMobileManager(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/mobile/manager/auth/login") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const body = await readBodyOr400<MobileManagerLoginInput>(request, response);
    if (!body) return true;
    if (!body.email || !body.password) {
      badRequest(response, "email and password are required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.login", body.email)) return true;
    try {
      sendJson(response, 200, mobileManagerStore.login(body));
    } catch (error) {
      sendMobileManagerError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/manager/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_manager", "mobile_manager.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, mobileManagerStore.getWorkspace(actor));
    } catch (error) {
      sendMobileManagerError(response, error);
    }
    return true;
  }

  return false;
}

function sendMobileManagerError(response: ServerResponse, error: unknown) {
  if (error instanceof MobileManagerError) {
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

