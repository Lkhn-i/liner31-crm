import { terminalOrderStatuses } from "../../../../packages/shared/src/contracts.ts";
import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import { fmsStore, type FmsStore } from "../fms/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Vehicle } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { OrderDetails, OrderPoint } from "../tms/types.ts";
import type {
  AddVehicleCommentInput,
  CreateServiceWindowInput,
  CreateShiftHandoverInput,
  DecideRecommendationInput,
  GenerateRecommendationsInput,
  PlanningArrivalForecast,
  PlanningAvailabilityStatus,
  PlanningBoardEvent,
  PlanningBoardEventType,
  PlanningBoardQuery,
  PlanningBoardSnapshot,
  PlanningCityBoard,
  PlanningOrderSummary,
  PlanningRecommendation,
  PlanningVehicleBoardRow,
  PlanningVehicleComment
} from "./types.ts";

export class PlanningError extends Error {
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

export class PlanningStore {
  vehicleComments = new Map<string, PlanningVehicleComment>();
  recommendations = new Map<string, PlanningRecommendation>();
  boardEvents = new Map<string, PlanningBoardEvent>();
  private revision = 0;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private execution: ExecutionControlStore;
  private fms: FmsStore;

  constructor(
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    execution: ExecutionControlStore = executionControlStore,
    fms: FmsStore = fmsStore
  ) {
    this.masterData = masterData;
    this.tms = tms;
    this.execution = execution;
    this.fms = fms;
    this.fms.bindPlanningProjectionSink((actor, event) => {
      this.publish(actor, event.type, event.message, event.payload);
    });
  }

  getBoard(actor: Actor, query: PlanningBoardQuery = {}): PlanningBoardSnapshot {
    const range = normalizeRange(query);
    const rows = this.masterData.listVehicles(actor, true)
      .filter((vehicle) => vehicle.status !== "archived")
      .map((vehicle) => this.buildVehicleRow(actor, vehicle, range.from, range.to))
      .filter((row) => !range.city || normalizeCity(row.availabilityCity) === normalizeCity(range.city));
    return {
      revision: this.revision,
      generatedAt: nowIso(),
      from: range.from,
      to: range.to,
      city: range.city,
      rows,
      cities: buildCityBoards(rows)
    };
  }

  listBoardUpdates(actor: Actor, sinceRevision = 0) {
    return {
      revision: this.revision,
      data: [...this.boardEvents.values()]
        .filter((event) => event.organizationId === actor.organization.id && event.revision > sinceRevision)
        .sort((a, b) => a.revision - b.revision)
        .map(clone)
    };
  }

  listServiceWindows(actor: Actor, filter: { vehicleId?: string } = {}) {
    return this.fms.listPlanningServiceWindows(actor, filter);
  }

  createServiceWindow(actor: Actor, input: CreateServiceWindowInput) {
    return this.fms.createMaintenancePlan(actor, input);
  }

  cancelServiceWindow(actor: Actor, serviceWindowId: string, reason?: string) {
    return this.fms.cancelMaintenancePlan(actor, serviceWindowId, reason);
  }

  completeServiceWindow(actor: Actor, serviceWindowId: string, reason?: string) {
    return this.fms.completeMaintenancePlan(actor, serviceWindowId, reason);
  }

  listShiftHandovers(actor: Actor, filter: { vehicleId?: string } = {}) {
    return this.fms.listShiftHandovers(actor, filter);
  }

  createShiftHandover(actor: Actor, input: CreateShiftHandoverInput) {
    return this.fms.createShiftHandover(actor, input);
  }

  completeShiftHandover(actor: Actor, handoverId: string) {
    return this.fms.completeShiftHandover(actor, handoverId);
  }

  cancelShiftHandover(actor: Actor, handoverId: string) {
    return this.fms.cancelShiftHandover(actor, handoverId);
  }

