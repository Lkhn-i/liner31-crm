import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, notFound, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { coreStore } from "../core/store.ts";
import { masterDataStore } from "./store.ts";
import type { ImportEntityType, ImportRow, MasterEntityName } from "./types.ts";

const entityNames = new Set<MasterEntityName>([
  "vehicles",
  "trailers",
  "drivers",
  "vehicle-groups",
  "transport-columns",
  "couplings",
  "counterparties",
  "addresses",
  "counterparty-points",
  "geofences"
]);

const importEntityNames = new Set<ImportEntityType>(["vehicles", "trailers", "drivers", "counterparties", "addresses"]);

export async function routeMasterData(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/master-data/templates" && request.method === "GET") {
    const actor = requireActor(request, response, "master_data.export");
    if (!actor) return true;
    sendJson(response, 200, {
      data: {
        vehicles: ["plateNumber", "brand", "model", "vin", "externalSystem", "externalId"],
        trailers: ["plateNumber", "trailerType", "externalSystem", "externalId"],
        drivers: ["fullName", "phone", "licenseNumber", "externalSystem", "externalId"],
        counterparties: ["name", "type", "inn", "kpp", "externalSystem", "externalId"],
        addresses: ["originalText", "normalizedText"]
      }
    });
    return true;
  }

  const assignableDriverMatch = url.pathname.match(/^\/api\/v1\/master-data\/drivers\/([^/]+)\/assignable$/);
  if (assignableDriverMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.read");
    if (!actor) return true;
    const result = masterDataStore.assertDriverAssignable(actor, assignableDriverMatch[1]);
    sendJson(response, result.ok ? 200 : 409, result);
    return true;
  }

  const archiveMatch = url.pathname.match(/^\/api\/v1\/master-data\/([^/]+)\/([^/]+)\/archive$/);
  if (archiveMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const entity = archiveMatch[1] as MasterEntityName;
    if (!entityNames.has(entity)) return false;
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    const archived = masterDataStore.archiveEntityByName(actor, entity, archiveMatch[2]);
    if (!archived) {
      notFound(request, response);
      return true;
    }
    coreStore.addAuditLog(actor.organization.id, actor.user.id, `master_data.${entity}.archived`, entity, archiveMatch[2], {});
    sendJson(response, 200, archived);
    return true;
  }

  const importMatch = url.pathname.match(/^\/api\/v1\/master-data\/([^/]+)\/import$/);
  if (importMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const entity = importMatch[1] as ImportEntityType;
    if (!importEntityNames.has(entity)) return false;
    const actor = requireActor(request, response, "master_data.import");
    if (!actor) return true;
    const body = await readBodyOr400<{ rows?: ImportRow[] }>(request, response);
    if (!body) return true;
    if (!Array.isArray(body.rows)) {
      badRequest(response, "rows array is required");
      return true;
    }
    const job = masterDataStore.importRows(actor, entity, body.rows);
    coreStore.addAuditLog(actor.organization.id, actor.user.id, `master_data.${entity}.imported`, "import_job", job.id, {
      rowsTotal: job.rowsTotal,
      rowsSuccess: job.rowsSuccess,
      rowsFailed: job.rowsFailed
    });
    sendJson(response, 200, job);
    return true;
  }

  const exportMatch = url.pathname.match(/^\/api\/v1\/master-data\/([^/]+)\/export$/);
  if (exportMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const entity = exportMatch[1] as ImportEntityType;
    if (!importEntityNames.has(entity)) return false;
    const actor = requireActor(request, response, "master_data.export");
    if (!actor) return true;
    sendJson(response, 200, {
      data: masterDataStore.exportRows(actor, entity),
      meta: {
        format: "json_rows",
        excelCompatibility: "Rows match the stage 3 import template and can be converted to XLSX later."
      }
    });
    return true;
  }

  const counterpartyHistoryMatch = url.pathname.match(/^\/api\/v1\/master-data\/counterparties\/([^/]+)\/history$/);
  if (counterpartyHistoryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: masterDataStore.listCounterpartyHistory(actor, counterpartyHistoryMatch[1]) });
    } catch (error) {
      badRequest(response, error instanceof Error ? error.message : String(error));
    }
    return true;
  }

  const carrierBlockMatch = url.pathname.match(/^\/api\/v1\/master-data\/counterparties\/([^/]+)\/carrier-block$/);
  if (carrierBlockMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ code?: any; comment?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, masterDataStore.blockCarrier(actor, carrierBlockMatch[1], body));
    } catch (error) {
      badRequest(response, error instanceof Error ? error.message : String(error));
    }
    return true;
  }

  const carrierUnblockMatch = url.pathname.match(/^\/api\/v1\/master-data\/counterparties\/([^/]+)\/carrier-unblock$/);
  if (carrierUnblockMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ reasonId?: string; comment?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, masterDataStore.unblockCarrier(actor, carrierUnblockMatch[1], body));
    } catch (error) {
      badRequest(response, error instanceof Error ? error.message : String(error));
    }
    return true;
  }

  const carrierCorrectionRuleMatch = url.pathname.match(/^\/api\/v1\/master-data\/counterparties\/([^/]+)\/correction-rules$/);
  if (carrierCorrectionRuleMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    const body = await readBodyOr400<Record<string, unknown>>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, masterDataStore.addCarrierCorrectionRule(actor, carrierCorrectionRuleMatch[1], body as any));
    } catch (error) {
      badRequest(response, error instanceof Error ? error.message : String(error));
    }
    return true;
  }

  const entityMatch = url.pathname.match(/^\/api\/v1\/master-data\/([^/]+)$/);
  if (entityMatch) {
    const entity = entityMatch[1] as MasterEntityName;
    if (!entityNames.has(entity)) return false;

    if (request.method === "GET") {
      const actor = requireActor(request, response, "master_data.read");
      if (!actor) return true;
      const includeArchived = url.searchParams.get("includeArchived") === "true";
      sendJson(response, 200, { data: masterDataStore.listEntity(actor, entity, includeArchived) });
      return true;
    }

    if (request.method === "POST") {
      const actor = requireActor(request, response, "master_data.manage");
      if (!actor) return true;
      const body = await readBodyOr400<Record<string, unknown>>(request, response);
      if (!body) return true;
      try {
        const created = createEntity(actor, entity, body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, `master_data.${entity}.created`, entity, created.id, {});
        sendJson(response, 201, created);
      } catch (error) {
        badRequest(response, error instanceof Error ? error.message : String(error));
      }
      return true;
    }

    methodNotAllowed(response);
    return true;
  }

  const entityIdMatch = url.pathname.match(/^\/api\/v1\/master-data\/([^/]+)\/([^/]+)$/);
  if (entityIdMatch) {
    const entity = entityIdMatch[1] as MasterEntityName;
    if (!entityNames.has(entity)) return false;
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "master_data.manage");
    if (!actor) return true;
    const body = await readBodyOr400<Record<string, unknown>>(request, response);
    if (!body) return true;
    const updated = updateEntity(actor, entity, entityIdMatch[2], body);
    if (!updated) {
      notFound(request, response);
      return true;
    }
    coreStore.addAuditLog(actor.organization.id, actor.user.id, `master_data.${entity}.updated`, entity, entityIdMatch[2], {});
    sendJson(response, 200, updated);
    return true;
  }

  return false;
}

