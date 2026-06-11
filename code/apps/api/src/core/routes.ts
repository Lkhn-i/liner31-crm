import type { IncomingMessage, ServerResponse } from "node:http";
import type { RoleCode } from "../../../../packages/shared/src/contracts.ts";
import { badRequest, methodNotAllowed, notFound, sendJson, readBodyOr400 } from "../http.ts";
import { getBearerToken, requireActor } from "./auth.ts";
import {
  clientFamilyForSessionClient,
  isMobileClientKind,
  type SessionClientFamily,
  type SessionClientType
} from "./mobile-access.ts";
import { listCompanySuggestions, validateCompanyRequisitesAgainstOfficialRegistry } from "./company-suggestions.ts";
import { canAssignRoleCodes, hasPermission } from "./policy.ts";
import { enforceRateLimit } from "./rate-limit.ts";
import { coreStore, isDocumentManagedFileEntity } from "./store.ts";
import type { Actor, CreateOrganizationInput, CreateRoleInput, CreateUserInput, CreateUserResult, UpdateRoleInput } from "./types.ts";

export async function routeCore(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/company-suggestions" && request.method === "GET") {
    const query = url.searchParams.get("query") ?? url.searchParams.get("q") ?? "";
    sendJson(response, 200, await listCompanySuggestions(query));
    return true;
  }

  if (url.pathname === "/api/v1/organizations" && request.method === "POST") {
    const body = await readBodyOr400<CreateOrganizationInput>(request, response);
    if (!body) return true;
    const normalizedBody = normalizeCreateOrganizationInput(body);
    const requisitesError = validateCreateOrganizationInput(normalizedBody);
    if (requisitesError) {
      badRequest(response, requisitesError);
      return true;
    }
    const registryError = await validateCompanyRequisitesAgainstOfficialRegistry(normalizedBody);
    if (registryError) {
      badRequest(response, registryError);
      return true;
    }
    sendJson(response, 201, coreStore.createOrganization(normalizedBody));
    return true;
  }

  if (url.pathname === "/api/v1/auth/login") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const body = await readBodyOr400<{ email?: string; password?: string; clientType?: string; deviceId?: string; deviceLabel?: string }>(request, response);
    if (!body) return true;
    if (!body.email || !body.password) {
      badRequest(response, "Укажите логин и пароль.");
      return true;
    }
    const clientType = resolveBrowserClientType(body.clientType);
    if (!clientType) {
      badRequest(response, "Некорректный тип клиента.");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.login", body.email)) return true;
    const result = coreStore.login(body.email, body.password, {
      clientType,
      deviceId: body.deviceId,
      deviceLabel: body.deviceLabel
    });
    if (!result) {
      sendJson(response, 401, {
        error: {
          code: "AUTH_FAILED",
          message: "Неверный логин или пароль."
        }
      });
      return true;
    }
    sendJson(response, 200, result);
    return true;
  }

  if (url.pathname === "/api/v1/auth/refresh" && request.method === "POST") {
    const body = await readBodyOr400<{ refreshToken?: string }>(request, response);
    if (!body) return true;
    if (!body.refreshToken) {
      badRequest(response, "Войдите в систему заново.");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.refresh")) return true;
    const result = coreStore.refresh(body.refreshToken);
    if (!result) {
      sendJson(response, 401, {
        error: {
          code: "REFRESH_FAILED",
          message: "Сессия устарела. Войдите заново."
        }
      });
      return true;
    }
    sendJson(response, 200, result);
    return true;
  }

  if (url.pathname === "/api/v1/auth/logout" && request.method === "POST") {
    const actor = requireActor(request, response);
    const token = getBearerToken(request);
    if (!actor || !token) return true;
    coreStore.logout(token, actor);
    sendJson(response, 200, { status: "ok" });
    return true;
  }

  if (url.pathname === "/api/v1/auth/password-reset/request" && request.method === "POST") {
    const body = await readBodyOr400<{ email?: string }>(request, response);
    if (!body) return true;
    if (!body.email) {
      badRequest(response, "email is required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.password_reset_request", body.email)) return true;
    const reset = coreStore.requestPasswordReset(body.email);
    sendJson(response, 202, {
      status: "accepted",
      ...(!shouldExposePasswordResetDebug() || !reset ? {} : {
        debug: {
          requestId: reset.id,
          resetToken: reset.token,
          expiresAt: reset.expiresAt
        }
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/auth/password-reset/confirm" && request.method === "POST") {
    const body = await readBodyOr400<{ token?: string; password?: string }>(request, response);
    if (!body) return true;
    if (!body.token || !body.password) {
      badRequest(response, "token and password are required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.password_reset_confirm")) return true;
    const user = coreStore.confirmPasswordReset(body.token, body.password);
    if (!user) {
      sendJson(response, 400, {
        error: {
          code: "PASSWORD_RESET_INVALID",
          message: "Password reset token is invalid, expired or already used"
        }
      });
      return true;
    }
    sendJson(response, 200, { status: "ok", user });
    return true;
  }

  if (url.pathname === "/api/v1/me" && request.method === "GET") {
    const actor = requireActor(request, response);
    if (!actor) return true;
    sendJson(response, 200, {
      user: actor.user,
      organization: actor.organization,
      permissions: actor.permissions
    });
    return true;
  }

  if (url.pathname === "/api/v1/me/sessions" && request.method === "GET") {
    const actor = requireActor(request, response);
    if (!actor) return true;
    sendJson(response, 200, {
      data: coreStore.listSessions(actor).map((session) => ({
        ...session,
        isCurrent: session.id === actor.session.id
      }))
    });
    return true;
  }

  const selfSessionRevokeMatch = url.pathname.match(/^\/api\/v1\/me\/sessions\/([^/]+)\/revoke$/);
  if (selfSessionRevokeMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response);
    if (!actor) return true;
    const session = coreStore.revokeSession(actor, decodeURIComponent(selfSessionRevokeMatch[1]));
    if (!session) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, session);
    return true;
  }

  if (url.pathname === "/api/v1/me/devices/logout") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response);
    if (!actor) return true;
    const body = await readBodyOr400<{ clientType?: string; clientFamily?: string; deviceId?: string }>(request, response);
    if (!body) return true;
    const filter = resolveDeviceLogoutFilter(response, body);
    if (!filter) return true;
    const sessions = coreStore.logoutDeviceSessions(actor, filter);
    if (!sessions) {
      sendJson(response, 403, {
        error: {
          code: "FORBIDDEN",
          message: "Missing permission to logout sessions for this device"
        }
      });
      return true;
    }
    sendJson(response, 200, { status: "ok", data: sessions });
    return true;
  }

  if (url.pathname === "/api/v1/organizations/current") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "organizations.read");
      if (!actor) return true;
      sendJson(response, 200, actor.organization);
      return true;
    }
    if (request.method === "PATCH") {
      const actor = requireActor(request, response, "organizations.update");
      if (!actor) return true;
      const body = await readBodyOr400<{ name?: string; timezone?: string }>(request, response);
      if (!body) return true;
      sendJson(response, 200, coreStore.updateOrganization(actor, body));
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/users") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "users.read");
      if (!actor) return true;
      sendJson(response, 200, { data: coreStore.listUsers(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "users.create");
      if (!actor) return true;
      const body = await readBodyOr400<CreateUserInput>(request, response);
      if (!body) return true;
      if (!body.email || !body.fullName || !body.password || !Array.isArray(body.roleCodes)) {
        badRequest(response, "email, fullName, password and roleCodes are required");
        return true;
      }
      try {
        coreStore.assertRoleCodes(body.roleCodes, actor.organization.id);
        if (!ensureAssignableRoleCodes(response, actor, body.roleCodes)) return true;
        const user = coreStore.createUser(actor, body);
        const result: CreateUserResult = {
          user,
          issuedCredentials: {
            email: user.email,
            password: body.password
          }
        };
        sendJson(response, 201, result);
      } catch (error) {
        badRequest(response, error instanceof Error ? error.message : String(error));
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/sessions" && request.method === "GET") {
    const actor = requireActor(request, response);
    if (!actor) return true;
    const userId = url.searchParams.get("userId") ?? actor.user.id;
    const canInspect = userId === actor.user.id || hasPermission(actor.permissions, "users.read") || hasPermission(actor.permissions, "support.read");
    if (!canInspect) {
      sendJson(response, 403, {
        error: {
          code: "FORBIDDEN",
          message: "Missing permission to inspect other user sessions"
        }
      });
      return true;
    }
    sendJson(response, 200, {
      data: coreStore.listSessions(actor, userId)
    });
    return true;
  }

  const sessionRevokeMatch = url.pathname.match(/^\/api\/v1\/sessions\/([^/]+)\/revoke$/);
  if (sessionRevokeMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response);
    if (!actor) return true;
    const session = coreStore.revokeSession(actor, decodeURIComponent(sessionRevokeMatch[1]));
    if (!session) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, session);
    return true;
  }

  const userPatchMatch = url.pathname.match(/^\/api\/v1\/users\/([^/]+)$/);
  if (userPatchMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "users.update");
    if (!actor) return true;
    const body = await readBodyOr400<{ fullName?: string; phone?: string; roleCodes?: RoleCode[] }>(request, response);
    if (!body) return true;
    if (body.roleCodes !== undefined) {
      if (!Array.isArray(body.roleCodes)) {
        badRequest(response, "roleCodes must be an array");
        return true;
      }
      try {
        coreStore.assertRoleCodes(body.roleCodes, actor.organization.id);
        if (!ensureAssignableRoleCodes(response, actor, body.roleCodes)) return true;
      } catch (error) {
        badRequest(response, error instanceof Error ? error.message : String(error));
        return true;
      }
    }
    const user = coreStore.updateUser(actor, userPatchMatch[1], body);
    if (!user) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, user);
    return true;
  }

  const userDisableMatch = url.pathname.match(/^\/api\/v1\/users\/([^/]+)\/disable$/);
  if (userDisableMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "users.disable");
    if (!actor) return true;
    const user = coreStore.disableUser(actor, userDisableMatch[1]);
    if (!user) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, user);
    return true;
  }

  if (url.pathname === "/api/v1/roles") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "users.read");
      if (!actor) return true;
      sendJson(response, 200, { data: coreStore.listRoles(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "roles.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CreateRoleInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, { data: coreStore.createRole(actor, body) });
      } catch (error) {
        badRequest(response, error instanceof Error ? error.message : String(error));
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const rolePatchMatch = url.pathname.match(/^\/api\/v1\/roles\/([^/]+)$/);
  if (rolePatchMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "roles.manage");
    if (!actor) return true;
    const body = await readBodyOr400<UpdateRoleInput>(request, response);
    if (!body) return true;
    try {
      const role = coreStore.updateRole(actor, decodeURIComponent(rolePatchMatch[1]), body);
      if (!role) {
        notFound(request, response);
        return true;
      }
      sendJson(response, 200, { data: role });
    } catch (error) {
      badRequest(response, error instanceof Error ? error.message : String(error));
    }
    return true;
  }

  if (url.pathname === "/api/v1/permissions" && request.method === "GET") {
    const actor = requireActor(request, response, "users.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listPermissions(), blocks: coreStore.listPermissionBlocks() });
    return true;
  }

  if (url.pathname === "/api/v1/audit-logs" && request.method === "GET") {
    const actor = requireActor(request, response, "audit.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listAuditLogs(actor) });
    return true;
  }

  if (url.pathname === "/api/v1/invitations") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "users.read");
      if (!actor) return true;
      sendJson(response, 200, { data: coreStore.listInvitations(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "users.create");
      if (!actor) return true;
      const body = await readBodyOr400<{ email?: string; roleCodes?: RoleCode[] }>(request, response);
      if (!body) return true;
      if (!body.email || !Array.isArray(body.roleCodes)) {
        badRequest(response, "email and roleCodes are required");
        return true;
      }
      try {
        coreStore.assertRoleCodes(body.roleCodes, actor.organization.id);
        if (!ensureAssignableRoleCodes(response, actor, body.roleCodes)) return true;
        sendJson(response, 201, coreStore.createInvitation(actor, body.email, body.roleCodes));
      } catch (error) {
        badRequest(response, error instanceof Error ? error.message : String(error));
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/invitations/accept" && request.method === "POST") {
    const body = await readBodyOr400<{ token?: string; fullName?: string; password?: string }>(request, response);
    if (!body) return true;
    if (!body.token || !body.fullName || !body.password) {
      badRequest(response, "token, fullName and password are required");
      return true;
    }
    const result = coreStore.acceptInvitation(body.token, body.fullName, body.password);
    if (!result) {
      sendJson(response, 400, {
        error: {
          code: "INVITATION_INVALID",
          message: "Invitation is invalid, expired or already used"
        }
      });
      return true;
    }
    sendJson(response, 200, result);
    return true;
  }

  const invitationRevokeMatch = url.pathname.match(/^\/api\/v1\/invitations\/([^/]+)\/revoke$/);
  if (invitationRevokeMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "users.create");
    if (!actor) return true;
    const invitation = coreStore.revokeInvitation(actor, invitationRevokeMatch[1]);
    if (!invitation) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, invitation);
    return true;
  }

  if (url.pathname === "/api/v1/files") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "files.read");
      if (!actor) return true;
      sendJson(response, 200, { data: coreStore.listFiles(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "files.upload");
      if (!actor) return true;
      const body = await readBodyOr400<{ filename?: string; contentType?: string; byteSize?: number; entityType?: string; entityId?: string; base64?: string }>(request, response);
      if (!body) return true;
      if (!body.filename || !body.contentType || (typeof body.byteSize !== "number" && typeof body.base64 !== "string")) {
        badRequest(response, "filename, contentType and byteSize or base64 are required");
        return true;
      }
      if (isDocumentManagedFileEntity(body.entityType)) {
        badRequest(response, "Document files must be attached through the documents API");
        return true;
      }
      sendJson(response, 201, coreStore.createFile(actor, {
        filename: body.filename,
        contentType: body.contentType,
        byteSize: body.byteSize ?? 0,
        entityType: body.entityType,
        entityId: body.entityId,
        base64: body.base64
      }));
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const fileContentMatch = url.pathname.match(/^\/api\/v1\/files\/([^/]+)\/content$/);
  if (fileContentMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "files.read");
    if (!actor) return true;
    const content = coreStore.readFileContent(actor, fileContentMatch[1]);
    if (!content) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, {
      file: content.file,
      encoding: content.object.encoding,
      base64: content.object.base64
    });
    return true;
  }

  if (url.pathname === "/api/v1/notifications" && request.method === "GET") {
    const actor = requireActor(request, response, "notifications.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listNotifications(actor) });
    return true;
  }

  const notificationReadMatch = url.pathname.match(/^\/api\/v1\/notifications\/([^/]+)\/read$/);
  if (notificationReadMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "notifications.read");
    if (!actor) return true;
    const notification = coreStore.markNotificationRead(actor, notificationReadMatch[1]);
    if (!notification) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, notification);
    return true;
  }

  if (url.pathname === "/api/v1/feature-flags" && request.method === "GET") {
    const actor = requireActor(request, response, "feature_flags.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listFeatureFlags(actor) });
    return true;
  }

  const featureFlagMatch = url.pathname.match(/^\/api\/v1\/feature-flags\/([^/]+)$/);
  if (featureFlagMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "feature_flags.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ enabled?: boolean }>(request, response);
    if (!body) return true;
    if (typeof body.enabled !== "boolean") {
      badRequest(response, "enabled boolean is required");
      return true;
    }
    const flag = coreStore.updateFeatureFlag(actor, decodeURIComponent(featureFlagMatch[1]), body.enabled);
    if (!flag) {
      notFound(request, response);
      return true;
    }
    sendJson(response, 200, flag);
    return true;
  }

  return false;
}

function resolveBrowserClientType(value?: string): "web" | "desktop" | null {
  if (!value || value === "web") return "web";
  if (value === "desktop") return "desktop";
  return null;
}

type OrganizationRequisitesKind = "legal" | "individual";

const LEGAL_INN_CHECKSUM_COEFFICIENTS = [2, 4, 10, 3, 5, 9, 4, 6, 8];
const INDIVIDUAL_INN_CHECKSUM_11_COEFFICIENTS = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
const INDIVIDUAL_INN_CHECKSUM_12_COEFFICIENTS = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];

