import { canTransitionOrder, terminalOrderStatuses, type OrderStatus } from "../../../../packages/shared/src/contracts.ts";
import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { MasterDataStore, masterDataStore } from "../master-data/store.ts";
import {
  createDefaultTmsStorePersistence,
  type TmsStorePersistence,
  type TmsStoreSnapshot
} from "./persistence.ts";
import type { CreateAssignmentInput, CreateOrderInput, Order, OrderAssignment, OrderCargo, OrderComment, OrderDetails, OrderHistoryEvent, OrderPoint, UpdateOrderPriceInput } from "./types.ts";

export class TmsError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

type TmsStoreOptions = {
  masterData?: MasterDataStore;
  persistence?: TmsStorePersistence;
};

export type TmsFormPolicy = {
  assertOrder(actor: Actor, input: Partial<CreateOrderInput> & { cargo?: Partial<OrderCargo> }, context: { mode: "create" | "update"; orderId?: string }): void;
  assertPoint(actor: Actor, input: Partial<OrderPoint>, context: { mode: "create" | "update"; orderId: string; pointId?: string }): void;
};

export type TmsAssignmentPolicy = {
  assertAssignment(actor: Actor, context: { order: Order; input: CreateAssignmentInput }): void;
};

export class TmsStore {
  orders = new Map<string, Order>();
  points = new Map<string, OrderPoint>();
  assignments = new Map<string, OrderAssignment>();
  comments = new Map<string, OrderComment>();
  history = new Map<string, OrderHistoryEvent>();
  private orderSequence = 1;
  private masterData: MasterDataStore;
  private persistence: TmsStorePersistence;
  private formPolicy?: TmsFormPolicy;
  private assignmentPolicy?: TmsAssignmentPolicy;

  constructor(masterDataOrOptions: MasterDataStore | TmsStoreOptions = masterDataStore) {
    if (masterDataOrOptions instanceof MasterDataStore) {
      this.masterData = masterDataOrOptions;
      this.persistence = createDefaultTmsStorePersistence();
    } else {
      this.masterData = masterDataOrOptions.masterData ?? masterDataStore;
      this.persistence = masterDataOrOptions.persistence ?? createDefaultTmsStorePersistence();
    }

    const snapshot = this.persistence.load();
    if (snapshot) {
      this.loadSnapshot(snapshot);
    }
  }

