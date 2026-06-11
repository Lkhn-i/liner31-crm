import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import {
  adminModuleKeys,
  billingEditions,
  dynamicFieldEntities,
  type CreateBillingDocumentInput,
  type CreateBillingPaymentInput,
  type CreateBillingWriteOffInput,
  type DynamicFieldEntity,
  type ServiceUserInput,
  type UpdateBillingAccountInput,
  type UpdateFieldSchemaInput,
  type UpdateModuleInput
} from "./types.ts";
import { adminPlatformStore, AdminPlatformError } from "./store.ts";

export async function routeAdminPlatform(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/admin-platform/workspace") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.read");
    if (!actor) return true;
    sendJson(response, 200, adminPlatformStore.getWorkspace(actor));
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/modules") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.read");
    if (!actor) return true;
    sendJson(response, 200, { data: adminPlatformStore.listModules(actor) });
    return true;
  }

  const moduleMatch = url.pathname.match(/^\/api\/v1\/admin-platform\/modules\/([^/]+)$/);
  if (moduleMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const key = parseModuleKey(moduleMatch[1]);
    if (!key) {
      badRequest(response, "Неизвестный раздел администрирования.");
      return true;
    }
    const body = await readBodyOr400<UpdateModuleInput>(request, response);
    if (!body) return true;
    if (body.minimumEdition && !billingEditions.includes(body.minimumEdition)) {
      badRequest(response, "Некорректная настройка раздела.");
      return true;
    }
    try {
      sendJson(response, 200, adminPlatformStore.updateModule(actor, key, body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/field-schemas") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.read");
    if (!actor) return true;
    const entityType = parseEntityType(url.searchParams.get("entityType"));
    sendJson(response, 200, { data: adminPlatformStore.listFieldSchemas(actor, entityType) });
    return true;
  }

  const fieldSchemaMatch = url.pathname.match(/^\/api\/v1\/admin-platform\/field-schemas\/([^/]+)\/([^/]+)$/);
  if (fieldSchemaMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const entityType = parseEntityType(fieldSchemaMatch[1]);
    if (!entityType) {
      badRequest(response, "unknown field entity");
      return true;
    }
    const body = await readBodyOr400<UpdateFieldSchemaInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, adminPlatformStore.updateFieldSchema(actor, entityType, decodeURIComponent(fieldSchemaMatch[2]), body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/service-users") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "admin_platform.read");
      if (!actor) return true;
      sendJson(response, 200, { data: adminPlatformStore.listServiceUsers(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "admin_platform.manage");
      if (!actor) return true;
      const body = await readBodyOr400<ServiceUserInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, adminPlatformStore.createServiceUser(actor, body));
      } catch (error) {
        sendAdminPlatformError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const serviceUserRotateMatch = url.pathname.match(/^\/api\/v1\/admin-platform\/service-users\/([^/]+)\/rotate$/);
  if (serviceUserRotateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, adminPlatformStore.rotateServiceUser(actor, serviceUserRotateMatch[1]));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  const serviceUserDisableMatch = url.pathname.match(/^\/api\/v1\/admin-platform\/service-users\/([^/]+)\/disable$/);
  if (serviceUserDisableMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, adminPlatformStore.disableServiceUser(actor, serviceUserDisableMatch[1]));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/billing") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.read");
    if (!actor) return true;
    sendJson(response, 200, {
      account: adminPlatformStore.getBillingAccount(actor),
      documents: adminPlatformStore.listBillingDocuments(actor),
      payments: adminPlatformStore.listBillingPayments(actor),
      writeOffs: adminPlatformStore.listBillingWriteOffs(actor),
      summary: adminPlatformStore.getBillingSummary(actor)
    });
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/billing/account") {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const body = await readBodyOr400<UpdateBillingAccountInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, adminPlatformStore.updateBillingAccount(actor, body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/billing/documents") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const body = await readBodyOr400<CreateBillingDocumentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, adminPlatformStore.createBillingDocument(actor, body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/billing/payments") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const body = await readBodyOr400<CreateBillingPaymentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, adminPlatformStore.createBillingPayment(actor, body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/admin-platform/billing/write-offs") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "admin_platform.manage");
    if (!actor) return true;
    const body = await readBodyOr400<CreateBillingWriteOffInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, adminPlatformStore.createBillingWriteOff(actor, body));
    } catch (error) {
      sendAdminPlatformError(response, error);
    }
    return true;
  }

  return false;
}

function parseModuleKey(value?: string | null) {
  if (!value) return undefined;
  return adminModuleKeys.includes(value as typeof adminModuleKeys[number]) ? value as typeof adminModuleKeys[number] : undefined;
}

function parseEntityType(value?: string | null): DynamicFieldEntity | undefined {
  if (!value) return undefined;
  return dynamicFieldEntities.includes(value as typeof dynamicFieldEntities[number]) ? value as DynamicFieldEntity : undefined;
}

function sendAdminPlatformError(response: ServerResponse, error: unknown) {
  if (error instanceof AdminPlatformError) {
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
