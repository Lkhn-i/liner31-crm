import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { planningStore, PlanningError } from "./store.ts";
import type {
  AddVehicleCommentInput,
  CreateServiceWindowInput,
  CreateShiftHandoverInput,
  DecideRecommendationInput,
  GenerateRecommendationsInput,
  PlanningRecommendation
} from "./types.ts";

const recommendationStatuses: PlanningRecommendation["status"][] = ["open", "accepted", "rejected", "expired"];

export async function routePlanning(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/planning/board") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, planningStore.getBoard(actor, boardQueryFromUrl(url)));
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/planning/board/updates" || url.pathname === "/api/v1/planning/events") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.read");
    if (!actor) return true;
    const sinceRevision = Number(url.searchParams.get("sinceRevision") ?? url.searchParams.get("afterRevision") ?? "0");
    if (!Number.isFinite(sinceRevision) || sinceRevision < 0) {
      badRequest(response, "sinceRevision must be a non-negative number");
      return true;
    }
    sendJson(response, 200, planningStore.listBoardUpdates(actor, sinceRevision));
    return true;
  }

  if (url.pathname === "/api/v1/planning/availability") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.read");
    if (!actor) return true;
    try {
      const vehicleId = url.searchParams.get("vehicleId") ?? undefined;
      const board = planningStore.getBoard(actor, boardQueryFromUrl(url));
      sendJson(response, 200, {
        revision: board.revision,
        data: vehicleId ? board.rows.filter((row) => row.vehicle.id === vehicleId) : board.rows
      });
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/planning/service-windows") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "planning.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: planningStore.listServiceWindows(actor, { vehicleId: url.searchParams.get("vehicleId") ?? undefined })
        });
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "planning.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CreateServiceWindowInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, planningStore.createServiceWindow(actor, body));
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const serviceWindowCancelMatch = url.pathname.match(/^\/api\/v1\/planning\/service-windows\/([^/]+)\/cancel$/);
  if (serviceWindowCancelMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.manage");
    if (!actor) return true;
    const body = await readBodyOr400<DecideRecommendationInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, planningStore.cancelServiceWindow(actor, serviceWindowCancelMatch[1], body.reason));
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/planning/shift-handovers") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "planning.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: planningStore.listShiftHandovers(actor, { vehicleId: url.searchParams.get("vehicleId") ?? undefined })
        });
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "planning.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CreateShiftHandoverInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, planningStore.createShiftHandover(actor, body));
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const shiftHandoverActionMatch = url.pathname.match(/^\/api\/v1\/planning\/shift-handovers\/([^/]+)\/(complete|cancel)$/);
  if (shiftHandoverActionMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.manage");
    if (!actor) return true;
    try {
      const result = shiftHandoverActionMatch[2] === "complete"
        ? planningStore.completeShiftHandover(actor, shiftHandoverActionMatch[1])
        : planningStore.cancelShiftHandover(actor, shiftHandoverActionMatch[1]);
      sendJson(response, 200, result);
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  const vehicleCommentsMatch = url.pathname.match(/^\/api\/v1\/planning\/vehicles\/([^/]+)\/comments$/);
  if (vehicleCommentsMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "planning.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: planningStore.listVehicleComments(actor, vehicleCommentsMatch[1]) });
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "planning.manage");
      if (!actor) return true;
      const body = await readBodyOr400<AddVehicleCommentInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, planningStore.addVehicleComment(actor, vehicleCommentsMatch[1], body));
      } catch (error) {
        sendPlanningError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/planning/recommendations/generate") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.recommend");
    if (!actor) return true;
    const body = await readBodyOr400<GenerateRecommendationsInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, { data: planningStore.generateRecommendations(actor, body) });
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/planning/recommendations") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, {
        data: planningStore.listRecommendations(actor, {
          status: parseRecommendationStatus(url.searchParams.get("status")),
          orderId: url.searchParams.get("orderId") ?? undefined,
          vehicleId: url.searchParams.get("vehicleId") ?? undefined
        })
      });
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  const recommendationActionMatch = url.pathname.match(/^\/api\/v1\/planning\/recommendations\/([^/]+)\/(accept|reject)$/);
  if (recommendationActionMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "planning.recommend");
    if (!actor) return true;
    const body = await readBodyOr400<DecideRecommendationInput>(request, response);
    if (!body) return true;
    try {
      const result = recommendationActionMatch[2] === "accept"
        ? planningStore.acceptRecommendation(actor, recommendationActionMatch[1], body)
        : planningStore.rejectRecommendation(actor, recommendationActionMatch[1], body);
      sendJson(response, 200, result);
    } catch (error) {
      sendPlanningError(response, error);
    }
    return true;
  }

  return false;
}

function boardQueryFromUrl(url: URL) {
  return {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    city: url.searchParams.get("city") ?? undefined
  };
}

function parseRecommendationStatus(status: string | null): PlanningRecommendation["status"] | undefined {
  if (!status) return undefined;
  if (!recommendationStatuses.includes(status as PlanningRecommendation["status"])) {
    throw new PlanningError("RECOMMENDATION_STATUS_UNSUPPORTED", `Unsupported recommendation status: ${status}`);
  }
  return status as PlanningRecommendation["status"];
}

function sendPlanningError(response: ServerResponse, error: unknown) {
  if (error instanceof PlanningError) {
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

