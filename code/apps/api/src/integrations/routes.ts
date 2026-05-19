import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { integrationsStore, IntegrationsError } from "./store.ts";
import type {
  DeliveryProviderInput,
  DeliveryProviderTestInput,
  DeliverySendInput,
  ExportEntityType,
  ExportRowsInput,
  ImportEntityType,
  ImportRowsInput,
  ReplayDeadLetterInput,
  RetryTaskInput,
  SyncSystemInput
} from "./types.ts";

const importEntities: ImportEntityType[] = ["vehicles", "trailers", "drivers", "orders"];
const exportEntities: ExportEntityType[] = ["order_statuses", "execution_facts"];

export async function routeIntegrations(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/integrations/systems") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "integrations.manage");
      if (!actor) return true;
      sendJson(response, 200, { data: integrationsStore.listSystems(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "integrations.manage");
      if (!actor) return true;
      const body = await readBodyOr400<SyncSystemInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, integrationsStore.createSystem(actor, body));
      } catch (error) {
        sendIntegrationsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const systemMatch = url.pathname.match(/^\/api\/v1\/integrations\/systems\/([^/]+)$/);
  if (systemMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<Partial<SyncSystemInput>>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, integrationsStore.updateSystem(actor, systemMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const importMatch = url.pathname.match(/^\/api\/v1\/integrations\/systems\/([^/]+)\/import\/([^/]+)$/);
  if (importMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<ImportRowsInput>(request, response);
    if (!body) return true;
    try {
      const entityType = parseImportEntity(importMatch[2]);
      sendJson(response, 202, integrationsStore.createImportTask(actor, importMatch[1], entityType, body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const exportMatch = url.pathname.match(/^\/api\/v1\/integrations\/systems\/([^/]+)\/export\/([^/]+)$/);
  if (exportMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<ExportRowsInput>(request, response);
    if (!body) return true;
    try {
      const entityType = parseExportEntity(exportMatch[2]);
      sendJson(response, 202, integrationsStore.createExportTask(actor, exportMatch[1], entityType, body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/integrations/tasks") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listTasks(actor, {
        systemId: url.searchParams.get("systemId") ?? undefined,
        status: url.searchParams.get("status") as never
      })
    });
    return true;
  }

  const taskRunMatch = url.pathname.match(/^\/api\/v1\/integrations\/tasks\/([^/]+)\/run$/);
  if (taskRunMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, integrationsStore.runTask(actor, taskRunMatch[1]));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const taskRetryMatch = url.pathname.match(/^\/api\/v1\/integrations\/tasks\/([^/]+)\/retry$/);
  if (taskRetryMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<RetryTaskInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, integrationsStore.retryTask(actor, taskRetryMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const taskMatch = url.pathname.match(/^\/api\/v1\/integrations\/tasks\/([^/]+)$/);
  if (taskMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, integrationsStore.getTask(actor, taskMatch[1]));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/integrations/logs") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listLogs(actor, {
        systemId: url.searchParams.get("systemId") ?? undefined,
        taskId: url.searchParams.get("taskId") ?? undefined,
        status: url.searchParams.get("status") as never
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/integrations/mappings") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listMappings(actor, {
        systemId: url.searchParams.get("systemId") ?? undefined,
        entityType: url.searchParams.get("entityType") as never
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/integrations/delivery/providers") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "integrations.manage");
      if (!actor) return true;
      sendJson(response, 200, { data: integrationsStore.listDeliveryProviders(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "integrations.manage");
      if (!actor) return true;
      const body = await readBodyOr400<DeliveryProviderInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, integrationsStore.createDeliveryProvider(actor, body));
      } catch (error) {
        sendIntegrationsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const deliveryProviderMatch = url.pathname.match(/^\/api\/v1\/integrations\/delivery\/providers\/([^/]+)$/);
  if (deliveryProviderMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<Partial<DeliveryProviderInput>>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, integrationsStore.updateDeliveryProvider(actor, deliveryProviderMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const deliveryProviderTestMatch = url.pathname.match(/^\/api\/v1\/integrations\/delivery\/providers\/([^/]+)\/test$/);
  if (deliveryProviderTestMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<DeliveryProviderTestInput>(request, response);
    if (body === null) return true;
    try {
      sendJson(response, 200, await integrationsStore.testDeliveryProvider(actor, deliveryProviderTestMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  const deliveryProviderSendMatch = url.pathname.match(/^\/api\/v1\/integrations\/delivery\/providers\/([^/]+)\/send$/);
  if (deliveryProviderSendMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<DeliverySendInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await integrationsStore.sendDelivery(actor, deliveryProviderSendMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/integrations/delivery/attempts") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listDeliveryAttempts(actor, {
        providerId: url.searchParams.get("providerId") ?? undefined,
        status: url.searchParams.get("status") as never
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/integrations/dead-letters") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listDeadLetters(actor, {
        sourceType: url.searchParams.get("sourceType") as never,
        status: url.searchParams.get("status") as never
      })
    });
    return true;
  }

  const deadLetterReplayMatch = url.pathname.match(/^\/api\/v1\/integrations\/dead-letters\/([^/]+)\/replay$/);
  if (deadLetterReplayMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    const body = await readBodyOr400<ReplayDeadLetterInput>(request, response);
    if (body === null) return true;
    try {
      sendJson(response, 200, await integrationsStore.replayDeadLetter(actor, deadLetterReplayMatch[1], body));
    } catch (error) {
      sendIntegrationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/integrations/operator-feed") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listOperatorFeed(actor, parseLimit(url.searchParams.get("limit")))
    });
    return true;
  }

  if (url.pathname === "/api/v1/integrations/alerts") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.listAlerts(actor, parseLimit(url.searchParams.get("limit")))
    });
    return true;
  }

  if (url.pathname === "/api/v1/integrations/monitoring") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "integrations.manage");
    if (!actor) return true;
    sendJson(response, 200, {
      data: integrationsStore.getMonitoringOverview(actor, parseLimit(url.searchParams.get("limit")) ?? 10)
    });
    return true;
  }

  return false;
}

function parseImportEntity(value: string): ImportEntityType {
  if (!importEntities.includes(value as ImportEntityType)) throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported import entity: ${value}`);
  return value as ImportEntityType;
}

function parseExportEntity(value: string): ExportEntityType {
  if (!exportEntities.includes(value as ExportEntityType)) throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported export entity: ${value}`);
  return value as ExportEntityType;
}

function parseLimit(value: string | null) {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function sendIntegrationsError(response: ServerResponse, error: unknown) {
  if (error instanceof IntegrationsError) {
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

