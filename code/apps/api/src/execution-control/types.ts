import type { GeoPoint } from "../routing/types.ts";

export type ExecutionEventType =
  | "geofence_entered"
  | "geofence_exited"
  | "eta_updated"
  | "incident_created"
  | "incident_closed"
  | "missing_coordinates_detected";

export type ExecutionEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  vehicleId?: string;
  orderPointId?: string;
  telemetryPointId?: string;
  type: ExecutionEventType;
  message: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type ExecutionIncidentType = "route_deviation" | "long_stop" | "missing_coordinates" | "late_risk";

export type ExecutionIncident = {
  id: string;
  organizationId: string;
  orderId: string;
  vehicleId?: string;
  type: ExecutionIncidentType;
  severity: "low" | "medium" | "high";
  status: "open" | "closed";
  description: string;
  sourceTelemetryPointId?: string;
  details: Record<string, unknown>;
  openedAt: string;
  closedAt?: string;
  closedByUserId?: string;
  closeReason?: string;
};

export type EtaSnapshot = {
  id: string;
  organizationId: string;
  orderId: string;
  vehicleId?: string;
  telemetryPointId?: string;
  targetOrderPointId?: string;
  etaAt?: string;
  distanceKm?: number;
  durationMin?: number;
  plannedArrivalTo?: string;
  delayMin?: number;
  riskLevel: "on_time" | "at_risk" | "late" | "unknown";
  method: "straight_line_basic_v1";
  calculatedAt: string;
};

export type ExecutionControlThresholds = {
  geofenceGraceMeters?: number;
  routeDeviationMeters?: number;
  longStopMinutes?: number;
  longStopRadiusMeters?: number;
  staleAfterMinutes?: number;
  averageSpeedKmh?: number;
};

export type ExecutionEvaluationInput = {
  at?: string;
  from?: string;
  to?: string;
  thresholds?: ExecutionControlThresholds;
};

export type ExecutionEvaluationResult = {
  orderId: string;
  events: ExecutionEvent[];
  incidents: ExecutionIncident[];
  eta?: EtaSnapshot;
  trackPointsEvaluated: number;
};

export type RouteDistanceResult = {
  distanceMeters: number;
  closestPoint: GeoPoint;
};