  listOrders(actor: Actor) {
    return [...this.orders.values()]
      .filter((order) => order.organizationId === actor.organization.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listOrdersByCarrier(actor: Actor, carrierCounterpartyId: string) {
    return this.listOrders(actor)
      .filter((order) => order.carrierCounterpartyId === carrierCounterpartyId)
      .map(clone);
  }

  getOrder(actor: Actor, orderId: string): OrderDetails | null {
    const order = this.orders.get(orderId);
    if (!order || order.organizationId !== actor.organization.id) return null;
    return this.details(order);
  }

  createOrder(actor: Actor, input: CreateOrderInput) {
    this.formPolicy?.assertOrder(actor, input, { mode: "create" });
    if (input.carrierCounterpartyId) this.assertCarrierCounterparty(actor, input.carrierCounterpartyId);
    const at = nowIso();
    const order: Order = {
      id: createId("ord"),
      organizationId: actor.organization.id,
      number: input.number ?? this.nextNumber(),
      source: input.source ?? "manual",
      status: "draft",
      customerId: input.customerId,
      carrierCounterpartyId: input.carrierCounterpartyId,
      responsibleUserId: input.responsibleUserId ?? actor.user.id,
      plannedStartAt: input.plannedStartAt,
      plannedEndAt: input.plannedEndAt,
      priceAmount: input.priceAmount,
      priceCurrency: input.priceCurrency ?? "RUB",
      cargo: input.cargo,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };

    this.assertUniqueNumber(actor, order.number);
    this.orders.set(order.id, order);
    this.addHistory(actor, order, "created", { number: order.number });

    for (const pointInput of input.points ?? []) {
      this.createPoint(actor, order.id, pointInput);
    }

    const created = this.details(order);
    this.persist();
    return created;
  }

  updateOrder(actor: Actor, orderId: string, patch: Partial<CreateOrderInput>) {
    const order = this.requireOrder(actor, orderId);
    this.assertEditable(order);
    const nextOrderInput: Partial<CreateOrderInput> & { cargo?: Partial<OrderCargo> } = {
      number: patch.number ?? order.number,
      customerId: patch.customerId ?? order.customerId,
      carrierCounterpartyId: patch.carrierCounterpartyId ?? order.carrierCounterpartyId,
      responsibleUserId: patch.responsibleUserId ?? order.responsibleUserId,
      plannedStartAt: patch.plannedStartAt ?? order.plannedStartAt,
      plannedEndAt: patch.plannedEndAt ?? order.plannedEndAt,
      priceAmount: patch.priceAmount ?? order.priceAmount,
      priceCurrency: patch.priceCurrency ?? order.priceCurrency,
      cargo: patch.cargo ?? order.cargo
    };
    this.formPolicy?.assertOrder(actor, nextOrderInput, { mode: "update", orderId });
    if (patch.number && patch.number !== order.number) {
      this.assertUniqueNumber(actor, patch.number);
      order.number = patch.number;
    }
    if (patch.customerId !== undefined) order.customerId = patch.customerId;
    if (patch.carrierCounterpartyId !== undefined) {
      if (patch.carrierCounterpartyId) this.assertCarrierCounterparty(actor, patch.carrierCounterpartyId);
      order.carrierCounterpartyId = patch.carrierCounterpartyId;
    }
    if (patch.responsibleUserId !== undefined) order.responsibleUserId = patch.responsibleUserId;
    if (patch.plannedStartAt !== undefined) order.plannedStartAt = patch.plannedStartAt;
    if (patch.plannedEndAt !== undefined) order.plannedEndAt = patch.plannedEndAt;
    if (patch.priceAmount !== undefined) order.priceAmount = patch.priceAmount;
    if (patch.priceCurrency !== undefined) order.priceCurrency = patch.priceCurrency;
    if (patch.cargo !== undefined) order.cargo = patch.cargo;
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "updated", patch as Record<string, unknown>);
    const updated = this.details(order);
    this.persist();
    return updated;
  }

  updateOrderPrice(actor: Actor, orderId: string, input: UpdateOrderPriceInput) {
    const order = this.requireOrder(actor, orderId);
    if (!Number.isFinite(input.priceAmount) || input.priceAmount < 0) {
      throw new TmsError("ORDER_PRICE_INVALID", "priceAmount must be a non-negative number");
    }
    const fromAmount = order.priceAmount;
    const fromCurrency = order.priceCurrency;
    order.priceAmount = roundMoney(input.priceAmount);
    order.priceCurrency = normalizeCurrency(input.priceCurrency ?? order.priceCurrency);
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "updated", {
      source: "finance",
      reason: input.reason,
      fromAmount,
      fromCurrency,
      toAmount: order.priceAmount,
      toCurrency: order.priceCurrency
    });
    const updated = this.details(order);
    this.persist();
    return updated;
  }

  copyOrder(actor: Actor, orderId: string) {
    const source = this.requireOrder(actor, orderId);
    const copied = this.createOrder(actor, {
      source: source.source,
      customerId: source.customerId,
      carrierCounterpartyId: source.carrierCounterpartyId,
      responsibleUserId: actor.user.id,
      plannedStartAt: source.plannedStartAt,
      plannedEndAt: source.plannedEndAt,
      priceAmount: source.priceAmount,
      priceCurrency: source.priceCurrency,
      cargo: source.cargo,
      points: this.listPoints(actor, source.id).map((point) => ({
        type: point.type,
        addressText: point.addressText,
        addressId: point.addressId,
        lat: point.lat,
        lon: point.lon,
        geocodeConfidence: point.geocodeConfidence,
        requiresGeocodeConfirmation: point.requiresGeocodeConfirmation,
        plannedArrivalFrom: point.plannedArrivalFrom,
        plannedArrivalTo: point.plannedArrivalTo,
        contactName: point.contactName,
        contactPhone: point.contactPhone
      }))
    });
    this.addHistory(actor, copied.order, "copied", { sourceOrderId: source.id });
    this.persist();
    return copied;
  }

  createPoint(actor: Actor, orderId: string, input: Partial<OrderPoint> & { type: OrderPoint["type"]; addressText: string }) {
    const order = this.requireOrder(actor, orderId);
    this.assertEditable(order);
    this.formPolicy?.assertPoint(actor, input, { mode: "create", orderId });
    if (!input.type) throw new TmsError("POINT_TYPE_REQUIRED", "Point type is required");
    if (!input.addressText) throw new TmsError("POINT_ADDRESS_REQUIRED", "Point addressText is required");
    const at = nowIso();
    const point: OrderPoint = {
      id: createId("opt"),
      organizationId: actor.organization.id,
      orderId,
      type: input.type,
      sequence: input.sequence ?? this.nextPointSequence(orderId),
      addressText: input.addressText,
      addressId: input.addressId,
      lat: input.lat,
      lon: input.lon,
      geocodeConfidence: input.geocodeConfidence,
      requiresGeocodeConfirmation: input.requiresGeocodeConfirmation,
      plannedArrivalFrom: input.plannedArrivalFrom,
      plannedArrivalTo: input.plannedArrivalTo,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      status: input.status ?? "planned",
      createdAt: at,
      updatedAt: at
    };
    this.points.set(point.id, point);
    order.updatedAt = at;
    this.addHistory(actor, order, "point_created", { pointId: point.id, type: point.type });
    this.persist();
    return point;
  }

