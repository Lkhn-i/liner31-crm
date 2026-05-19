import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, readObjectBodyOr400, sendJson } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { loadsStore, LoadsError } from "./store.ts";
import type {
  CreateAvailableTransportOfferInput,
  CreateCarrierResponseInput,
  CreateLoadOrderInput,
  CreatePartnerOrganizationInput,
  CreateSelectionPlanInput,
  ConvertLoadOrderInput,
  SelectResponseInput,
  SelectSelectionCandidateInput,
  WatchLoadOrderInput
} from "./types.ts";

export async function routeLoads(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/loads/orders") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "loads.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: loadsStore.listOrders(actor, {
            status: url.searchParams.get("status") as never
          })
        });
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "loads.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateLoadOrderInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, loadsStore.createOrder(actor, body));
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const orderMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)$/);
  if (orderMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, loadsStore.getOrder(actor, orderMatch[1]));
    } catch (error) {
      sendLoadsError(response, error);
    }
    return true;
  }

  const orderWatchMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)\/watch$/);
  if (orderWatchMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<WatchLoadOrderInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, loadsStore.watchOrder(actor, orderWatchMatch[1], body));
    } catch (error) {
      sendLoadsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/loads/watched-orders") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.read");
    if (!actor) return true;
    sendJson(response, 200, { data: loadsStore.listWatchedOrders(actor) });
    return true;
  }

  const orderResponsesMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)\/responses$/);
  if (orderResponsesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "loads.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: loadsStore.listResponses(actor, { orderId: orderResponsesMatch[1] }) });
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "loads.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateCarrierResponseInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, loadsStore.createResponse(actor, orderResponsesMatch[1], body));
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const orderSelectResponseMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)\/select-response\/([^/]+)$/);
  if (orderSelectResponseMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.auctions");
    if (!actor) return true;
    const body = await readObjectBodyOr400<SelectResponseInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, loadsStore.selectResponse(actor, orderSelectResponseMatch[1], orderSelectResponseMatch[2], body));
    } catch (error) {
      sendLoadsError(response, error);
    }
    return true;
  }

  const selectionPlansMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)\/selection-plans$/);
  if (selectionPlansMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "loads.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: loadsStore.listSelectionPlans(actor, { orderId: selectionPlansMatch[1] }) });
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "loads.auctions");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateSelectionPlanInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, loadsStore.createSelectionPlan(actor, selectionPlansMatch[1], body));
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const selectionPlanSelectMatch = url.pathname.match(/^\/api\/v1\/loads\/selection-plans\/([^/]+)\/select$/);
  if (selectionPlanSelectMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.auctions");
    if (!actor) return true;
    const body = await readObjectBodyOr400<SelectSelectionCandidateInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, loadsStore.selectPlanCandidate(actor, selectionPlanSelectMatch[1], body));
    } catch (error) {
      sendLoadsError(response, error);
    }
    return true;
  }

  const orderConvertMatch = url.pathname.match(/^\/api\/v1\/loads\/orders\/([^/]+)\/convert$/);
  if (orderConvertMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "loads.forwarding");
    if (!actor) return true;
    const body = await readObjectBodyOr400<ConvertLoadOrderInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, loadsStore.convertOrder(actor, orderConvertMatch[1], body));
    } catch (error) {
      sendLoadsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/loads/partners") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "loads.read");
      if (!actor) return true;
      sendJson(response, 200, { data: loadsStore.listPartnerOrganizations(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "loads.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreatePartnerOrganizationInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, loadsStore.createPartnerOrganization(actor, body));
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/loads/offers") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "loads.read");
      if (!actor) return true;
      sendJson(response, 200, {
        data: loadsStore.listTransportOffers(actor, {
          status: url.searchParams.get("status") as never
        })
      });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "loads.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateAvailableTransportOfferInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, loadsStore.createTransportOffer(actor, body));
      } catch (error) {
        sendLoadsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  return false;
}

function sendLoadsError(response: ServerResponse, error: unknown) {
  if (error instanceof LoadsError) {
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
