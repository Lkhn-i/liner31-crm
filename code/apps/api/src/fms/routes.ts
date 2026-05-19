import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, readObjectBodyOr400, sendJson } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { FmsError, fmsStore } from "./store.ts";
import type {
  CreateDriverRequestInput,
  CreateInspectionRecordInput,
  CreateMaintenancePlanInput,
  CreateReadinessEvidenceInput,
  CreateResourceDocumentInput,
  CreateServicePointEventInput,
  CreateServiceWorkInput,
  CreateShiftHandoverInput,
  FmsVehicleReadinessQuery,
  UpdateReleaseReadinessInput,
  UpdateServiceWorkStatusInput
} from "./types.ts";

export async function routeFms(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/fms/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fms.read");
    if (!actor) return true;
    sendJson(response, 200, fmsStore.getWorkspace(actor));
    return true;
  }

  if (url.pathname === "/api/v1/fms/maintenance-plans") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listMaintenancePlans(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined,
            status: (url.searchParams.get("status") as never) ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateMaintenancePlanInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createMaintenancePlan(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const maintenancePlanCancelMatch = url.pathname.match(/^\/api\/v1\/fms\/maintenance-plans\/([^/]+)\/cancel$/);
  if (maintenancePlanCancelMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fms.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, fmsStore.cancelMaintenancePlan(actor, maintenancePlanCancelMatch[1], body.reason));
    } catch (error) {
      sendFmsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fms/shift-handovers") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listShiftHandovers(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateShiftHandoverInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createShiftHandover(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const handoverActionMatch = url.pathname.match(/^\/api\/v1\/fms\/shift-handovers\/([^/]+)\/(complete|cancel)$/);
  if (handoverActionMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fms.manage");
    if (!actor) return true;
    try {
      const result = handoverActionMatch[2] === "complete"
        ? fmsStore.completeShiftHandover(actor, handoverActionMatch[1])
        : fmsStore.cancelShiftHandover(actor, handoverActionMatch[1]);
      sendJson(response, 200, result);
    } catch (error) {
      sendFmsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fms/driver-requests") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listDriverRequests(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined,
            status: (url.searchParams.get("status") as never) ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.request");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateDriverRequestInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createDriverRequest(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/fms/service-works") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listServiceWorks(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined,
            status: (url.searchParams.get("status") as never) ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateServiceWorkInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createServiceWork(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const serviceWorkMatch = url.pathname.match(/^\/api\/v1\/fms\/service-works\/([^/]+)$/);
  if (serviceWorkMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fms.manage");
    if (!actor) return true;
    const body = await readObjectBodyOr400<UpdateServiceWorkStatusInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, fmsStore.updateServiceWorkStatus(actor, serviceWorkMatch[1], body));
    } catch (error) {
      sendFmsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/fms/inspections") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listInspectionRecords(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateInspectionRecordInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createInspectionRecord(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/fms/resource-documents") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listResourceDocuments(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined,
            entityType: (url.searchParams.get("entityType") as never) ?? undefined,
            entityId: url.searchParams.get("entityId") ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.manage");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateResourceDocumentInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createResourceDocument(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/fms/readiness-evidence") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listReadinessEvidence(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.evidence");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateReadinessEvidenceInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createReadinessEvidence(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/fms/service-point-events") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listServicePointEvents(actor, {
            vehicleId: url.searchParams.get("vehicleId") ?? undefined
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.evidence");
      if (!actor) return true;
      const body = await readObjectBodyOr400<CreateServicePointEventInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.createServicePointEvent(actor, body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const vehicleReleaseReadinessMatch = url.pathname.match(/^\/api\/v1\/fms\/vehicles\/([^/]+)\/release-readiness$/);
  if (vehicleReleaseReadinessMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "fms.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, {
          data: fmsStore.listReleaseReadiness(actor, {
            vehicleId: vehicleReleaseReadinessMatch[1]
          })
        });
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "fms.release");
      if (!actor) return true;
      const body = await readObjectBodyOr400<UpdateReleaseReadinessInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, fmsStore.setVehicleReleaseReadiness(actor, vehicleReleaseReadinessMatch[1], body));
      } catch (error) {
        sendFmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const vehicleReadinessMatch = url.pathname.match(/^\/api\/v1\/fms\/vehicles\/([^/]+)\/readiness$/);
  if (vehicleReadinessMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "fms.read");
    if (!actor) return true;
    try {
      const query: FmsVehicleReadinessQuery = {
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined
      };
      sendJson(response, 200, fmsStore.getVehicleReadiness(actor, vehicleReadinessMatch[1], query));
    } catch (error) {
      sendFmsError(response, error);
    }
    return true;
  }

  return false;
}

function sendFmsError(response: ServerResponse, error: unknown) {
  if (error instanceof FmsError) {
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
