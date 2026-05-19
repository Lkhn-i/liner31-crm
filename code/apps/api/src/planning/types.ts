import type { Vehicle } from "../master-data/types.ts";
import type { OrderStatus } from "../../../../packages/shared/src/contracts.ts";

export type PlanningAvailabilityStatus =
  | "free"
  | "available_until"
  | "busy"
  | "maintenance"
  | "service_window"
  | "inactive"
  | "blocked";

export type PlanningServiceWindowStatus = "planned" | "active" | "completed" | "cancelled";

export type PlanningShiftHandoverStatus = "planned" | "completed" | "cancelled";

export type PlanningRecommendationStatus = "open" | "accepted" | "rejected" | "expired";

export type PlanningBoardQuery = {
  from?: string;
  to?: string;
  city?: string;
};

export type PlanningOrderSummary = {
  orderId: string;
  number: string;
  status: OrderStatus;
  plannedStartAt?: string;
  plannedEndAt?: string;
  loadingCity?: string;
  unloadingCity?: string;
};

export type PlanningArrivalForecast = {
  city?: string;
  etaAt?: string;
  source: "eta" | "planned_end" | "last_unloading" | "unknown";
  orderId?: string;
};

export type PlanningServiceWindow = {
  id: string;
  organizationId: string;
  vehicleId: string;
  type: "repair" | "maintenance" | "inspection" | "wash" | "other";
  city?: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  status: PlanningServiceWindowStatus;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  completionReason?: string;
  cancelledAt?: string;
  cancelReason?: string;
};

export type PlanningShiftHandover = {
  id: string;
  organizationId: string;
  fromUserId: string;
  toUserId: string;
  vehicleId?: string;
  city?: string;
  startsAt: string;
  endsAt: string;
  notes?: string;
  status: PlanningShiftHandoverStatus;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
};

export type PlanningVehicleComment = {
  id: string;
  organizationId: string;
  vehicleId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
};

export type PlanningVehicleBoardRow = {
  vehicle: Vehicle;
  availabilityStatus: PlanningAvailabilityStatus;
  availabilityCity?: string;
  availableFrom?: string;
  availableUntil?: string;
  blockers: string[];
  currentOrder?: PlanningOrderSummary;
  nextOrder?: PlanningOrderSummary;
  arrivalForecast: PlanningArrivalForecast;
  serviceWindow?: PlanningServiceWindow;
  shiftHandovers: PlanningShiftHandover[];
  commentsCount: number;
  openRecommendationCount: number;
};

export type PlanningCityBoard = {
  city: string;
  freeVehicles: number;
  busyVehicles: number;
  blockedVehicles: number;
  rows: PlanningVehicleBoardRow[];
};

export type PlanningBoardEventType =
  | "board_rebuilt"
  | "vehicle_comment_created"
  | "service_window_created"
  | "service_window_completed"
  | "service_window_cancelled"
  | "shift_handover_created"
  | "shift_handover_completed"
  | "shift_handover_cancelled"
  | "recommendations_generated"
  | "recommendation_accepted"
  | "recommendation_rejected";

export type PlanningBoardEvent = {
  id: string;
  organizationId: string;
  revision: number;
  type: PlanningBoardEventType;
  message: string;
  payload: Record<string, unknown>;
  createdByUserId: string;
  createdAt: string;
};

export type PlanningBoardSnapshot = {
  revision: number;
  generatedAt: string;
  from: string;
  to: string;
  city?: string;
  rows: PlanningVehicleBoardRow[];
  cities: PlanningCityBoard[];
};

export type PlanningRecommendation = {
  id: string;
  organizationId: string;
  vehicleId: string;
  orderId: string;
  status: PlanningRecommendationStatus;
  score: number;
  reasons: string[];
  loadingCity?: string;
  vehicleCity?: string;
  source: "initial_v1";
  assignmentId?: string;
  decisionReason?: string;
  decidedByUserId?: string;
  decidedAt?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateServiceWindowInput = {
  vehicleId?: string;
  type?: PlanningServiceWindow["type"];
  city?: string;
  startsAt?: string;
  endsAt?: string;
  reason?: string;
};

export type CreateShiftHandoverInput = {
  fromUserId?: string;
  toUserId?: string;
  vehicleId?: string;
  city?: string;
  startsAt?: string;
  endsAt?: string;
  notes?: string;
};

export type AddVehicleCommentInput = {
  body?: string;
};

export type GenerateRecommendationsInput = PlanningBoardQuery & {
  limit?: number;
};

export type DecideRecommendationInput = {
  reason?: string;
};
