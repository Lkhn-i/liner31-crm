import type { Actor } from "../core/types.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { createId, nowIso } from "../core/security.ts";
import { routingStore, type RoutingStore } from "../routing/store.ts";
import type { GeoPoint, OrderPointGeofence, RouteVersion } from "../routing/types.ts";
import { trackingStore, type TrackingStore } from "../tracking/store.ts";
import type { TelemetryPoint } from "../tracking/types.ts";
import { tmsStore, type TmsStore, TmsError } from "../tms/store.ts";
import type { OrderDetails, OrderPoint } from "../tms/types.ts";
import type {
  EtaSnapshot,
  ExecutionControlThresholds,
  ExecutionEvaluationInput,
  ExecutionEvaluationResult,
  ExecutionEvent,
  ExecutionEventType,
  ExecutionIncident,
  ExecutionIncidentType,
  RouteDistanceResult
} from "./types.ts";

export interface ExecutionAutomationSink {
  onIncidentOpened(actor: Actor, incident: ExecutionIncident): void;
  onEtaCalculated(actor: Actor, eta: EtaSnapshot): void;
  afterOrderEvaluated(actor: Actor, orderId: string, evaluationAt?: string): void;
}

const defaultThresholds: Required<ExecutionControlThresholds> = {
  geofenceGraceMeters: 0,
  routeDeviationMeters: 5000,
  longStopMinutes: 30,
  longStopRadiusMeters: 200,
  staleAfterMinutes: 60,
  averageSpeedKmh: 55
};

export class ExecutionControlError extends Error {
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

export class ExecutionControlStore {
  events = new Map<string, ExecutionEvent>();
  incidents = new Map<string, ExecutionIncident>();
  etaHistory = new Map<string, EtaSnapshot>();
  private insideGeofences = new Set<string>();
  private routing: RoutingStore;
  private tracking: TrackingStore;
  private tms: TmsStore;
  private core: CoreStore;
  private automationSink?: ExecutionAutomationSink;

  constructor(routing: RoutingStore = routingStore, tracking: TrackingStore = trackingStore, tms: TmsStore = tmsStore, core: CoreStore = coreStore) {
    this.routing = routing;
    this.tracking = tracking;
    this.tms = tms;
    this.core = core;
  }

  evaluateOrder(actor: Actor, orderId: string, input: ExecutionEvaluationInput = {}): ExecutionEvaluationResult {
    const order = this.requireOrder(actor, orderId);
    const thresholds = { ...defaultThresholds, ...(input.thresholds ?? {}) };
    const track = this.tracking.listTrackByOrder(actor, orderId, {
      from: input.from ?? order.order.plannedStartAt,
      to: input.to ?? input.at ?? order.order.plannedEndAt
    });
    const eventsBefore = this.events.size;
    const incidentsBefore = this.incidents.size;

    if (track.length === 0) {
      this.openIncident(actor, {
        orderId,
        type: "missing_coordinates",
        severity: "high",
        description: "No coordinates received for order in requested period",
        details: { from: input.from ?? order.order.plannedStartAt, to: input.to ?? input.at ?? order.order.plannedEndAt }
      });
      this.addEvent(actor, {
        orderId,
        type: "missing_coordinates_detected",
        message: "No coordinates received for order in requested period",
        payload: {}
      });
      return {
        orderId,
        events: this.sliceCreatedEvents(actor, eventsBefore),
        incidents: this.sliceCreatedIncidents(actor, incidentsBefore),
        trackPointsEvaluated: 0
      };
    }

    const geofences = this.routing.listOrderGeofences(actor, orderId);
    for (const point of track) {
      this.evaluateGeofences(actor, order, geofences, point, thresholds);
    }

    const latestPoint = track[track.length - 1];
    this.evaluateRouteDeviation(actor, orderId, latestPoint, thresholds);
    this.evaluateLongStop(actor, orderId, track, thresholds);
    this.evaluateStaleCoordinates(actor, orderId, latestPoint, input.at, thresholds);
    const eta = this.calculateEta(actor, order, latestPoint, thresholds);
    this.automationSink?.afterOrderEvaluated(actor, orderId, input.at ?? input.to ?? latestPoint.capturedAt);

    return {
      orderId,
      events: this.sliceCreatedEvents(actor, eventsBefore),
      incidents: this.sliceCreatedIncidents(actor, incidentsBefore),
      eta,
      trackPointsEvaluated: track.length
    };
  }

