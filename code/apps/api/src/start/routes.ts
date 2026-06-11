import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { startStore, StartError } from "./store.ts";
import type {
  SaveStartAddressInput,
  StartFirstOrderInput,
  StartOneClickDocumentInput,
  StartOnboardingInput,
  StartQuickSetupInput
} from "./types.ts";

export async function routeStart(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/start/onboarding") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const body = await readBodyOr400<StartOnboardingInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await startStore.onboard(body));
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/start/workspace" || url.pathname === "/api/v1/start/limits") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.read");
    if (!actor) return true;
    sendJson(response, 200, startStore.getWorkspace(actor));
    return true;
  }

  const featureMatch = url.pathname.match(/^\/api\/v1\/start\/features\/([^/]+)\/check$/);
  if (featureMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.read");
    if (!actor) return true;
    sendJson(response, 200, startStore.getFeatureStatus(actor, featureMatch[1]));
    return true;
  }

  if (url.pathname === "/api/v1/start/quick-setup") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.manage");
    if (!actor) return true;
    const body = await readBodyOr400<StartQuickSetupInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await startStore.quickSetup(actor, body));
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/start/first-order") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.manage");
    if (!actor) return true;
    const body = await readBodyOr400<StartFirstOrderInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await startStore.createFirstOrder(actor, body));
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  const oneClickDocumentMatch = url.pathname.match(/^\/api\/v1\/start\/orders\/([^/]+)\/document$/);
  if (oneClickDocumentMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.manage");
    if (!actor) return true;
    const body = await readBodyOr400<StartOneClickDocumentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, startStore.createOneClickDocument(actor, oneClickDocumentMatch[1], body));
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/start/finance-dashboard") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, startStore.getFinanceDashboard(actor));
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/start/addresses/suggest") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: await startStore.suggestAddresses(actor, url.searchParams.get("query") ?? "") });
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/start/addresses") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "start.read");
      if (!actor) return true;
      sendJson(response, 200, { data: startStore.listSavedAddresses(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "start.manage");
      if (!actor) return true;
      const body = await readBodyOr400<SaveStartAddressInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, await startStore.saveAddress(actor, body));
      } catch (error) {
        sendStartError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const returnLoadsMatch = url.pathname.match(/^\/api\/v1\/start\/orders\/([^/]+)\/return-loads$/);
  if (returnLoadsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "start.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: startStore.recommendReturnLoads(actor, returnLoadsMatch[1]) });
    } catch (error) {
      sendStartError(response, error);
    }
    return true;
  }

  return false;
}

function sendStartError(response: ServerResponse, error: unknown) {
  if (error instanceof StartError || hasApiErrorShape(error)) {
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

function hasApiErrorShape(error: unknown): error is { code: string; statusCode: number; message: string; details?: Record<string, unknown> } {
  return Boolean(error && typeof error === "object" && "code" in error && "statusCode" in error && "message" in error);
}