function normalizeCreateOrganizationInput(input: CreateOrganizationInput): CreateOrganizationInput {
  return {
    ...input,
    organizationName: normalizeString(input.organizationName) ?? "",
    legalName: normalizeString(input.legalName),
    inn: digitsOnly(input.inn),
    kpp: digitsOnly(input.kpp),
    ogrn: digitsOnly(input.ogrn),
    legalAddress: normalizeString(input.legalAddress),
    ownerPosition: normalizeString(input.ownerPosition),
    adminEmail: normalizeString(input.adminEmail) ?? "",
    adminFullName: normalizeString(input.adminFullName) ?? "",
    adminPassword: typeof input.adminPassword === "string" ? input.adminPassword : "",
    timezone: normalizeString(input.timezone)
  };
}

function validateCreateOrganizationInput(input: CreateOrganizationInput) {
  if (
    !input.organizationName
    || !input.legalName
    || !input.inn
    || !input.ogrn
    || !input.legalAddress
    || !input.adminEmail
    || !input.adminFullName
    || !input.adminPassword?.trim()
  ) {
    return "Заполните название компании, ИНН, ОГРН, юридический адрес, почту, ФИО и пароль руководителя.";
  }

  const innKind = resolveInnKind(input.inn);
  if (!innKind) {
    return "ИНН должен быть корректным: 10 цифр для юрлица или 12 цифр для ИП.";
  }

  const ogrnKind = resolveOgrnKind(input.ogrn);
  if (!ogrnKind) {
    return "ОГРН должен быть корректным: 13 цифр для юрлица или 15 цифр для ИП.";
  }

  if (innKind !== ogrnKind) {
    return "ИНН и ОГРН должны относиться к одному типу компании: юрлицо или ИП.";
  }

  const kpp = input.kpp ?? "";
  if (innKind === "legal") {
    if (!isValidLegalEntityKpp(kpp)) {
      return "КПП юрлица должен содержать 9 цифр и быть похожим на реальный КПП.";
    }
  } else if (kpp) {
    return "Для ИП поле КПП должно быть пустым.";
  }

  return null;
}