  listOrderEvents(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.events.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  listIncidents(actor: Actor, filter: { orderId?: string; status?: ExecutionIncident["status"] } = {}) {
    return [...this.incidents.values()]
      .filter((incident) => incident.organizationId === actor.organization.id)
      .filter((incident) => !filter.orderId || incident.orderId === filter.orderId)
      .filter((incident) => !filter.status || incident.status === filter.status)
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .map(clone);
  }

  listEtaHistory(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.etaHistory.values()]
      .filter((eta) => eta.organizationId === actor.organization.id && eta.orderId === orderId)
      .sort((a, b) => a.calculatedAt.localeCompare(b.calculatedAt))
      .map(clone);
  }

  closeIncident(actor: Actor, incidentId: string, reason: string) {
    if (!reason.trim()) throw new ExecutionControlError("INCIDENT_CLOSE_REASON_REQUIRED", "close reason is required");
    const incident = this.incidents.get(incidentId);
    if (!incident || incident.organizationId !== actor.organization.id) {
      throw new ExecutionControlError("INCIDENT_NOT_FOUND", "Incident not found", 404);
    }
    incident.status = "closed";
    incident.closedAt = nowIso();
    incident.closedByUserId = actor.user.id;
    incident.closeReason = reason.trim();
    this.addEvent(actor, {
      orderId: incident.orderId,
      vehicleId: incident.vehicleId,
      type: "incident_closed",
      message: `Incident closed: ${reason.trim()}`,
      payload: { incidentId: incident.id, reason: reason.trim() }
    });
    return clone(incident);
  }

  getOrderSummary(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    const eta = this.listEtaHistory(actor, orderId).at(-1);
    return {
      orderId,
      openIncidents: this.listIncidents(actor, { orderId, status: "open" }),
      latestEta: eta,
      events: this.listOrderEvents(actor, orderId)
    };
  }

  bindAutomationSink(sink: ExecutionAutomationSink) {
    this.automationSink = sink;
  }

  private evaluateGeofences(
    actor: Actor,
    order: OrderDetails,
    geofences: OrderPointGeofence[],
    point: TelemetryPoint,
    thresholds: Required<ExecutionControlThresholds>
  ) {
    for (const geofence of geofences) {
      const distanceMeters = haversineMeters(point, geofence.center);
      const isInside = distanceMeters <= geofence.radiusMeters + thresholds.geofenceGraceMeters;
      const key = `${actor.organization.id}:${geofence.orderId}:${geofence.orderPointId}`;
      const wasInside = this.insideGeofences.has(key);
      if (isInside && !wasInside) {
        this.insideGeofences.add(key);
        this.addEvent(actor, {
          orderId: geofence.orderId,
          vehicleId: point.vehicleId,
          orderPointId: geofence.orderPointId,
          telemetryPointId: point.id,
          type: "geofence_entered",
          message: `Entered geofence ${geofence.name}`,
          payload: { distanceMeters: round(distanceMeters), radiusMeters: geofence.radiusMeters }
        });
        this.markPointEntered(actor, order, geofence.orderPointId, point.capturedAt);
      }
      if (!isInside && wasInside) {
        this.insideGeofences.delete(key);
        this.addEvent(actor, {
          orderId: geofence.orderId,
          vehicleId: point.vehicleId,
          orderPointId: geofence.orderPointId,
          telemetryPointId: point.id,
          type: "geofence_exited",
          message: `Exited geofence ${geofence.name}`,
          payload: { distanceMeters: round(distanceMeters), radiusMeters: geofence.radiusMeters }
        });
        this.markPointExited(actor, order, geofence.orderPointId, point.capturedAt);
      }
    }
  }

  private evaluateRouteDeviation(actor: Actor, orderId: string, point: TelemetryPoint, thresholds: Required<ExecutionControlThresholds>) {
    const route = this.pickRoute(actor, orderId);
    if (!route || route.geometry.length < 2) return;
    const distance = distanceToRouteMeters(point, route.geometry);
    if (distance.distanceMeters > thresholds.routeDeviationMeters) {
      this.openIncident(actor, {
        orderId,
        vehicleId: point.vehicleId,
        type: "route_deviation",
        severity: "high",
        description: "Vehicle deviated from planned route",
        sourceTelemetryPointId: point.id,
        details: {
          distanceMeters: round(distance.distanceMeters),
          thresholdMeters: thresholds.routeDeviationMeters,
          routeVersionId: route.id,
          closestPoint: distance.closestPoint
        }
      });
    }
  }

