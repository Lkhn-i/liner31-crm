import type { IncomingMessage, ServerResponse } from "node:http";
import type { CorePermission } from "../../../../packages/shared/src/contracts.ts";
import { sendJson } from "../http.ts";
import { attachActorContext } from "../telemetry.ts";
import type { MobileClientKind } from "./mobile-access.ts";
import { hasPermission } from "./policy.ts";
import { coreStore } from "./store.ts";
import type { Actor } from "./types.ts";

type PermissionGuardResult = {
  ok: boolean;
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
  statusCode?: number;
};

type PermissionGuard = (actor: Actor, permission: CorePermission) => PermissionGuardResult;

let permissionGuard: PermissionGuard | null = null;

export function getBearerToken(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

export function requireActor(request: IncomingMessage, response: ServerResponse, permission?: CorePermission): Actor | null {
  const token = getBearerToken(request);
  if (!token) {
    sendJson(response, 401, {
      error: {
        code: "AUTH_REQUIRED",
        message: "Bearer token is required"
      }
    });
    return null;
  }

  const actor = coreStore.getActor(token);
  if (!actor) {
    sendJson(response, 401, {
      error: {
        code: "AUTH_INVALID",
        message: "Session is invalid, expired or revoked"
      }
    });
    return null;
  }

  attachActorContext(request, actor);

  if (permission && !hasPermission(actor.permissions, permission)) {
    sendJson(response, 403, {
      error: {
        code: "FORBIDDEN",
        message: `Missing permission: ${permission}`
      }
    });
    return null;
  }

  if (permission && permissionGuard) {
    const result = permissionGuard(actor, permission);
    if (!result.ok) {
      sendJson(response, result.statusCode ?? 403, {
        error: {
          code: result.code ?? "FORBIDDEN",
          message: result.message ?? `Permission is blocked: ${permission}`,
          details: result.details ?? {}
        }
      });
      return null;
    }
  }

  return actor;
}

export function requireMobileActor(
  request: IncomingMessage,
  response: ServerResponse,
  clientType: MobileClientKind,
  permission?: CorePermission
): Actor | null {
  const actor = requireActor(request, response, permission);
  if (!actor) return null;
  if (actor.session.clientType !== clientType) {
    sendJson(response, 403, {
      error: {
        code: "MOBILE_SESSION_SCOPE_INVALID",
        message: `Session is not bound to ${clientType}`
      }
    });
    return null;
  }
  return actor;
}

export function bindPermissionGuard(guard: PermissionGuard | null) {
  permissionGuard = guard;
}
