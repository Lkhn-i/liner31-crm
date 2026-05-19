import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireMobileActor } from "../core/auth.ts";
import { enforceRateLimit } from "../core/rate-limit.ts";
import { mobileDriverStore, MobileDriverError } from "./store.ts";
import type { MobileChatInput, MobileDocumentPhotoInput, MobileLocationInput, MobileLoginInput, MobilePushInput, MobileStatusInput } from "./types.ts";

export async function routeMobileDriver(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/mobile/auth/login") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const body = await readBodyOr400<MobileLoginInput>(request, response);
    if (!body) return true;
    if (!body.email || !body.password) {
      badRequest(response, "email and password are required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.login", body.email)) return true;
    try {
      sendJson(response, 200, mobileDriverStore.login(body.email, body.password, {
        deviceId: body.deviceId,
        deviceLabel: body.deviceLabel
      }));
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/driver/trips") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: mobileDriverStore.listTrips(actor) });
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/driver/location") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.location");
    if (!actor) return true;
    const body = await readBodyOr400<MobileLocationInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, mobileDriverStore.sendLocation(actor, withIdempotencyKey(request, body)));
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/driver/push/register") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.push");
    if (!actor) return true;
    const body = await readBodyOr400<MobilePushInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, mobileDriverStore.registerPush(actor, body));
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/mobile/driver/push/notifications") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.push");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: mobileDriverStore.listPushNotifications(actor) });
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  const statusMatch = url.pathname.match(/^\/api\/v1\/mobile\/driver\/trips\/([^/]+)\/status$/);
  if (statusMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.status");
    if (!actor) return true;
    const body = await readBodyOr400<MobileStatusInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, mobileDriverStore.changeStatus(actor, statusMatch[1], withIdempotencyKey(request, body)));
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  const documentsMatch = url.pathname.match(/^\/api\/v1\/mobile\/driver\/trips\/([^/]+)\/documents\/photos$/);
  if (documentsMatch) {
    if (request.method === "GET") {
      const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: mobileDriverStore.listDocumentPhotos(actor, documentsMatch[1]) });
      } catch (error) {
        sendMobileError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.documents");
      if (!actor) return true;
      const body = await readBodyOr400<MobileDocumentPhotoInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, mobileDriverStore.uploadDocumentPhoto(actor, documentsMatch[1], withIdempotencyKey(request, body)));
      } catch (error) {
        sendMobileError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const chatMatch = url.pathname.match(/^\/api\/v1\/mobile\/driver\/trips\/([^/]+)\/chat$/);
  if (chatMatch) {
    if (request.method === "GET") {
      const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: mobileDriverStore.listChatMessages(actor, chatMatch[1]) });
      } catch (error) {
        sendMobileError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.chat");
      if (!actor) return true;
      const body = await readBodyOr400<MobileChatInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, mobileDriverStore.sendChatMessage(actor, chatMatch[1], withIdempotencyKey(request, body)));
      } catch (error) {
        sendMobileError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const tripMatch = url.pathname.match(/^\/api\/v1\/mobile\/driver\/trips\/([^/]+)$/);
  if (tripMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireMobileActor(request, response, "mobile_driver", "mobile_driver.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, mobileDriverStore.getTrip(actor, tripMatch[1]));
    } catch (error) {
      sendMobileError(response, error);
    }
    return true;
  }

  return false;
}

function sendMobileError(response: ServerResponse, error: unknown) {
  if (error instanceof MobileDriverError) {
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


function withIdempotencyKey<T extends { idempotencyKey?: string }>(request: IncomingMessage, body: T): T {
  const header = request.headers["idempotency-key"];
  const idempotencyKey = Array.isArray(header) ? header[0] : header;
  if (body.idempotencyKey || !idempotencyKey) return body;
  return { ...body, idempotencyKey };
}
