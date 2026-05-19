import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, readObjectBodyOr400, sendJson } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { FuelError, fuelStore } from "./store.ts";
import type {
  CreateFuelCardInput,
  CreateFuelPolicyInput,
  CreateFuelPriceInput,
  CreateFuelStationInput,
  NearbyStationCheckInput,
  PlanFuelInput,
  RecordActualRefuelInput,
  SyncFuelSensorInput,
  UpdateFuelCardInput,
  UpdateFuelPolicyInput,
  UpdateFuelStationInput
} from "./types.ts";

export async function routeFuel(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/fuel/stations") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fuel.read");
      if (!actor) return true;
      sendJson(response, 200, { data: fuelStore.listStations(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fuel.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateFuelStationInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, await fuelStore.createStation(actor, body));
      } catch (error) {
        sendFuelError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const stationMatch = url.pathname.match(/^\/api\/v1\/fuel\/stations\/([^/]+)$/);
  if (stationMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateFuelStationInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await fuelStore.updateStation(actor, stationMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const stationArchiveMatch = url.pathname.match(/^\/api\/v1\/fuel\/stations\/([^/]+)\/archive$/);
  if (stationArchiveMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, fuelStore.archiveStation(actor, stationArchiveMatch[1]));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const stationPricesMatch = url.pathname.match(/^\/api\/v1\/fuel\/stations\/([^/]+)\/prices$/);
  if (stationPricesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fuel.read");
      if (!actor) return true;
      sendJson(response, 200, { data: fuelStore.listPrices(actor, stationPricesMatch[1]) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fuel.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateFuelPriceInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fuelStore.createPrice(actor, stationPricesMatch[1], body));
      } catch (error) {
        sendFuelError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/fuel/cards") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fuel.read");
      if (!actor) return true;
      sendJson(response, 200, { data: fuelStore.listCards(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fuel.cards");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateFuelCardInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fuelStore.createCard(actor, body));
      } catch (error) {
        sendFuelError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const cardMatch = url.pathname.match(/^\/api\/v1\/fuel\/cards\/([^/]+)$/);
  if (cardMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.cards");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateFuelCardInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, fuelStore.updateCard(actor, cardMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const cardActionMatch = url.pathname.match(/^\/api\/v1\/fuel\/cards\/([^/]+)\/(block|unblock|archive)$/);
  if (cardActionMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.cards");
    if (!actor) return true;
    try {
      const action = cardActionMatch[2];
      const card = action === "block"
        ? fuelStore.blockCard(actor, cardActionMatch[1])
        : action === "unblock"
          ? fuelStore.unblockCard(actor, cardActionMatch[1])
          : fuelStore.archiveCard(actor, cardActionMatch[1]);
      sendJson(response, 200, card);
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fuel/policies") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fuel.read");
      if (!actor) return true;
      sendJson(response, 200, { data: fuelStore.listPolicies(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fuel.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateFuelPolicyInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fuelStore.createPolicy(actor, body));
      } catch (error) {
        sendFuelError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const policyMatch = url.pathname.match(/^\/api\/v1\/fuel\/policies\/([^/]+)$/);
  if (policyMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateFuelPolicyInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, fuelStore.updatePolicy(actor, policyMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const policyArchiveMatch = url.pathname.match(/^\/api\/v1\/fuel\/policies\/([^/]+)\/archive$/);
  if (policyArchiveMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, fuelStore.archivePolicy(actor, policyArchiveMatch[1]));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fuel/plans") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.read");
    if (!actor) return true;
    sendJson(response, 200, { data: fuelStore.listPlans(actor, url.searchParams.get("orderId") ?? undefined) });
    return true;
  }

  if (url.pathname === "/api/v1/fuel/transactions") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.read");
    if (!actor) return true;
    sendJson(response, 200, {
      data: fuelStore.listActualRefuels(actor, {
        planId: url.searchParams.get("planId") ?? undefined,
        orderId: url.searchParams.get("orderId") ?? undefined,
        vehicleId: url.searchParams.get("vehicleId") ?? undefined,
        source: fuelSourceParam(url.searchParams.get("source"))
      })
    });
    return true;
  }

  const orderPlanMatch = url.pathname.match(/^\/api\/v1\/fuel\/orders\/([^/]+)\/plans$/);
  if (orderPlanMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.plan");
    if (!actor) return true;
    const body = await readObjectBodyOr400<PlanFuelInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await fuelStore.planOrderFuel(actor, orderPlanMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const planMatch = url.pathname.match(/^\/api\/v1\/fuel\/plans\/([^/]+)$/);
  if (planMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, fuelStore.getPlan(actor, planMatch[1]));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const planRebuildMatch = url.pathname.match(/^\/api\/v1\/fuel\/plans\/([^/]+)\/rebuild$/);
  if (planRebuildMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.plan");
    if (!actor) return true;
    const body = await readObjectBodyOr400<PlanFuelInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await fuelStore.rebuildPlan(actor, planRebuildMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const actualRefuelMatch = url.pathname.match(/^\/api\/v1\/fuel\/plans\/([^/]+)\/actual-refuels$/);
  if (actualRefuelMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fuel.read");
      if (!actor) return true;
      sendJson(response, 200, { data: fuelStore.listActualRefuels(actor, { planId: actualRefuelMatch[1] }) });
      return true;
    }
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<RecordActualRefuelInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, fuelStore.recordActualRefuel(actor, actualRefuelMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const sensorSyncMatch = url.pathname.match(/^\/api\/v1\/fuel\/vehicles\/([^/]+)\/sensors\/sync$/);
  if (sensorSyncMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<SyncFuelSensorInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, fuelStore.syncFuelSensors(actor, sensorSyncMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  const nearbyMatch = url.pathname.match(/^\/api\/v1\/fuel\/vehicles\/([^/]+)\/nearby-stations\/check$/);
  if (nearbyMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<NearbyStationCheckInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, fuelStore.checkNearbyStations(actor, nearbyMatch[1], body));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fuel/events") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.read");
    if (!actor) return true;
    sendJson(response, 200, {
      data: fuelStore.listEvents(actor, {
        planId: url.searchParams.get("planId") ?? undefined,
        vehicleId: url.searchParams.get("vehicleId") ?? undefined
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/fuel/reports/plan-fact") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fuel.reports");
    if (!actor) return true;
    try {
      sendJson(response, 200, fuelStore.buildPlanFactReport(actor, {
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined
      }));
    } catch (error) {
      sendFuelError(response, error);
    }
    return true;
  }

  return false;
}

function sendFuelError(response: ServerResponse, error: unknown) {
  if (error instanceof FuelError || hasApiErrorShape(error)) {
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

function fuelSourceParam(source: string | null) {
  if (source === "manual" || source === "fuel_card" || source === "sensor") return source;
  return undefined;
}
