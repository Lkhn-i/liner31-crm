import type { OrderPointType } from "../tms/types.ts";

export type GeoPoint = {
  lat: number;
  lon: number;
};

export type AddressSuggestion = GeoPoint & {
  label: string;
  normalizedText: string;
  confidence: number;
  source: string;
};

export type GeocodeResult = GeoPoint & {
  query: string;
  normalizedText: string;
  confidence: number;
  source: string;
  requiresConfirmation: boolean;
};

export type RouteProfile = {
  vehicleType?: "truck" | "van" | "car";
  grossWeightKg?: number;
  heightM?: number;
  avoidTolls?: boolean;
  averageSpeedKmH?: number;
};

export type RouteCalculationPoint = Partial<GeoPoint> & {
  orderPointId?: string;
  type?: OrderPointType;
  addressText?: string;
};

export type RouteCalculation = {
  distanceKm: number;
  durationMin: number;
  geometry: GeoPoint[];
  provider: string;
  algorithmVersion: string;
};

export type RouteGeocodeTrace = {
  orderPointId?: string;
  addressText: string;
  lat: number;
  lon: number;
  confidence: number;
  requiresConfirmation: boolean;
  normalizedText: string;
};

export type RouteVersionStatus = "calculated" | "manual_edited" | "approved" | "obsolete";

export type RouteVersion = {
  id: string;
  organizationId: string;
  orderId?: string;
  status: RouteVersionStatus;
  source: "adapter" | "manual";
  distanceKm: number;
  durationMin: number;
  geometry: GeoPoint[];
  provider: string;
  algorithmVersion: string;
  profile: RouteProfile;
  geocoding: RouteGeocodeTrace[];
  warnings: string[];
  basedOnRouteVersionId?: string;
  manualEditComment?: string;
  createdByUserId: string;
  createdAt: string;
  approvedAt?: string;
};

export type RouteTemplate = {
  id: string;
  organizationId: string;
  name: string;
  pointAddresses: Array<{
    type?: OrderPointType;
    addressText: string;
    lat?: number;
    lon?: number;
  }>;
  profile: RouteProfile;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type OrderPointGeofence = {
  id: string;
  organizationId: string;
  orderId: string;
  orderPointId: string;
  name: string;
  center: GeoPoint;
  radiusMeters: number;
  source: "route";
  createdAt: string;
  updatedAt: string;
};

export type RouteCalculationResult = {
  route: RouteVersion;
  geofences: OrderPointGeofence[];
};

export interface GeocoderAdapter {
  suggest(query: string): Promise<AddressSuggestion[]>;
  geocode(query: string): Promise<GeocodeResult>;
}

export interface RoutingAdapter {
  calculate(points: GeoPoint[], profile?: RouteProfile): Promise<RouteCalculation>;
}
