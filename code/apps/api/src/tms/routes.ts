import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, notFound, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { coreStore } from "../core/store.ts";
import { tmsStore, TmsError } from "./store.ts";
import type { CreateAssignmentInput, CreateOrderInput, OrderPoint } from "./types.ts";
import type { OrderStatus } from "../../../../packages/shared/src/contracts.ts";

export async function routeTms(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/orders") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "orders.read");
      if (!actor) return true;
      sendJson(response, 200, { data: tmsStore.listOrders(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "orders.create");
      if (!actor) return true;
      const body = await readBodyOr400<CreateOrderInput>(request, response);
      if (!body) return true;
      try {
        const created = tmsStore.createOrder(actor, body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.created", "order", created.order.id, { number: created.order.number });
        sendJson(response, 201, created);
      } catch (error) {
        sendTmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const orderActionMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/(copy|ready|start|cancel|complete|return-to-draft)$/);
  if (orderActionMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const action = orderActionMatch[2];
    const permission = action === "copy" ? "orders.create" : "orders.change_status";
    const actor = requireActor(request, response, permission);
    if (!actor) return true;
    const body = await readBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      const result = runAction(actor, orderActionMatch[1], action, body.reason);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, `order.${action}`, "order", result.order.id, {});
      sendJson(response, action === "copy" ? 201 : 200, result);
    } catch (error) {
      sendTmsError(response, error);
    }
    return true;
  }

  const orderStatusMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/status$/);
  if (orderStatusMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "orders.change_status");
    if (!actor) return true;
    const body = await readBodyOr400<{ status?: OrderStatus }>(request, response);
    if (!body) return true;
    if (!body.status) {
      badRequest(response, "status is required");
      return true;
    }
    try {
      const result = tmsStore.changeStatus(actor, orderStatusMatch[1], body.status);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.status_changed", "order", result.order.id, { status: body.status });
      sendJson(response, 200, result);
    } catch (error) {
      sendTmsError(response, error);
    }
    return true;
  }

  const pointsMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/points$/);
  if (pointsMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "orders.read");
      if (!actor) return true;
      sendJson(response, 200, { data: tmsStore.listPoints(actor, pointsMatch[1]) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "orders.update");
      if (!actor) return true;
      const body = await readBodyOr400<Partial<OrderPoint> & { type: OrderPoint["type"]; addressText: string }>(request, response);
      if (!body) return true;
      try {
        const point = tmsStore.createPoint(actor, pointsMatch[1], body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.point_created", "order_point", point.id, { orderId: pointsMatch[1] });
        sendJson(response, 201, point);
      } catch (error) {
        sendTmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const pointPatchMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/points\/([^/]+)$/);
  if (pointPatchMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "orders.update");
    if (!actor) return true;
    const body = await readBodyOr400<Partial<OrderPoint>>(request, response);
    if (!body) return true;
    try {
      const point = tmsStore.updatePoint(actor, pointPatchMatch[1], pointPatchMatch[2], body);
      if (!point) {
        notFound(request, response);
        return true;
      }
      sendJson(response, 200, point);
    } catch (error) {
      sendTmsError(response, error);
    }
    return true;
  }

  const pointReorderMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/points\/reorder$/);
  if (pointReorderMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "orders.update");
    if (!actor) return true;
    const body = await readBodyOr400<{ pointIds?: string[] }>(request, response);
    if (!body) return true;
    if (!Array.isArray(body.pointIds)) {
      badRequest(response, "pointIds array is required");
      return true;
    }
    try {
      sendJson(response, 200, { data: tmsStore.reorderPoints(actor, pointReorderMatch[1], body.pointIds) });
    } catch (error) {
      sendTmsError(response, error);
    }
    return true;
  }

  const assignmentsMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/assignments$/);
  if (assignmentsMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "orders.read");
      if (!actor) return true;
      sendJson(response, 200, { data: tmsStore.listAssignments(actor, assignmentsMatch[1]) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "orders.assign");
      if (!actor) return true;
      const body = await readBodyOr400<CreateAssignmentInput>(request, response);
      if (!body) return true;
      try {
        const assignment = tmsStore.createAssignment(actor, assignmentsMatch[1], body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.assignment_created", "order_assignment", assignment.id, { orderId: assignmentsMatch[1] });
        sendJson(response, 201, assignment);
      } catch (error) {
        sendTmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const commentsMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/comments$/);
  if (commentsMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "orders.read");
      if (!actor) return true;
      sendJson(response, 200, { data: tmsStore.listComments(actor, commentsMatch[1]) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "orders.update");
      if (!actor) return true;
      const body = await readBodyOr400<{ body?: string }>(request, response);
      if (!body) return true;
      try {
        const comment = tmsStore.addComment(actor, commentsMatch[1], body.body ?? "");
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.comment_created", "order_comment", comment.id, { orderId: commentsMatch[1] });
        sendJson(response, 201, comment);
      } catch (error) {
        sendTmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const historyMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/history$/);
  if (historyMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "orders.read");
    if (!actor) return true;
    sendJson(response, 200, { data: tmsStore.listHistory(actor, historyMatch[1]) });
    return true;
  }

  const orderMatch = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)$/);
  if (orderMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "orders.read");
      if (!actor) return true;
      const order = tmsStore.getOrder(actor, orderMatch[1]);
      if (!order) {
        notFound(request, response);
        return true;
      }
      sendJson(response, 200, order);
      return true;
    }
    if (request.method === "PATCH") {
      const actor = requireActor(request, response, "orders.update");
      if (!actor) return true;
      const body = await readBodyOr400<Partial<CreateOrderInput>>(request, response);
      if (!body) return true;
      try {
        const order = tmsStore.updateOrder(actor, orderMatch[1], body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "order.updated", "order", order.order.id, {});
        sendJson(response, 200, order);
      } catch (error) {
        sendTmsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  return false;
}

function runAction(actor: any, orderId: string, action: string, reason?: string) {
  if (action === "copy") return tmsStore.copyOrder(actor, orderId);
  if (action === "ready") return tmsStore.markReady(actor, orderId);
  if (action === "start") return tmsStore.start(actor, orderId);
  if (action === "cancel") return tmsStore.cancel(actor, orderId, reason);
  if (action === "complete") return tmsStore.complete(actor, orderId);
  if (action === "return-to-draft") return tmsStore.returnToDraft(actor, orderId);
  throw new TmsError("ORDER_ACTION_UNKNOWN", `Unknown order action: ${action}`);
}

function sendTmsError(response: ServerResponse, error: unknown) {
  if (error instanceof TmsError) {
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

