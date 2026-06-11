import type { OrderStatus } from "../../../../packages/shared/src/contracts.ts";

export type OrderPointType = "loading" | "unloading" | "intermediate" | "customs" | "border";

export type OrderPointStatus = "planned" | "arrived_auto" | "arrived_manual" | "started" | "finished" | "skipped" | "problem";

export type OrderCargo = {
  name: string;
  weightKg?: number;
  volumeM3?: number;
  places?: number;
  temperatureMode?: string;
  hazardClass?: string;
};

export type Order = {
  id: string;
  organizationId: string;
  number: string;
  source: "manual" | "erp" | "api" | "excel";
  status: OrderStatus;
  customerId?: string;
  carrierCounterpartyId?: string;
  responsibleUserId?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
  priceAmount?: number;
  priceCurrency: string;
  cargo?: OrderCargo;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  cancelledReason?: string;
  completedAt?: string;
};

export type OrderPoint = {
  id: string;
  organizationId: string;
  orderId: string;
  type: OrderPointType;
  sequence: number;
  addressText: string;
  addressId?: string;
  lat?: number;
  lon?: number;
  geocodeConfidence?: number;
  requiresGeocodeConfirmation?: boolean;
  plannedArrivalFrom?: string;
  plannedArrivalTo?: string;
  actualArrivalAt?: string;
  actualDepartureAt?: string;
  contactName?: string;
  contactPhone?: string;
  status: OrderPointStatus;
  createdAt: string;
  updatedAt: string;
};

export type OrderAssignment = {
  id: string;
  organizationId: string;
  orderId: string;
  vehicleId?: string;
  trailerId?: string;
  driverId?: string;
  status: "planned" | "confirmed" | "changed" | "completed";
  validFrom?: string;
  validTo?: string;
  warning?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type OrderHistoryEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  type: "created" | "updated" | "status_changed" | "assignment_created" | "point_created" | "point_updated" | "comment_created" | "copied";
  actorUserId: string;
  fromStatus?: OrderStatus;
  toStatus?: OrderStatus;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type OrderComment = {
  id: string;
  organizationId: string;
  orderId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
};

export type CreateOrderInput = {
  number?: string;
  source?: Order["source"];
  customerId?: string;
  carrierCounterpartyId?: string;
  responsibleUserId?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
  priceAmount?: number;
  priceCurrency?: string;
  cargo?: OrderCargo;
  points?: Array<Partial<OrderPoint> & { type: OrderPointType; addressText: string }>;
};

export type CreateAssignmentInput = {
  vehicleId?: string;
  trailerId?: string;
  driverId?: string;
  validFrom?: string;
  validTo?: string;
};

export type UpdateOrderPriceInput = {
  priceAmount: number;
  priceCurrency?: string;
  reason?: string;
};

export type OrderDetails = {
  order: Order;
  points: OrderPoint[];
  assignments: OrderAssignment[];
  comments: OrderComment[];
  history: OrderHistoryEvent[];
};
