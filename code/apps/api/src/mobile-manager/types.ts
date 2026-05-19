import type { Organization, PublicUser } from "../core/types.ts";
import type { EtaSnapshot, ExecutionIncident } from "../execution-control/types.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import type { Order } from "../tms/types.ts";

export type MobileManagerLoginInput = {
  email?: string;
  password?: string;
  deviceId?: string;
  deviceLabel?: string;
};

export type MobileManagerLoginResult = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: PublicUser;
  organization: Organization;
  permissions: string[];
  clientType: "mobile_manager";
  deviceId: string;
};

export type MobileManagerKpi = {
  activeOrders: number;
  delayedTrips: number;
  openIncidents: number;
  revenueAmount: number;
  marginAmount: number;
  receivableAmount: number;
  completedOrders: number;
};

export type MobileManagerFleetActivity = {
  totalVehicles: number;
  connectedVehicles: number;
  mobileFallbackVehicles: number;
  offlineVehicles: number;
  activeTrips: number;
};

export type MobileManagerCriticalTrip = {
  order: Order;
  driver?: Driver;
  vehicle?: Vehicle;
  latestEta?: EtaSnapshot;
  openIncidents: ExecutionIncident[];
  receivableAmount: number;
  marginAmount: number;
};

export type MobileManagerWorkspace = {
  generatedAt: string;
  kpi: MobileManagerKpi;
  fleet: MobileManagerFleetActivity;
  weeklySummary: string;
  criticalTrips: MobileManagerCriticalTrip[];
};