  private evaluateLongStop(actor: Actor, orderId: string, track: TelemetryPoint[], thresholds: Required<ExecutionControlThresholds>) {
    if (track.length < 2) return;
    const latest = track[track.length - 1];
    let stopStart = latest;
    for (let index = track.length - 2; index >= 0; index -= 1) {
      const candidate = track[index];
      if (haversineMeters(candidate, latest) > thresholds.longStopRadiusMeters) break;
      stopStart = candidate;
    }
    const stopMinutes = (Date.parse(latest.capturedAt) - Date.parse(stopStart.capturedAt)) / 60000;
    if (stopMinutes >= thresholds.longStopMinutes) {
      this.openIncident(actor, {
        orderId,
        vehicleId: latest.vehicleId,
        type: "long_stop",
        severity: "medium",
        description: "Vehicle stopped longer than allowed",
        sourceTelemetryPointId: latest.id,
        details: {
          stopMinutes: round(stopMinutes),
          thresholdMinutes: thresholds.longStopMinutes,
          radiusMeters: thresholds.longStopRadiusMeters,
          startedAt: stopStart.capturedAt
        }
      });
    }
  }

  private evaluateStaleCoordinates(actor: Actor, orderId: string, latestPoint: TelemetryPoint, at: string | undefined, thresholds: Required<ExecutionControlThresholds>) {
    if (!at) return;
    const staleMinutes = (Date.parse(at) - Date.parse(latestPoint.capturedAt)) / 60000;
    if (staleMinutes >= thresholds.staleAfterMinutes) {
      this.openIncident(actor, {
        orderId,
        vehicleId: latestPoint.vehicleId,
        type: "missing_coordinates",
        severity: "high",
        description: "No fresh coordinates received",
        sourceTelemetryPointId: latestPoint.id,
        details: { staleMinutes: round(staleMinutes), thresholdMinutes: thresholds.staleAfterMinutes }
      });
      this.addEvent(actor, {
        orderId,
        vehicleId: latestPoint.vehicleId,
        telemetryPointId: latestPoint.id,
        type: "missing_coordinates_detected",
        message: "No fresh coordinates received",
        payload: { staleMinutes: round(staleMinutes) }
      });
    }
  }

  private calculateEta(actor: Actor, order: OrderDetails, latestPoint: TelemetryPoint, thresholds: Required<ExecutionControlThresholds>) {
    const target = order.points.find((point) => !point.actualArrivalAt) ?? order.points.at(-1);
    if (!target || target.lat === undefined || target.lon === undefined) return undefined;
    const distanceKm = haversineMeters(latestPoint, { lat: target.lat, lon: target.lon }) / 1000;
    const durationMin = Math.max(1, Math.round((distanceKm / thresholds.averageSpeedKmh) * 60));
    const etaAt = new Date(Date.parse(latestPoint.capturedAt) + durationMin * 60000).toISOString();
    const plannedArrivalTo = target.plannedArrivalTo;
    const delayMin = plannedArrivalTo ? Math.round((Date.parse(etaAt) - Date.parse(plannedArrivalTo)) / 60000) : undefined;
    const riskLevel = delayMin === undefined ? "unknown" : delayMin > 0 ? "late" : delayMin > -30 ? "at_risk" : "on_time";
    const eta: EtaSnapshot = {
      id: createId("eta"),
      organizationId: actor.organization.id,
      orderId: order.order.id,
      vehicleId: latestPoint.vehicleId,
      telemetryPointId: latestPoint.id,
      targetOrderPointId: target.id,
      etaAt,
      distanceKm: round(distanceKm),
      durationMin,
      plannedArrivalTo,
      delayMin,
      riskLevel,
      method: "straight_line_basic_v1",
      calculatedAt: nowIso()
    };
    this.etaHistory.set(eta.id, eta);
    this.addEvent(actor, {
      orderId: order.order.id,
      vehicleId: latestPoint.vehicleId,
      orderPointId: target.id,
      telemetryPointId: latestPoint.id,
      type: "eta_updated",
      message: `ETA updated: ${etaAt}`,
      payload: { etaId: eta.id, riskLevel, delayMin }
    });
    if (riskLevel === "late") {
      this.openIncident(actor, {
        orderId: order.order.id,
        vehicleId: latestPoint.vehicleId,
        type: "late_risk",
        severity: "medium",
        description: "ETA is later than planned arrival",
        sourceTelemetryPointId: latestPoint.id,
        details: { etaAt, plannedArrivalTo, delayMin, targetOrderPointId: target.id }
      });
    }
    this.automationSink?.onEtaCalculated(actor, clone(eta));
    return clone(eta);
  }