function normalizeString(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized || undefined;
}

function digitsOnly(value: unknown) {
  return typeof value === "string" ? value.replaceAll(/\D/g, "") : "";
}

function resolveInnKind(value: string): OrganizationRequisitesKind | null {
  if (isValidLegalInn(value)) return "legal";
  if (isValidIndividualInn(value)) return "individual";
  return null;
}

function resolveOgrnKind(value: string): OrganizationRequisitesKind | null {
  if (isValidLegalOgrn(value)) return "legal";
  if (isValidOgrnip(value)) return "individual";
  return null;
}

function isValidLegalInn(value: string) {
  return /^\d{10}$/.test(value)
    && calculateChecksumDigit(value.slice(0, 9), LEGAL_INN_CHECKSUM_COEFFICIENTS) === Number(value[9]);
}

function isValidIndividualInn(value: string) {
  if (!/^\d{12}$/.test(value)) return false;
  const firstChecksum = calculateChecksumDigit(value.slice(0, 10), INDIVIDUAL_INN_CHECKSUM_11_COEFFICIENTS);
  const secondChecksum = calculateChecksumDigit(value.slice(0, 11), INDIVIDUAL_INN_CHECKSUM_12_COEFFICIENTS);
  return firstChecksum === Number(value[10]) && secondChecksum === Number(value[11]);
}

