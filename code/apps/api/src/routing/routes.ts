import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { coreStore } from "../core/store.ts";
import { routingStore, RoutingError } from "./store.ts";
import type { GeoPoint, RouteCalculationPoint, RouteProfile, RouteTemplate } from "./types.ts";

export async function routeRouting(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/geocode/suggest") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.read");
    if (!actor) return true;
    try {
      const suggestions = await routingStore.suggest(actor, url.searchParams.get("q") ?? "");
      sendJson(response, 200, { data: suggestions });
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/geocode") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.calculate");
    if (!actor) return true;
    const body = await readBodyOr400<{ query?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await routingStore.geocode(actor, body.query ?? ""));
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/routes/calculate") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.calculate");
    if (!actor) return true;
    const body = await readBodyOr400<{ points?: RouteCalculationPoint[]; profile?: RouteProfile }>(request, response);
    if (!body) return true;
    try {
      const route = await routingStore.calculate(actor, body.points ?? [], body.profile ?? {});
      sendJson(response, 200, route);
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/route-templates") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "routes.read");
      if (!actor) return true;
      sendJson(response, 200, { data: routingStore.listTemplates(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "routes.manage");
      if (!actor) return true;
      const body = await readBodyOr400<{ name?: string; pointAddresses?: RouteTemplate["pointAddresses"]; profile?: RouteProfile }>(request, response);
      if (!body) return true;
      try {
        const template = await routingStore.createTemplate(actor, body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "route_template.created", "route_template", template.id, {});
        sendJson(response, 201, template);
      } catch (error) {
        sendRoutingError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const templateCalculateMatch = url.pathname.match(/^\/api\/v1\/route-templates\/([^/]+)\/calculate$/);
  if (templateCalculateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.calculate");
    if (!actor) return true;
    const body = await readBodyOr400<{ profile?: RouteProfile }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await routingStore.calculateTemplate(actor, templateCalculateMatch[1], body.profile ?? {}));
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  const orderRoutesMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/routes$/);
  if (orderRoutesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "routes.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: routingStore.listOrderRoutes(actor, orderRoutesMatch[1]) });
      } catch (error) {
        sendRoutingError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const orderCalculateMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/routes\/calculate$/);
  if (orderCalculateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.calculate");
    if (!actor) return true;
    const body = await readBodyOr400<{ profile?: RouteProfile }>(request, response);
    if (!body) return true;
    try {
      const result = await routingStore.calculateOrderRoute(actor, orderCalculateMatch[1], body.profile ?? {});
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.route_calculated", "order", orderCalculateMatch[1], {
        routeVersionId: result.route.id
      });
      sendJson(response, 201, result);
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  const orderGeofencesMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/geofences$/);
  if (orderGeofencesMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: routingStore.listOrderGeofences(actor, orderGeofencesMatch[1]) });
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  const approveMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/routes\/([^/]+)\/approve$/);
  if (approveMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.manage");
    if (!actor) return true;
    try {
      const route = routingStore.approveRoute(actor, approveMatch[1], approveMatch[2]);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.route_approved", "route_version", route.id, { orderId: approveMatch[1] });
      sendJson(response, 200, route);
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  const manualEditMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/routes\/([^/]+)\/manual-edit$/);
  if (manualEditMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "routes.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ geometry?: GeoPoint[]; distanceKm?: number; durationMin?: number; comment?: string }>(request, response);
    if (!body) return true;
    try {
      const route = routingStore.manualEditRoute(actor, manualEditMatch[1], manualEditMatch[2], body);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.route_manual_edited", "route_version", route.id, {
        orderId: manualEditMatch[1],
        basedOnRouteVersionId: manualEditMatch[2]
      });
      sendJson(response, 201, route);
    } catch (error) {
      sendRoutingError(response, error);
    }
    return true;
  }

  return false;
}

function sendRoutingError(response: ServerResponse, error: unknown) {
  if (error instanceof RoutingError) {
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

