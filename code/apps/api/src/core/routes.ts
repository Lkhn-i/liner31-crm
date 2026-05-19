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
import { listCompanySuggestions } from "./company-suggestions.ts";
import { canAssignRoleCodes, hasPermission } from "./policy.ts";
import { enforceRateLimit } from "./rate-limit.ts";
import { coreStore, isDocumentManagedFileEntity } from "./store.ts";
import type { Actor, CreateOrganizationInput, CreateUserInput, CreateUserResult } from "./types.ts";

export async function routeCore(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/company-suggestions" && request.method === "GET") {
    const query = url.searchParams.get("query") ?? url.searchParams.get("q") ?? "";
    sendJson(response, 200, { data: listCompanySuggestions(query) });
    return true;
  }

  if (url.pathname === "/api/v1/organizations" && request.method === "POST") {
    const body = await readBodyOr400<CreateOrganizationInput>(request, response);
    if (!body) return true;
    if (!body.organizationName?.trim() || !body.adminEmail?.trim() || !body.adminFullName?.trim() || !body.adminPassword?.trim()) {
      badRequest(response, "organizationName, adminEmail, adminFullName and adminPassword are required");
      return true;
    }
    sendJson(response, 201, coreStore.createOrganization(body));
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
      badRequest(response, "email and password are required");
      return true;
    }
    const clientType = resolveBrowserClientType(body.clientType);
    if (!clientType) {
      badRequest(response, "clientType must be web or desktop; mobile clients must use mobile auth endpoints");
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
          message: "Invalid credentials"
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
      badRequest(response, "refreshToken is required");
      return true;
    }
    if (!enforceRateLimit(request, response, "auth.refresh")) return true;
    const result = coreStore.refresh(body.refreshToken);
    if (!result) {
      sendJson(response, 401, {
        error: {
          code: "REFRESH_FAILED",
          message: "Refresh token is invalid, expired or revoked"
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
        coreStore.assertRoleCodes(body.roleCodes);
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

  if (url.pathname === "/api/v1/roles" && request.method === "GET") {
    const actor = requireActor(request, response, "users.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listRoles(actor) });
    return true;
  }

  if (url.pathname === "/api/v1/permissions" && request.method === "GET") {
    const actor = requireActor(request, response, "users.read");
    if (!actor) return true;
    sendJson(response, 200, { data: coreStore.listPermissions() });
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
        coreStore.assertRoleCodes(body.roleCodes);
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

function ensureAssignableRoleCodes(response: ServerResponse, actor: Actor, roleCodes: RoleCode[]) {
  if (canAssignRoleCodes(actor.user.roleCodes, roleCodes)) return true;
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