  updatePoint(actor: Actor, orderId: string, pointId: string, patch: Partial<OrderPoint>) {
    const order = this.requireOrder(actor, orderId);
    this.assertEditable(order);
    const point = this.points.get(pointId);
    if (!point || point.organizationId !== actor.organization.id || point.orderId !== orderId) return null;
    this.formPolicy?.assertPoint(actor, { ...point, ...patch }, { mode: "update", orderId, pointId });
    Object.assign(point, patch, {
      id: point.id,
      organizationId: point.organizationId,
      orderId: point.orderId,
      updatedAt: nowIso()
    });
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "point_updated", { pointId, patch });
    this.persist();
    return point;
  }

  reorderPoints(actor: Actor, orderId: string, pointIds: string[]) {
    const order = this.requireOrder(actor, orderId);
    this.assertEditable(order);
    const existing = this.listPoints(actor, orderId);
    if (existing.length !== pointIds.length || !existing.every((point) => pointIds.includes(point.id))) {
      throw new TmsError("POINT_REORDER_INVALID", "pointIds must contain every point exactly once");
    }
    pointIds.forEach((id, index) => {
      const point = this.points.get(id);
      if (point) {
        point.sequence = index + 1;
        point.updatedAt = nowIso();
      }
    });
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "point_updated", { action: "reorder", pointIds });
    const points = this.listPoints(actor, orderId);
    this.persist();
    return points;
  }

  listPoints(actor: Actor, orderId: string) {
    return [...this.points.values()]
      .filter((point) => point.organizationId === actor.organization.id && point.orderId === orderId)
      .sort((a, b) => a.sequence - b.sequence);
  }

  createAssignment(actor: Actor, orderId: string, input: CreateAssignmentInput) {
    const order = this.requireOrder(actor, orderId);
    this.assertEditable(order);
    if (!input.vehicleId && !input.trailerId && !input.driverId) {
      throw new TmsError("ASSIGNMENT_EMPTY", "At least one of vehicleId, trailerId or driverId is required");
    }
    if (input.vehicleId) this.assertAssignable(this.masterData.assertVehicleAssignable(actor, input.vehicleId));
    if (input.trailerId) this.assertAssignable(this.masterData.assertTrailerAssignable(actor, input.trailerId));
    if (input.driverId) this.assertAssignable(this.masterData.assertDriverAssignable(actor, input.driverId));
    if (input.vehicleId) {
      const conflict = this.findVehicleConflict(actor, order, input.vehicleId);
      if (conflict) {
        throw new TmsError("VEHICLE_ASSIGNMENT_CONFLICT", "Vehicle has overlapping order assignment", 409, {
          conflictingOrderId: conflict.orderId
        });
      }
    }
    this.assignmentPolicy?.assertAssignment(actor, { order, input });

    const at = nowIso();
    const assignment: OrderAssignment = {
      id: createId("asn"),
      organizationId: actor.organization.id,
      orderId,
      vehicleId: input.vehicleId,
      trailerId: input.trailerId,
      driverId: input.driverId,
      status: "planned",
      validFrom: input.validFrom ?? order.plannedStartAt,
      validTo: input.validTo ?? order.plannedEndAt,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.assignments.set(assignment.id, assignment);
    order.updatedAt = at;
    this.addHistory(actor, order, "assignment_created", {
      assignmentId: assignment.id,
      vehicleId: assignment.vehicleId,
      trailerId: assignment.trailerId,
      driverId: assignment.driverId
    });
    this.persist();
    return assignment;
  }

  listAssignments(actor: Actor, orderId: string) {
    return [...this.assignments.values()]
      .filter((assignment) => assignment.organizationId === actor.organization.id && assignment.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  markReady(actor: Actor, orderId: string) {
    const order = this.requireOrder(actor, orderId);
    this.assertReadyRequirements(actor, order);
    return this.transition(actor, order, "ready");
  }

  start(actor: Actor, orderId: string) {
    const order = this.requireOrder(actor, orderId);
    if (this.listAssignments(actor, orderId).length === 0) {
      throw new TmsError("ORDER_ASSIGNMENT_REQUIRED", "Order requires assignment before start");
    }
    return this.transition(actor, order, "in_work");
  }

  cancel(actor: Actor, orderId: string, reason?: string) {
    const order = this.requireOrder(actor, orderId);
    if (order.status === "completed") throw new TmsError("ORDER_ALREADY_COMPLETED", "Completed order cannot be cancelled");
    if (order.status === "cancelled") return this.details(order);
    const fromStatus = order.status;
    order.status = "cancelled";
    order.cancelledReason = reason;
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "status_changed", { reason }, fromStatus, "cancelled");
    const cancelled = this.details(order);
    this.persist();
    return cancelled;
  }

  complete(actor: Actor, orderId: string) {
    const order = this.requireOrder(actor, orderId);
    if (order.status === "draft" || order.status === "ready") {
      throw new TmsError("ORDER_NOT_IN_WORK", "Order cannot be completed before it was started");
    }
    if (order.status === "cancelled") throw new TmsError("ORDER_CANCELLED", "Cancelled order cannot be completed");
    if (order.status === "completed") return this.details(order);
    const fromStatus = order.status;
    order.status = "completed";
    order.completedAt = nowIso();
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "status_changed", {}, fromStatus, "completed");
    const completed = this.details(order);
    this.persist();
    return completed;
  }

  returnToDraft(actor: Actor, orderId: string) {
    const order = this.requireOrder(actor, orderId);
    return this.transition(actor, order, "draft");
  }

  changeStatus(actor: Actor, orderId: string, toStatus: OrderStatus) {
    return this.transition(actor, this.requireOrder(actor, orderId), toStatus);
  }

  addComment(actor: Actor, orderId: string, body: string) {
    const order = this.requireOrder(actor, orderId);
    if (!body.trim()) throw new TmsError("COMMENT_EMPTY", "Comment body is required");
    const comment: OrderComment = {
      id: createId("com"),
      organizationId: actor.organization.id,
      orderId,
      authorUserId: actor.user.id,
      body: body.trim(),
      createdAt: nowIso()
    };
    this.comments.set(comment.id, comment);
    this.addHistory(actor, order, "comment_created", { commentId: comment.id });
    this.persist();
    return comment;
  }

  listComments(actor: Actor, orderId: string) {
    return [...this.comments.values()]
      .filter((comment) => comment.organizationId === actor.organization.id && comment.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  listHistory(actor: Actor, orderId: string) {
    return [...this.history.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private transition(actor: Actor, order: Order, toStatus: OrderStatus) {
    if (!canTransitionOrder(order.status, toStatus)) {
      throw new TmsError("ORDER_INVALID_TRANSITION", `Cannot transition order from ${order.status} to ${toStatus}`);
    }
    const fromStatus = order.status;
    order.status = toStatus;
    order.updatedAt = nowIso();
    this.addHistory(actor, order, "status_changed", {}, fromStatus, toStatus);
    const updated = this.details(order);
    this.persist();
    return updated;
  }

  private details(order: Order): OrderDetails {
    const actor = { organization: { id: order.organizationId } } as Actor;
    return {
      order: clone(order),
      points: this.listPoints(actor, order.id).map(clone),
      assignments: this.listAssignments(actor, order.id).map(clone),
      comments: this.listComments(actor, order.id).map(clone),
      history: this.listHistory(actor, order.id).map(clone)
    };
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.orders.get(orderId);
    if (!order || order.organizationId !== actor.organization.id) {
      throw new TmsError("ORDER_NOT_FOUND", "Order not found", 404);
    }
    return order;
  }

  private assertEditable(order: Order) {
    if (terminalOrderStatuses.includes(order.status)) {
      throw new TmsError("ORDER_LOCKED", `Order in ${order.status} status cannot be edited`);
    }
  }

  private assertReadyRequirements(actor: Actor, order: Order) {
    const points = this.listPoints(actor, order.id);
    if (!points.some((point) => point.type === "loading")) {
      throw new TmsError("ORDER_LOADING_POINT_REQUIRED", "Order requires at least one loading point");
    }
    if (!points.some((point) => point.type === "unloading")) {
      throw new TmsError("ORDER_UNLOADING_POINT_REQUIRED", "Order requires at least one unloading point");
    }
  }

  private assertAssignable(result: { ok: boolean; code: string; message: string }) {
    if (!result.ok) throw new TmsError(result.code, result.message, 409);
  }

  private assertCarrierCounterparty(actor: Actor, counterpartyId: string) {
    const counterparty = this.masterData.getCounterparty(actor, counterpartyId, true);
    if (!counterparty) throw new TmsError("ORDER_CARRIER_NOT_FOUND", "Carrier counterparty not found", 404);
    if (counterparty.type !== "carrier") throw new TmsError("ORDER_CARRIER_TYPE_INVALID", "Carrier counterparty must have carrier type", 409);
    if (counterparty.status === "archived") throw new TmsError("ORDER_CARRIER_ARCHIVED", "Archived carrier cannot be assigned to order", 409);
    if (counterparty.status === "blocked" || this.masterData.listActiveCarrierBlockReasons(actor, counterparty.id).length > 0) {
      throw new TmsError("ORDER_CARRIER_BLOCKED", "Blocked carrier cannot be assigned to order", 409);
    }
  }

  private findVehicleConflict(actor: Actor, order: Order, vehicleId: string) {
    if (!order.plannedStartAt || !order.plannedEndAt) return null;
    for (const assignment of this.assignments.values()) {
      if (assignment.organizationId !== actor.organization.id || assignment.vehicleId !== vehicleId || assignment.orderId === order.id) continue;
      const other = this.orders.get(assignment.orderId);
      if (!other || terminalOrderStatuses.includes(other.status)) continue;
      if (overlaps(order.plannedStartAt, order.plannedEndAt, other.plannedStartAt, other.plannedEndAt)) return assignment;
    }
    return null;
  }

  private addHistory(actor: Actor, order: Order, type: OrderHistoryEvent["type"], payload: Record<string, unknown>, fromStatus?: OrderStatus, toStatus?: OrderStatus) {
    const event: OrderHistoryEvent = {
      id: createId("ohs"),
      organizationId: order.organizationId,
      orderId: order.id,
      type,
      actorUserId: actor.user?.id ?? order.createdByUserId,
      fromStatus,
      toStatus,
      payload,
      createdAt: nowIso()
    };
    this.history.set(event.id, event);
    return event;
  }

  private nextNumber() {
    return `ORD-${String(this.orderSequence++).padStart(6, "0")}`;
  }

  private nextPointSequence(orderId: string) {
    return [...this.points.values()].filter((point) => point.orderId === orderId).length + 1;
  }

  private assertUniqueNumber(actor: Actor, number: string) {
    const duplicate = [...this.orders.values()].find((order) => order.organizationId === actor.organization.id && order.number === number);
    if (duplicate) throw new TmsError("ORDER_NUMBER_DUPLICATE", `Duplicate order number: ${number}`);
  }

  private loadSnapshot(snapshot: TmsStoreSnapshot) {
    this.orders = new Map(snapshot.orders.map((item) => [item.id, item]));
    this.points = new Map(snapshot.points.map((item) => [item.id, item]));
    this.assignments = new Map(snapshot.assignments.map((item) => [item.id, item]));
    this.comments = new Map(snapshot.comments.map((item) => [item.id, item]));
    this.history = new Map(snapshot.history.map((item) => [item.id, item]));
    this.orderSequence = typeof snapshot.orderSequence === "number" ? snapshot.orderSequence : deriveNextOrderSequence(snapshot.orders);
  }

  private snapshot(): TmsStoreSnapshot {
    return {
      orders: [...this.orders.values()],
      points: [...this.points.values()],
      assignments: [...this.assignments.values()],
      comments: [...this.comments.values()],
      history: [...this.history.values()],
      orderSequence: this.orderSequence
    };
  }

  private persist() {
    this.persistence.save(this.snapshot());
  }

  bindFormPolicy(policy?: TmsFormPolicy) {
    this.formPolicy = policy;
  }

  bindAssignmentPolicy(policy?: TmsAssignmentPolicy) {
    this.assignmentPolicy = policy;
  }
}

function overlaps(startA?: string, endA?: string, startB?: string, endB?: string) {
  if (!startA || !endA || !startB || !endB) return false;
  return Date.parse(startA) < Date.parse(endB) && Date.parse(startB) < Date.parse(endA);
}

function normalizeCurrency(currency: string) {
  const normalized = currency.trim().toUpperCase();
  if (!normalized) throw new TmsError("ORDER_PRICE_CURRENCY_REQUIRED", "priceCurrency is required");
  return normalized;
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function deriveNextOrderSequence(orders: Order[]) {
  const max = orders.reduce((currentMax, order) => {
    const match = order.number.match(/^ORD-(\d+)$/);
    if (!match) return currentMax;
    return Math.max(currentMax, Number.parseInt(match[1]!, 10));
  }, 0);
  return max + 1;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const tmsStore = new TmsStore();
