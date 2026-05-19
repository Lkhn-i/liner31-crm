import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { tmsStore, TmsStore, TmsError } from "../tms/store.ts";
import type { OrderPoint } from "../tms/types.ts";
import { calculatePolylineDistanceKm, LocalGeocoderAdapter, LocalRoutingAdapter } from "./adapters.ts";
import type {
  GeocoderAdapter,
  GeoPoint,
  OrderPointGeofence,
  RouteCalculationPoint,
  RouteCalculationResult,
  RouteGeocodeTrace,
  RouteProfile,
  RouteTemplate,
  RouteVersion,
  RoutingAdapter
} from "./types.ts";

export class RoutingError extends Error {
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

export class RoutingStore {
  routeVersions = new Map<string, RouteVersion>();
  routeTemplates = new Map<string, RouteTemplate>();
  pointGeofences = new Map<string, OrderPointGeofence>();
  private tms: TmsStore;
  private geocoder: GeocoderAdapter;
  private router: RoutingAdapter;

  constructor(tms: TmsStore = tmsStore, geocoder: GeocoderAdapter = new LocalGeocoderAdapter(), router: RoutingAdapter = new LocalRoutingAdapter()) {
    this.tms = tms;
    this.geocoder = geocoder;
    this.router = router;
  }

  suggest(_actor: Actor, query: string) {
    if (!query.trim()) throw new RoutingError("GEOCODE_QUERY_REQUIRED", "query is required");
    return this.geocoder.suggest(query);
  }

  geocode(_actor: Actor, query: string) {
    if (!query.trim()) throw new RoutingError("GEOCODE_QUERY_REQUIRED", "query is required");
    return this.geocoder.geocode(query);
  }

  async calculate(actor: Actor, points: RouteCalculationPoint[], profile: RouteProfile = {}) {
    const resolved = await this.resolveCalculationPoints(actor, undefined, points);
    const route = await this.createRouteVersion(actor, undefined, resolved.points, profile, resolved.geocoding, "adapter");
    return route;
  }

  async calculateOrderRoute(actor: Actor, orderId: string, profile: RouteProfile = {}): Promise<RouteCalculationResult> {
    const details = this.tms.getOrder(actor, orderId);
    if (!details) throw new RoutingError("ORDER_NOT_FOUND", "Order not found", 404);
    const orderPoints = details.points.map((point) => ({
      orderPointId: point.id,
      type: point.type,
      addressText: point.addressText,
      lat: point.lat,
      lon: point.lon
    }));
    const resolved = await this.resolveCalculationPoints(actor, orderId, orderPoints);
    const route = await this.createRouteVersion(actor, orderId, resolved.points, profile, resolved.geocoding, "adapter");
    const geofences = this.replaceOrderGeofences(actor, details.points, resolved.points);
    return { route, geofences };
  }