function calculateChecksumDigit(value: string, coefficients: number[]) {
  const sum = value
    .split("")
    .reduce((total, digit, index) => total + Number(digit) * coefficients[index], 0);
  return (sum % 11) % 10;
}

function isValidLegalOgrn(value: string) {
  return /^\d{13}$/.test(value)
    && Number((BigInt(value.slice(0, 12)) % 11n) % 10n) === Number(value[12]);
}

function isValidOgrnip(value: string) {
  return /^\d{15}$/.test(value)
    && Number((BigInt(value.slice(0, 14)) % 13n) % 10n) === Number(value[14]);
}

function isValidLegalEntityKpp(value: string) {
  return /^\d{9}$/.test(value)
    && value.slice(0, 4) !== "0000"
    && value.slice(6, 9) !== "000";
}

function ensureAssignableRoleCodes(response: ServerResponse, actor: Actor, roleCodes: RoleCode[]) {
  if (canAssignRoleCodes(actor.user.roleCodes, roleCodes, coreStore.listRoles(actor))) return true;
  sendJson(response, 403, {
    error: {
      code: "FORBIDDEN",
      message: `Cannot assign requested roles: ${roleCodes.join(", ")}`
    }
  });
  return false;
}

function resolveDeviceLogoutFilter(
  response: ServerResponse,
  body: { clientType?: string; clientFamily?: string; deviceId?: string }
): { clientType?: SessionClientType; clientFamily?: SessionClientFamily; deviceId: string } | null {
  const deviceId = body.deviceId?.trim();
  if (!deviceId) {
    badRequest(response, "deviceId is required");
    return null;
  }

  const clientType = resolveSessionClientType(body.clientType);
  if (body.clientType && !clientType) {
    badRequest(response, "clientType must be web, desktop, mobile_driver, mobile_logist or mobile_manager");
    return null;
  }

  const clientFamily = resolveSessionClientFamily(body.clientFamily);
  if (body.clientFamily && !clientFamily) {
    badRequest(response, "clientFamily must be web, desktop or mobile");
    return null;
  }

  if (!clientType && !clientFamily) {
    badRequest(response, "clientType or clientFamily is required");
    return null;
  }

  if (clientType && clientFamily && clientFamilyForSessionClient(clientType) !== clientFamily) {
    badRequest(response, "clientType and clientFamily do not match");
    return null;
  }

  return { clientType: clientType ?? undefined, clientFamily: clientFamily ?? undefined, deviceId };
}

function resolveSessionClientType(value?: string): SessionClientType | null {
  if (!value) return null;
  if (value === "web" || value === "desktop" || isMobileClientKind(value)) return value;
  return null;
}

function resolveSessionClientFamily(value?: string): SessionClientFamily | null {
  if (!value) return null;
  if (value === "web" || value === "desktop" || value === "mobile") return value;
  return null;
}

function shouldExposePasswordResetDebug() {
  return process.env.CARGORUN_ENV !== "prod" && process.env.CARGORUN_EXPOSE_DEBUG_RESET_TOKEN === "true";
}