  listVehicleComments(actor: Actor, vehicleId: string) {
    this.requireVehicle(actor, vehicleId);
    return [...this.vehicleComments.values()]
      .filter((comment) => comment.organizationId === actor.organization.id && comment.vehicleId === vehicleId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  addVehicleComment(actor: Actor, vehicleId: string, input: AddVehicleCommentInput) {
    const vehicle = this.requireVehicle(actor, vehicleId);
    const body = input.body?.trim();
    if (!body) throw new PlanningError("VEHICLE_COMMENT_BODY_REQUIRED", "body is required");
    const comment: PlanningVehicleComment = {
      id: createId("pvc"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      authorUserId: actor.user.id,
      body,
      createdAt: nowIso()
    };
    this.vehicleComments.set(comment.id, comment);
    this.publish(actor, "vehicle_comment_created", `Planning comment added for ${vehicle.plateNumber}`, {
      vehicleId: vehicle.id,
      commentId: comment.id
    });
    return clone(comment);
  }

  generateRecommendations(actor: Actor, input: GenerateRecommendationsInput = {}) {
    const range = normalizeRange(input);
    const limit = Math.max(1, Math.min(input.limit ?? 10, 50));
    const board = this.getBoard(actor, range);
    const candidateRows = board.rows.filter((row) => row.availabilityStatus === "free" || row.availabilityStatus === "available_until");
    const candidateOrders = this.unassignedOrders(actor, range);
    const created: PlanningRecommendation[] = [];

    for (const order of candidateOrders) {
      for (const row of candidateRows) {
        if (created.length >= limit) break;
        const score = this.scoreCandidate(row, order);
        if (score.score <= 0) continue;
        const existing = this.findOpenRecommendation(actor, row.vehicle.id, order.order.id);
        if (existing) {
          created.push(clone(existing));
          continue;
        }
        const at = nowIso();
        const recommendation: PlanningRecommendation = {
          id: createId("prc"),
          organizationId: actor.organization.id,
          vehicleId: row.vehicle.id,
          orderId: order.order.id,
          status: "open",
          score: score.score,
          reasons: score.reasons,
          loadingCity: cityForPoint(order.points.find((point) => point.type === "loading")),
          vehicleCity: row.availabilityCity,
          source: "initial_v1",
          createdByUserId: actor.user.id,
          createdAt: at,
          updatedAt: at
        };
        this.recommendations.set(recommendation.id, recommendation);
        created.push(clone(recommendation));
      }
    }

    this.publish(actor, "recommendations_generated", "Planning recommendations generated", {
      count: created.length,
      from: range.from,
      to: range.to,
      city: range.city
    });
    return created.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  listRecommendations(actor: Actor, filter: { status?: PlanningRecommendation["status"]; orderId?: string; vehicleId?: string } = {}) {
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.recommendations.values()]
      .filter((recommendation) => recommendation.organizationId === actor.organization.id)
      .filter((recommendation) => !filter.status || recommendation.status === filter.status)
      .filter((recommendation) => !filter.orderId || recommendation.orderId === filter.orderId)
      .filter((recommendation) => !filter.vehicleId || recommendation.vehicleId === filter.vehicleId)
      .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  acceptRecommendation(actor: Actor, recommendationId: string, input: DecideRecommendationInput = {}) {
    const recommendation = this.requireRecommendation(actor, recommendationId);
    if (recommendation.status !== "open") throw new PlanningError("RECOMMENDATION_NOT_OPEN", "Recommendation is not open", 409);
    const order = this.requireOrder(actor, recommendation.orderId);
    const range = normalizeRange({ from: order.order.plannedStartAt, to: order.order.plannedEndAt });
    const row = this.getBoard(actor, range).rows.find((candidate) => candidate.vehicle.id === recommendation.vehicleId);
    if (!row || (row.availabilityStatus !== "free" && row.availabilityStatus !== "available_until")) {
      throw new PlanningError("RECOMMENDATION_NO_LONGER_AVAILABLE", "Recommended vehicle is no longer available", 409, {
        vehicleId: recommendation.vehicleId,
        availabilityStatus: row?.availabilityStatus,
        blockers: row?.blockers ?? []
      });
    }
    if (this.scoreCandidate(row, order).score <= 0) {
      throw new PlanningError("RECOMMENDATION_NO_LONGER_FITS", "Recommendation no longer fits the order window", 409, {
        vehicleId: recommendation.vehicleId,
        orderId: recommendation.orderId
      });
    }
    const assignment = this.tms.createAssignment(actor, recommendation.orderId, { vehicleId: recommendation.vehicleId });
    const at = nowIso();
    recommendation.status = "accepted";
    recommendation.assignmentId = assignment.id;
    recommendation.decisionReason = input.reason?.trim() || undefined;
    recommendation.decidedByUserId = actor.user.id;
    recommendation.decidedAt = at;
    recommendation.updatedAt = at;
    this.expireCompetingRecommendations(actor, recommendation);
    this.publish(actor, "recommendation_accepted", "Planning recommendation accepted", {
      recommendationId: recommendation.id,
      orderId: recommendation.orderId,
      vehicleId: recommendation.vehicleId,
      assignmentId: assignment.id
    });
    return clone(recommendation);
  }

  rejectRecommendation(actor: Actor, recommendationId: string, input: DecideRecommendationInput = {}) {
    const recommendation = this.requireRecommendation(actor, recommendationId);
    if (recommendation.status !== "open") throw new PlanningError("RECOMMENDATION_NOT_OPEN", "Recommendation is not open", 409);
    const at = nowIso();
    recommendation.status = "rejected";
    recommendation.decisionReason = input.reason?.trim() || undefined;
    recommendation.decidedByUserId = actor.user.id;
    recommendation.decidedAt = at;
    recommendation.updatedAt = at;
    this.publish(actor, "recommendation_rejected", "Planning recommendation rejected", {
      recommendationId: recommendation.id,
      orderId: recommendation.orderId,
      vehicleId: recommendation.vehicleId,
      reason: recommendation.decisionReason
    });
    return clone(recommendation);
  }

  private buildVehicleRow(actor: Actor, vehicle: Vehicle, from: string, to: string): PlanningVehicleBoardRow {
    const orders = this.vehicleOrders(actor, vehicle.id);
    const current = orders.find((order) => overlaps(from, to, order.order.plannedStartAt, order.order.plannedEndAt));
    const next = orders
      .filter((order) => order.order.plannedStartAt && Date.parse(order.order.plannedStartAt) >= Date.parse(from))
      .sort((a, b) => (a.order.plannedStartAt ?? "").localeCompare(b.order.plannedStartAt ?? ""))[0];
    const last = orders
      .filter((order) => order.order.plannedEndAt && Date.parse(order.order.plannedEndAt) <= Date.parse(from))
      .sort((a, b) => (b.order.plannedEndAt ?? "").localeCompare(a.order.plannedEndAt ?? ""))[0];
    const readiness = this.fms.getVehicleReadiness(actor, vehicle.id, { from, to });
    const serviceWindow = readiness.activeServiceWindow;
    const shiftHandovers = readiness.shiftHandovers;
    const blockers: string[] = [];
    let availabilityStatus: PlanningAvailabilityStatus = "free";

    if (vehicle.status === "maintenance") {
      availabilityStatus = "maintenance";
      blockers.push("vehicle is in maintenance");
    } else if (vehicle.status === "blocked") {
      availabilityStatus = "blocked";
      blockers.push("vehicle is blocked");
    } else if (vehicle.status !== "active") {
      availabilityStatus = "inactive";
      blockers.push(`vehicle status is ${vehicle.status}`);
    } else if (serviceWindow) {
      availabilityStatus = "service_window";
      blockers.push(serviceWindow.reason);
    } else if (readiness.status === "blocked") {
      availabilityStatus = "blocked";
      blockers.push(...readiness.blockers);
    } else if (current) {
      availabilityStatus = "busy";
      blockers.push(`assigned to ${current.order.number}`);
    } else if (next?.order.plannedStartAt) {
      availabilityStatus = "available_until";
    }

    const arrivalForecast = this.arrivalForecast(actor, current, last);
    const availabilityCity = arrivalForecast.city ?? cityForPoint(last?.points.find((point) => point.type === "unloading"));
    const commentsCount = this.listVehicleComments(actor, vehicle.id).length;
    const openRecommendationCount = this.listRecommendations(actor, { status: "open", vehicleId: vehicle.id }).length;

    return {
      vehicle: clone(vehicle),
      availabilityStatus,
      availabilityCity,
      availableFrom: current?.order.plannedEndAt ?? from,
      availableUntil: next?.order.plannedStartAt ?? to,
      blockers,
      currentOrder: current ? summarizeOrder(current) : undefined,
      nextOrder: next ? summarizeOrder(next) : undefined,
      arrivalForecast,
      serviceWindow: serviceWindow ? clone(serviceWindow) : undefined,
      shiftHandovers,
      commentsCount,
      openRecommendationCount
    };
  }

  private vehicleOrders(actor: Actor, vehicleId: string) {
    return this.tms.listOrders(actor)
      .filter((order) => !terminalOrderStatuses.includes(order.status))
      .map((order) => this.tms.getOrder(actor, order.id))
      .filter((order): order is OrderDetails => Boolean(order))
      .filter((order) => order.assignments.some((assignment) => assignment.vehicleId === vehicleId))
      .sort((a, b) => (a.order.plannedStartAt ?? "").localeCompare(b.order.plannedStartAt ?? ""));
  }

  private arrivalForecast(actor: Actor, current?: OrderDetails, last?: OrderDetails): PlanningArrivalForecast {
    if (current) {
      const eta = this.execution.listEtaHistory(actor, current.order.id).at(-1);
      if (eta) {
        const target = current.points.find((point) => point.id === eta.targetOrderPointId);
        return {
          city: cityForPoint(target),
          etaAt: eta.etaAt,
          source: "eta",
          orderId: current.order.id
        };
      }
      return {
        city: cityForPoint(current.points.find((point) => point.type === "unloading")),
        etaAt: current.order.plannedEndAt,
        source: "planned_end",
        orderId: current.order.id
      };
    }
    if (last) {
      return {
        city: cityForPoint(last.points.find((point) => point.type === "unloading")),
        etaAt: last.order.plannedEndAt,
        source: "last_unloading",
        orderId: last.order.id
      };
    }
    return { source: "unknown" };
  }

  private unassignedOrders(actor: Actor, range: Required<Pick<PlanningBoardQuery, "from" | "to">> & { city?: string }) {
    return this.tms.listOrders(actor)
      .filter((order) => !terminalOrderStatuses.includes(order.status))
      .filter((order) => order.status === "draft" || order.status === "ready")
      .map((order) => this.tms.getOrder(actor, order.id))
      .filter((order): order is OrderDetails => Boolean(order))
      .filter((order) => !order.assignments.some((assignment) => assignment.vehicleId))
      .filter((order) => !order.order.plannedStartAt || between(order.order.plannedStartAt, range.from, range.to))
      .filter((order) => !range.city || normalizeCity(cityForPoint(order.points.find((point) => point.type === "loading"))) === normalizeCity(range.city));
  }

  private scoreCandidate(row: PlanningVehicleBoardRow, order: OrderDetails) {
    const reasons: string[] = [];
    const loadingCity = cityForPoint(order.points.find((point) => point.type === "loading"));
    let score = 10;
    if (row.availabilityStatus !== "free" && row.availabilityStatus !== "available_until") return { score: 0, reasons };
    if (row.availableUntil && order.order.plannedEndAt && Date.parse(order.order.plannedEndAt) > Date.parse(row.availableUntil)) {
      return { score: 0, reasons };
    }
    if (row.availabilityCity && loadingCity && normalizeCity(row.availabilityCity) === normalizeCity(loadingCity)) {
      score += 50;
      reasons.push(`Машина уже доступна в городе ${loadingCity}`);
    } else if (loadingCity) {
      score += 15;
      reasons.push(`Машину можно подать под загрузку в ${loadingCity}`);
    }
    const weight = order.order.cargo?.weightKg;
    if (weight && row.vehicle.capacityKg && row.vehicle.capacityKg >= weight) {
      score += 20;
      reasons.push(`Груз ${weight} кг помещается в машину ${row.vehicle.capacityKg} кг`);
    } else if (!weight || !row.vehicle.capacityKg) {
      score += 5;
      reasons.push("Нет ограничения по весу для первичной рекомендации");
    }
    if (row.availabilityStatus === "free") {
      score += 10;
      reasons.push("Машина свободна на выбранный горизонт планирования");
    } else {
      reasons.push(`Машина свободна до ${row.availableUntil}`);
    }
    if (order.order.plannedStartAt) reasons.push(`Загрузка запланирована на ${order.order.plannedStartAt}`);
    return { score, reasons };
  }

  private expireCompetingRecommendations(actor: Actor, accepted: PlanningRecommendation) {
    for (const recommendation of this.recommendations.values()) {
      if (recommendation.organizationId !== actor.organization.id) continue;
      if (recommendation.id === accepted.id || recommendation.status !== "open") continue;
      if (recommendation.orderId === accepted.orderId || recommendation.vehicleId === accepted.vehicleId) {
        recommendation.status = "expired";
        recommendation.updatedAt = nowIso();
      }
    }
  }

  private findOpenRecommendation(actor: Actor, vehicleId: string, orderId: string) {
    return [...this.recommendations.values()].find((recommendation) =>
      recommendation.organizationId === actor.organization.id &&
      recommendation.vehicleId === vehicleId &&
      recommendation.orderId === orderId &&
      recommendation.status === "open"
    );
  }

  private publish(actor: Actor, type: PlanningBoardEventType, message: string, payload: Record<string, unknown>) {
    this.revision += 1;
    const event: PlanningBoardEvent = {
      id: createId("pbe"),
      organizationId: actor.organization.id,
      revision: this.revision,
      type,
      message,
      payload,
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.boardEvents.set(event.id, event);
    return event;
  }

  private requireVehicle(actor: Actor, vehicleId: string) {
    const vehicle = this.masterData.listVehicles(actor, true).find((candidate) => candidate.id === vehicleId);
    if (!vehicle || vehicle.status === "archived") throw new PlanningError("VEHICLE_NOT_FOUND", "Vehicle not found", 404);
    return vehicle;
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new PlanningError("ORDER_NOT_FOUND", "Order not found", 404);
    return order;
  }

  private requireRecommendation(actor: Actor, recommendationId: string) {
    const recommendation = this.recommendations.get(recommendationId);
    if (!recommendation || recommendation.organizationId !== actor.organization.id) {
      throw new PlanningError("RECOMMENDATION_NOT_FOUND", "Recommendation not found", 404);
    }
    return recommendation;
  }
}

function normalizeRange(query: PlanningBoardQuery): Required<Pick<PlanningBoardQuery, "from" | "to">> & { city?: string } {
  const from = query.from?.trim() || nowIso();
  const to = query.to?.trim() || new Date(Date.parse(from) + 7 * 86_400_000).toISOString();
  if (Number.isNaN(Date.parse(from))) throw new PlanningError("PLANNING_FROM_INVALID", "from must be a valid ISO date");
  if (Number.isNaN(Date.parse(to))) throw new PlanningError("PLANNING_TO_INVALID", "to must be a valid ISO date");
  if (Date.parse(to) <= Date.parse(from)) throw new PlanningError("PLANNING_RANGE_INVALID", "to must be after from");
  return { from, to, city: query.city?.trim() || undefined };
}

function summarizeOrder(order: OrderDetails): PlanningOrderSummary {
  return {
    orderId: order.order.id,
    number: order.order.number,
    status: order.order.status,
    plannedStartAt: order.order.plannedStartAt,
    plannedEndAt: order.order.plannedEndAt,
    loadingCity: cityForPoint(order.points.find((point) => point.type === "loading")),
    unloadingCity: cityForPoint(order.points.find((point) => point.type === "unloading"))
  };
}

function buildCityBoards(rows: PlanningVehicleBoardRow[]): PlanningCityBoard[] {
  const byCity = new Map<string, PlanningVehicleBoardRow[]>();
  for (const row of rows) {
    const city = row.availabilityCity || "unknown";
    byCity.set(city, [...(byCity.get(city) ?? []), row]);
  }
  return [...byCity.entries()]
    .map(([city, cityRows]) => ({
      city,
      freeVehicles: cityRows.filter((row) => row.availabilityStatus === "free" || row.availabilityStatus === "available_until").length,
      busyVehicles: cityRows.filter((row) => row.availabilityStatus === "busy").length,
      blockedVehicles: cityRows.filter((row) => !["free", "available_until", "busy"].includes(row.availabilityStatus)).length,
      rows: cityRows.map(clone)
    }))
    .sort((a, b) => a.city.localeCompare(b.city));
}

function cityForPoint(point?: OrderPoint) {
  if (!point?.addressText) return undefined;
  return point.addressText.split(",")[0]?.trim() || undefined;
}

function normalizeCity(city?: string) {
  return city?.trim().toLowerCase();
}

function between(value: string, from: string, to: string) {
  const timestamp = Date.parse(value);
  return timestamp >= Date.parse(from) && timestamp <= Date.parse(to);
}

function overlaps(startA?: string, endA?: string, startB?: string, endB?: string) {
  if (!startA || !endA || !startB || !endB) return false;
  return Date.parse(startA) < Date.parse(endB) && Date.parse(startB) < Date.parse(endA);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const planningStore = new PlanningStore();