  private openIncident(actor: Actor, input: {
    orderId: string;
    vehicleId?: string;
    type: ExecutionIncidentType;
    severity: ExecutionIncident["severity"];
    description: string;
    sourceTelemetryPointId?: string;
    details: Record<string, unknown>;
  }) {
    const existing = [...this.incidents.values()].find((incident) =>
      incident.organizationId === actor.organization.id &&
      incident.orderId === input.orderId &&
      incident.type === input.type &&
      incident.status === "open"
    );
    if (existing) return existing;
    const incident: ExecutionIncident = {
      id: createId("inc"),
      organizationId: actor.organization.id,
      orderId: input.orderId,
      vehicleId: input.vehicleId,
      type: input.type,
      severity: input.severity,
      status: "open",
      description: input.description,
      sourceTelemetryPointId: input.sourceTelemetryPointId,
      details: input.details,
      openedAt: nowIso()
    };
    this.incidents.set(incident.id, incident);
    this.addEvent(actor, {
      orderId: input.orderId,
      vehicleId: input.vehicleId,
      telemetryPointId: input.sourceTelemetryPointId,
      type: "incident_created",
      message: input.description,
      payload: { incidentId: incident.id, type: incident.type, severity: incident.severity }
    });
    this.notifyLogisticians(actor, incident);
    this.automationSink?.onIncidentOpened(actor, clone(incident));
    return incident;
  }

  private addEvent(actor: Actor, input: {
    orderId: string;
    vehicleId?: string;
    orderPointId?: string;
    telemetryPointId?: string;
    type: ExecutionEventType;
    message: string;
    payload: Record<string, unknown>;
  }) {
    const event: ExecutionEvent = {
      id: createId("exev"),
      organizationId: actor.organization.id,
      createdAt: nowIso(),
      ...input
    };
    this.events.set(event.id, event);
    return event;
  }

  private notifyLogisticians(actor: Actor, incident: ExecutionIncident) {
    const users = this.core.listUsers(actor).filter((user) =>
      user.roleCodes.some((role) => role === "logistician" || role === "senior_logistician" || role === "organization_admin")
    );
    for (const user of users) {
      this.core.createNotification(
        actor.organization.id,
        user.id,
        "execution.incident",
        "Инцидент по рейсу",
        `${incident.description}. Заявка: ${incident.orderId}`
      );
    }
  }

  private markPointEntered(actor: Actor, order: OrderDetails, orderPointId: string, at: string) {
    const point = order.points.find((candidate) => candidate.id === orderPointId);
    if (!point || point.actualArrivalAt) return;
    try {
      this.tms.updatePoint(actor, order.order.id, orderPointId, {
        status: "arrived_auto",
        actualArrivalAt: at
      });
    } catch (error) {
      if (!(error instanceof TmsError)) throw error;
    }
  }

  private markPointExited(actor: Actor, order: OrderDetails, orderPointId: string, at: string) {
    const point = order.points.find((candidate) => candidate.id === orderPointId);
    if (!point || point.actualDepartureAt) return;
    try {
      this.tms.updatePoint(actor, order.order.id, orderPointId, {
        status: "finished",
        actualDepartureAt: at
      });
    } catch (error) {
      if (!(error instanceof TmsError)) throw error;
    }
  }

  private pickRoute(actor: Actor, orderId: string): RouteVersion | undefined {
    const routes = this.routing.listOrderRoutes(actor, orderId);
    return routes.find((route) => route.status === "approved") ?? routes[0];
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new ExecutionControlError("ORDER_NOT_FOUND", "Order not found", 404);
    return order;
  }

  private sliceCreatedEvents(actor: Actor, previousSize: number) {
    return [...this.events.values()]
      .slice(previousSize)
      .filter((event) => event.organizationId === actor.organization.id)
      .map(clone);
  }

  private sliceCreatedIncidents(actor: Actor, previousSize: number) {
    return [...this.incidents.values()]
      .slice(previousSize)
      .filter((incident) => incident.organizationId === actor.organization.id)
      .map(clone);
  }
}

function distanceToRouteMeters(point: GeoPoint, geometry: GeoPoint[]): RouteDistanceResult {
  let best: RouteDistanceResult = { distanceMeters: Number.POSITIVE_INFINITY, closestPoint: geometry[0] };
  for (const routePoint of geometry) {
    const distanceMeters = haversineMeters(point, routePoint);
    if (distanceMeters < best.distanceMeters) best = { distanceMeters, closestPoint: routePoint };
  }
  return best;
}

function haversineMeters(a: GeoPoint, b: GeoPoint) {
  const earthRadiusMeters = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const latA = toRad(a.lat);
  const latB = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(latA) * Math.cos(latB) * sinLon * sinLon;
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(h));
}

function toRad(value: number) {
  return (value * Math.PI) / 180;
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const executionControlStore = new ExecutionControlStore();
