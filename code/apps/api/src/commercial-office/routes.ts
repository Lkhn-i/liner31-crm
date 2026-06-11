import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, readObjectBodyOr400, sendJson } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { commercialOfficeStore, CommercialOfficeError } from "./store.ts";
import type {
  CommercialPartyKind,
  CommercialReportGroupBy,
  CommercialClaimStatus,
  CreateClientRequestInput,
  CreateCommercialCardInput,
  CreateCommercialClaimInput,
  CreateCommercialInteractionInput,
  ConvertClientRequestInput,
  UpdateCommercialCardInput,
  UpdateCommercialClaimInput
} from "./types.ts";

const reportGroups = new Set<CommercialReportGroupBy>(["client", "direction", "carrier", "manager", "margin"]);

export async function routeCommercialOffice(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/commercial-office/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "crm.read");
    if (!actor) return true;
    sendJson(response, 200, commercialOfficeStore.getWorkspace(actor));
    return true;
  }

  if (url.pathname === "/api/v1/commercial-office/cards") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "crm.read");
      if (!actor) return true;
      sendJson(response, 200, {
        data: commercialOfficeStore.listCards(actor, {
          partyKind: (url.searchParams.get("partyKind") as CommercialPartyKind | null) ?? undefined,
          status: url.searchParams.get("status") as never
        })
      });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "crm.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateCommercialCardInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, commercialOfficeStore.createCard(actor, body));
      } catch (error) {
        sendCommercialOfficeError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const cardMatch = url.pathname.match(/^\/api\/v1\/commercial-office\/cards\/([^/]+)$/);
  if (cardMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "crm.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateCommercialCardInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, commercialOfficeStore.updateCard(actor, cardMatch[1], body));
    } catch (error) {
      sendCommercialOfficeError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/commercial-office/client-requests") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "crm.read");
      if (!actor) return true;
      sendJson(response, 200, {
        data: commercialOfficeStore.listClientRequests(actor, {
          status: url.searchParams.get("status") as never
        })
      });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "crm.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateClientRequestInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, commercialOfficeStore.createClientRequest(actor, body));
      } catch (error) {
        sendCommercialOfficeError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const convertRequestMatch = url.pathname.match(/^\/api\/v1\/commercial-office\/client-requests\/([^/]+)\/convert$/);
  if (convertRequestMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "crm.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<ConvertClientRequestInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, commercialOfficeStore.convertClientRequest(actor, convertRequestMatch[1], body));
    } catch (error) {
      sendCommercialOfficeError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/commercial-office/interactions") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "crm.read");
      if (!actor) return true;
      sendJson(response, 200, {
        data: commercialOfficeStore.listInteractions(actor, {
          cardId: url.searchParams.get("cardId") ?? undefined,
          counterpartyId: url.searchParams.get("counterpartyId") ?? undefined,
          clientRequestId: url.searchParams.get("clientRequestId") ?? undefined,
          orderId: url.searchParams.get("orderId") ?? undefined
        })
      });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "crm.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateCommercialInteractionInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, commercialOfficeStore.createInteraction(actor, body));
      } catch (error) {
        sendCommercialOfficeError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/commercial-office/claims") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "crm.read");
      if (!actor) return true;
      sendJson(response, 200, {
        data: commercialOfficeStore.listClaims(actor, {
          status: (url.searchParams.get("status") as CommercialClaimStatus | null) ?? undefined,
          orderId: url.searchParams.get("orderId") ?? undefined,
          counterpartyId: url.searchParams.get("counterpartyId") ?? undefined
        })
      });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "crm.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateCommercialClaimInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, commercialOfficeStore.createClaim(actor, body));
      } catch (error) {
        sendCommercialOfficeError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const claimMatch = url.pathname.match(/^\/api\/v1\/commercial-office\/claims\/([^/]+)$/);
  if (claimMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "crm.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateCommercialClaimInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, commercialOfficeStore.updateClaim(actor, claimMatch[1], body));
    } catch (error) {
      sendCommercialOfficeError(response, error);
    }
    return true;
  }

  const reportMatch = url.pathname.match(/^\/api\/v1\/commercial-office\/reports\/([^/]+)$/);
  if (reportMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const groupBy = reportMatch[1] as CommercialReportGroupBy;
    if (!reportGroups.has(groupBy)) return false;
    const actor = requireActor(request, response, "crm.reports");
    if (!actor) return true;
    sendJson(response, 200, commercialOfficeStore.buildCommercialReport(actor, groupBy));
    return true;
  }

  return false;
}

function sendCommercialOfficeError(response: ServerResponse, error: unknown) {
  if (error instanceof CommercialOfficeError) {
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