function createEntity(actor: any, entity: MasterEntityName, body: Record<string, unknown>): any {
  if (entity === "vehicles") return masterDataStore.createVehicle(actor, body as any);
  if (entity === "trailers") return masterDataStore.createTrailer(actor, body as any);
  if (entity === "drivers") return masterDataStore.createDriver(actor, body as any);
  if (entity === "vehicle-groups") return masterDataStore.createVehicleGroup(actor, body as any);
  if (entity === "transport-columns") return masterDataStore.createTransportColumn(actor, body as any);
  if (entity === "couplings") return masterDataStore.createCoupling(actor, body as any);
  if (entity === "counterparties") return masterDataStore.createCounterparty(actor, body as any);
  if (entity === "addresses") return masterDataStore.createAddress(actor, body as any);
  if (entity === "counterparty-points") return masterDataStore.createCounterpartyPoint(actor, body as any);
  if (entity === "geofences") return masterDataStore.createGeofence(actor, body as any);
}

function updateEntity(actor: any, entity: MasterEntityName, id: string, body: Record<string, unknown>): any {
  if (entity === "vehicles") return masterDataStore.updateVehicle(actor, id, body as any);
  if (entity === "trailers") return masterDataStore.updateTrailer(actor, id, body as any);
  if (entity === "drivers") return masterDataStore.updateDriver(actor, id, body as any);
  if (entity === "counterparties") return masterDataStore.updateCounterparty(actor, id, body as any);
  return null;
}
