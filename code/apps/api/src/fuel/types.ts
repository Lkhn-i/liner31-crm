import type { GeoPoint } from "../routing/types.ts";

export type FuelType = "diesel" | "gasoline_92" | "gasoline_95" | "gas" | "adblue";

export type FuelStation = {
  id: string;
  organizationId: string;
  name: string;
  network?: string;
  addressText: string;
  lat: number;
  lon: number;
  status: "active" | "inactive" | "archived";
  amenities: string[];
  createdAt: string;
  updatedAt: string;
};

export type FuelPrice = {
  id: string;
  organizationId: string;
  stationId: string;
  fuelType: FuelType;
  pricePerLiter: number;
  currency: string;
  discountPercent: number;
  validFrom: string;
  validTo?: string;
  createdAt: string;
};

export type FuelCard = {
  id: string;
  organizationId: string;
  cardNumber: string;
  provider: string;
  vehicleId?: string;
  driverId?: string;
  status: "active" | "blocked" | "archived";
  transactionLimitAmount?: number;
  dailyLimitLiters?: number;
  monthlyLimitAmount?: number;
  createdAt: string;
  updatedAt: string;
};

export type FuelPolicy = {
  id: string;
  organizationId: string;
  name: string;
  vehicleId?: string;
  fuelType: FuelType;
  consumptionLPer100Km: number;
  reserveLiters: number;
  minRefuelLiters: number;
  maxRefuelLiters: number;
  maxPricePerLiter?: number;
  preferredStationIds: string[];
  status: "active" | "inactive" | "archived";
  createdAt: string;
  updatedAt: string;
};

export type FuelPlanStatus = "planned" | "replanned" | "in_progress" | "completed" | "cancelled";
export type FuelFactSource = "manual" | "fuel_card" | "sensor";

export type FuelPlanStop = {
  id: string;
  stationId: string;
  stationName: string;
  sequence: number;
  priceId: string;
  basePricePerLiter: number;
  discountPercent: number;
  plannedLiters: number;
  plannedPricePerLiter: number;
  plannedAmount: number;
  distanceFromStartKm: number;
  reason: string;
  status: "planned" | "completed" | "skipped";
};

export type FuelPlan = {
  id: string;
  organizationId: string;
  orderId: string;
  routeVersionId: string;
  vehicleId?: string;
  policyId?: string;
  status: FuelPlanStatus;
  routeDistanceKm: number;
  routeDurationMin: number;
  consumptionLPer100Km: number;
  startFuelLiters: number;
  reserveLiters: number;
  expectedFuelLiters: number;
  plannedFuelLiters: number;
  plannedAmount: number;
  actualFuelLiters: number;
  actualAmount: number;
  currency: string;
  stops: FuelPlanStop[];
  warnings: string[];
  revision: number;
  routeGeometry: GeoPoint[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type ActualRefuel = {
  id: string;
  organizationId: string;
  planId: string;
  orderId: string;
  vehicleId?: string;
  stationId?: string;
  fuelCardId?: string;
  financeExpenseId?: string;
  liters: number;
  pricePerLiter: number;
  amount: number;
  odometerKm?: number;
  capturedAt: string;
  source: FuelFactSource;
  sourceTrust: number;
  createdByUserId: string;
  createdAt: string;
};

export type FuelLimitEvent = {
  id: string;
  organizationId: string;
  type: "policy_limit_exceeded" | "card_limit_exceeded" | "plan_fact_deviation" | "near_station_push";
  severity: "info" | "warning" | "critical";
  planId?: string;
  orderId?: string;
  vehicleId?: string;
  fuelCardId?: string;
  stationId?: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type FuelSensorSnapshot = {
  id: string;
  organizationId: string;
  vehicleId: string;
  orderId?: string;
  fuelLevelLiters: number;
  sourcePointId?: string;
  capturedAt: string;
  createdAt: string;
};

export type FuelReport = {
  period: {
    from?: string;
    to?: string;
  };
  totals: {
    plans: number;
    plannedLiters: number;
    actualLiters: number;
    trustedActualLiters: number;
    plannedAmount: number;
    actualAmount: number;
    deviationLiters: number;
    deviationAmount: number;
    averageSourceTrust: number;
    limitEvents: number;
    currency: string;
  };
  rows: Array<{
    planId: string;
    orderId: string;
    vehicleId?: string;
    status: FuelPlanStatus;
    plannedLiters: number;
    actualLiters: number;
    trustedActualLiters: number;
    plannedAmount: number;
    actualAmount: number;
    deviationLiters: number;
    deviationAmount: number;
    averageSourceTrust: number;
    limitEvents: number;
    currency: string;
  }>;
};

export type CreateFuelStationInput = {
  name?: string;
  network?: string;
  addressText?: string;
  lat?: number;
  lon?: number;
  amenities?: string[];
};

export type UpdateFuelStationInput = {
  name?: string;
  network?: string;
  addressText?: string;
  lat?: number;
  lon?: number;
  status?: FuelStation["status"];
  amenities?: string[];
};

export type CreateFuelPriceInput = {
  fuelType?: FuelType;
  pricePerLiter?: number;
  currency?: string;
  discountPercent?: number;
  validFrom?: string;
  validTo?: string;
};

export type CreateFuelCardInput = {
  cardNumber?: string;
  provider?: string;
  vehicleId?: string;
  driverId?: string;
  transactionLimitAmount?: number;
  dailyLimitLiters?: number;
  monthlyLimitAmount?: number;
};

export type UpdateFuelCardInput = {
  provider?: string;
  vehicleId?: string | null;
  driverId?: string | null;
  status?: FuelCard["status"];
  transactionLimitAmount?: number | null;
  dailyLimitLiters?: number | null;
  monthlyLimitAmount?: number | null;
};

export type CreateFuelPolicyInput = {
  name?: string;
  vehicleId?: string;
  fuelType?: FuelType;
  consumptionLPer100Km?: number;
  reserveLiters?: number;
  minRefuelLiters?: number;
  maxRefuelLiters?: number;
  maxPricePerLiter?: number;
  preferredStationIds?: string[];
};

export type UpdateFuelPolicyInput = {
  name?: string;
  vehicleId?: string | null;
  fuelType?: FuelType;
  consumptionLPer100Km?: number;
  reserveLiters?: number;
  minRefuelLiters?: number;
  maxRefuelLiters?: number;
  maxPricePerLiter?: number | null;
  preferredStationIds?: string[];
  status?: FuelPolicy["status"];
};

export type PlanFuelInput = {
  vehicleId?: string;
  policyId?: string;
  startFuelLiters?: number;
  consumptionLPer100Km?: number;
  reserveLiters?: number;
  maxRefuelLiters?: number;
};

export type RecordActualRefuelInput = {
  stationId?: string;
  fuelCardId?: string;
  liters?: number;
  pricePerLiter?: number;
  amount?: number;
  odometerKm?: number;
  capturedAt?: string;
  source?: FuelFactSource;
  sourceTrust?: number;
};

export type ListActualRefuelsInput = {
  planId?: string;
  orderId?: string;
  vehicleId?: string;
  source?: FuelFactSource;
};

export type SyncFuelSensorInput = {
  orderId?: string;
  from?: string;
  to?: string;
};

export type NearbyStationCheckInput = {
  lat?: number;
  lon?: number;
  radiusKm?: number;
};