  listOrderRoutes(actor: Actor, orderId: string) {
    this.assertOrderExists(actor, orderId);
    return [...this.routeVersions.values()]
      .filter((route) => route.organizationId === actor.organization.id && route.orderId === orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listOrderGeofences(actor: Actor, orderId: string) {
    this.assertOrderExists(actor, orderId);
    return [...this.pointGeofences.values()]
      .filter((geofence) => geofence.organizationId === actor.organization.id && geofence.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  approveRoute(actor: Actor, orderId: string, routeVersionId: string) {
    const route = this.requireRoute(actor, routeVersionId, orderId);
    const at = nowIso();
    for (const other of this.routeVersions.values()) {
      if (other.organizationId === actor.organization.id && other.orderId === orderId && other.status === "approved" && other.id !== route.id) {
        other.status = "obsolete";
      }
    }
    route.status = "approved";
    route.approvedAt = at;
    return clone(route);
  }

  manualEditRoute(actor: Actor, orderId: string, routeVersionId: string, input: { geometry?: GeoPoint[]; distanceKm?: number; durationMin?: number; comment?: string }) {
    const base = this.requireRoute(actor, routeVersionId, orderId);
    const geometry = input.geometry ?? [];
    if (geometry.length < 2) throw new RoutingError("ROUTE_GEOMETRY_REQUIRED", "geometry must contain at least two points");
    const distanceKm = round1(input.distanceKm ?? calculatePolylineDistanceKm(geometry));
    const durationMin = input.durationMin ?? Math.max(1, Math.round((distanceKm / (base.profile.averageSpeedKmH ?? 45)) * 60));
    const route: RouteVersion = {
      id: createId("rtv"),
      organizationId: actor.organization.id,
      orderId,
      status: "manual_edited",
      source: "manual",
      distanceKm,
      durationMin,
      geometry: geometry.map((point) => ({ lat: point.lat, lon: point.lon })),
      provider: base.provider,
      algorithmVersion: `${base.algorithmVersion}+manual`,
      profile: clone(base.profile),
      geocoding: clone(base.geocoding),
      warnings: clone(base.warnings),
      basedOnRouteVersionId: base.id,
      manualEditComment: input.comment,
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.routeVersions.set(route.id, route);
    return clone(route);
  }

  listTemplates(actor: Actor) {
    return [...this.routeTemplates.values()]
      .filter((template) => template.organizationId === actor.organization.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  async createTemplate(actor: Actor, input: { name?: string; pointAddresses?: RouteTemplate["pointAddresses"]; profile?: RouteProfile }) {
    if (!input.name?.trim()) throw new RoutingError("ROUTE_TEMPLATE_NAME_REQUIRED", "name is required");
    if (!Array.isArray(input.pointAddresses) || input.pointAddresses.length < 2) {
      throw new RoutingError("ROUTE_TEMPLATE_POINTS_REQUIRED", "pointAddresses must contain at least two points");
    }
    const at = nowIso();
    const pointAddresses = [];
    for (const point of input.pointAddresses) {
      if (!point.addressText?.trim()) throw new RoutingError("ROUTE_TEMPLATE_POINT_ADDRESS_REQUIRED", "Every template point requires addressText");
      if (point.lat !== undefined && point.lon !== undefined) {
        pointAddresses.push({ ...point });
      } else {
        const geocode = await this.geocoder.geocode(point.addressText);
        pointAddresses.push({
          type: point.type,
          addressText: point.addressText,
          lat: geocode.lat,
          lon: geocode.lon
        });
      }
    }
    const template: RouteTemplate = {
      id: createId("rtt"),
      organizationId: actor.organization.id,
      name: input.name.trim(),
      pointAddresses,
      profile: input.profile ?? {},
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.routeTemplates.set(template.id, template);
    return clone(template);
  }

  async calculateTemplate(actor: Actor, templateId: string, profilePatch: RouteProfile = {}) {
    const template = this.routeTemplates.get(templateId);
    if (!template || template.organizationId !== actor.organization.id) {
      throw new RoutingError("ROUTE_TEMPLATE_NOT_FOUND", "Route template not found", 404);
    }
    const points = template.pointAddresses.map((point) => ({
      type: point.type,
      addressText: point.addressText,
      lat: point.lat,
      lon: point.lon
    }));
    return this.calculate(actor, points, { ...template.profile, ...profilePatch });
  }

  private async resolveCalculationPoints(actor: Actor, orderId: string | undefined, points: RouteCalculationPoint[]) {
    if (!Array.isArray(points) || points.length < 2) {
      throw new RoutingError("ROUTE_POINTS_REQUIRED", "Route calculation requires at least two points");
    }
    const resolvedPoints: GeoPoint[] = [];
    const geocoding: RouteGeocodeTrace[] = [];

    for (const point of points) {
      const resolved = await this.resolvePoint(actor, orderId, point);
      resolvedPoints.push({ lat: resolved.lat, lon: resolved.lon });
      if (resolved.trace) geocoding.push(resolved.trace);
    }

    return { points: resolvedPoints, geocoding };
  }

  private async resolvePoint(actor: Actor, orderId: string | undefined, point: RouteCalculationPoint) {
    if (point.lat !== undefined && point.lon !== undefined) {
      return {
        lat: point.lat,
        lon: point.lon,
        trace: {
          orderPointId: point.orderPointId,
          addressText: point.addressText ?? "",
          lat: point.lat,
          lon: point.lon,
          confidence: 1,
          requiresConfirmation: false,
          normalizedText: point.addressText ?? ""
        }
      };
    }
    if (!point.addressText?.trim()) throw new RoutingError("ROUTE_POINT_ADDRESS_REQUIRED", "Point requires coordinates or addressText");
    const geocode = await this.geocoder.geocode(point.addressText);
    if (orderId && point.orderPointId) {
      this.tms.updatePoint(actor, orderId, point.orderPointId, {
        lat: geocode.lat,
        lon: geocode.lon,
        geocodeConfidence: geocode.confidence,
        requiresGeocodeConfirmation: geocode.requiresConfirmation
      });
    }
    return {
      lat: geocode.lat,
      lon: geocode.lon,
      trace: {
        orderPointId: point.orderPointId,
        addressText: point.addressText,
        lat: geocode.lat,
        lon: geocode.lon,
        confidence: geocode.confidence,
        requiresConfirmation: geocode.requiresConfirmation,
        normalizedText: geocode.normalizedText
      }
    };
  }

  private async createRouteVersion(
    actor: Actor,
    orderId: string | undefined,
    points: GeoPoint[],
    profile: RouteProfile,
    geocoding: RouteGeocodeTrace[],
    source: "adapter"
  ) {
    const calculated = await this.router.calculate(points, profile);
    const route: RouteVersion = {
      id: createId("rtv"),
      organizationId: actor.organization.id,
      orderId,
      status: "calculated",
      source,
      distanceKm: calculated.distanceKm,
      durationMin: calculated.durationMin,
      geometry: calculated.geometry,
      provider: calculated.provider,
      algorithmVersion: calculated.algorithmVersion,
      profile,
      geocoding,
      warnings: geocoding.filter((trace) => trace.requiresConfirmation).map((trace) => `Point requires confirmation: ${trace.addressText}`),
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.routeVersions.set(route.id, route);
    return clone(route);
  }

  private replaceOrderGeofences(actor: Actor, orderPoints: OrderPoint[], routePoints: GeoPoint[]) {
    for (const [id, geofence] of this.pointGeofences.entries()) {
      if (geofence.organizationId === actor.organization.id && geofence.orderId === orderPoints[0]?.orderId) {
        this.pointGeofences.delete(id);
      }
    }
    const at = nowIso();
    const geofences: OrderPointGeofence[] = [];
    orderPoints.forEach((point, index) => {
      const center = routePoints[index];
      if (!center) return;
      const geofence: OrderPointGeofence = {
        id: createId("gfn"),
        organizationId: actor.organization.id,
        orderId: point.orderId,
        orderPointId: point.id,
        name: `${point.sequence}. ${point.addressText}`,
        center,
        radiusMeters: 250,
        source: "route",
        createdAt: at,
        updatedAt: at
      };
      this.pointGeofences.set(geofence.id, geofence);
      geofences.push(clone(geofence));
    });
    return geofences;
  }

  private requireRoute(actor: Actor, routeVersionId: string, orderId: string) {
    this.assertOrderExists(actor, orderId);
    const route = this.routeVersions.get(routeVersionId);
    if (!route || route.organizationId !== actor.organization.id || route.orderId !== orderId) {
      throw new RoutingError("ROUTE_VERSION_NOT_FOUND", "Route version not found", 404);
    }
    return route;
  }

  private assertOrderExists(actor: Actor, orderId: string) {
    try {
      const order = this.tms.getOrder(actor, orderId);
      if (!order) throw new RoutingError("ORDER_NOT_FOUND", "Order not found", 404);
    } catch (error) {
      if (error instanceof TmsError) throw new RoutingError(error.code, error.message, error.statusCode, error.details);
      throw error;
    }
  }
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const routingStore = new RoutingStore();
