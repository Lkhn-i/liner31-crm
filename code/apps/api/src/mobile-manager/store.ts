import { communicationsStore, type CommunicationsStore } from "../communications/store.ts";
import { canUseMobileBundle } from "../core/mobile-access.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import type { Actor } from "../core/types.ts";
import { nowIso } from "../core/security.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import { financeStore, type FinanceStore } from "../finance/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import { trackingStore, type TrackingStore } from "../tracking/store.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type {
  MobileManagerCriticalTrip,
  MobileManagerFleetActivity,
  MobileManagerKpi,
  MobileManagerLoginInput,
  MobileManagerLoginResult,
  MobileManagerWorkspace
} from "./types.ts";

export class MobileManagerError extends Error {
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

export class MobileManagerStore {
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private tracking: TrackingStore;
  private execution: ExecutionControlStore;
  private finance: FinanceStore;
  private communications: CommunicationsStore;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    tracking: TrackingStore = trackingStore,
    execution: ExecutionControlStore = executionControlStore,
    finance: FinanceStore = financeStore,
    communications: CommunicationsStore = communicationsStore
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.tracking = tracking;
    this.execution = execution;
    this.finance = finance;
    this.communications = communications;
  }

  login(input: MobileManagerLoginInput): MobileManagerLoginResult {
    const email = input.email?.trim();
    const password = input.password?.trim();
    if (!email || !password) throw new MobileManagerError("AUTH_REQUIRED", "Укажите логин и пароль.", 400);
    const user = this.core.verifyUserCredentials(email, password);
    if (!user) throw new MobileManagerError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    if (!canUseMobileBundle(user.roleCodes, "manager")) {
      throw new MobileManagerError("MOBILE_MANAGER_ROLE_REQUIRED", "Only manager roles can sign in to mobile manager app", 403);
    }
    const result = this.core.loginScoped(email, password, {
      clientType: "mobile_manager",
      deviceId: input.deviceId?.trim() || `mobile-manager-${email.toLowerCase()}`,
      deviceLabel: input.deviceLabel,
      mobileRoleBundle: "manager"
    });
    if (!result) throw new MobileManagerError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    const actor = this.core.getActor(result.accessToken);
    if (!actor) throw new MobileManagerError("AUTH_FAILED", "Session was not created", 401);
    return {
      ...result,
      clientType: "mobile_manager",
      deviceId: actor.session.deviceId ?? `mobile-manager-${result.user.id}`
    };
  }

  getWorkspace(actor: Actor): MobileManagerWorkspace {
    this.assertAccess(actor);
    const activeOrders = this.tms.listOrders(actor).filter((order) => !["completed", "cancelled"].includes(order.status));
    const completedOrders = this.tms.listOrders(actor).filter((order) => order.status === "completed");
    const openIncidents = this.execution.listIncidents(actor, { status: "open" });
    const finance = this.finance.exportFinancialData(actor);
    const criticalTrips = activeOrders
      .map((order) => this.buildCriticalTrip(actor, order.id))
      .filter((trip) => trip.openIncidents.length > 0 || (trip.latestEta && trip.latestEta.riskLevel !== "on_time"))
      .sort((left, right) => right.openIncidents.length - left.openIncidents.length || right.receivableAmount - left.receivableAmount)
      .slice(0, 8);
    const delayedTrips = criticalTrips.filter((trip) => trip.latestEta && trip.latestEta.riskLevel !== "on_time").length;

    const kpi: MobileManagerKpi = {
      activeOrders: activeOrders.length,
      delayedTrips,
      openIncidents: openIncidents.length,
      revenueAmount: finance.totals.priceAmount,
      marginAmount: finance.totals.marginAmount,
      receivableAmount: finance.totals.receivableAmount,
      completedOrders: completedOrders.length
    };
    const fleet = this.buildFleetActivity(actor, activeOrders.length);
    const latestDigest = this.communications.listDigestRuns(actor).at(0);
    const weeklySummary = latestDigest?.summary ?? this.buildWeeklySummary(kpi, fleet);

    return {
      generatedAt: nowIso(),
      kpi,
      fleet,
      weeklySummary,
      criticalTrips
    };
  }

  private assertAccess(actor: Actor) {
    if (!canUseMobileBundle(actor.user.roleCodes, "manager")) {
      throw new MobileManagerError("MOBILE_MANAGER_ROLE_REQUIRED", "Mobile manager access is not allowed for this user", 403);
    }
  }

  private buildCriticalTrip(actor: Actor, orderId: string): MobileManagerCriticalTrip {
    const details = this.tms.getOrder(actor, orderId);
    if (!details) throw new MobileManagerError("ORDER_NOT_FOUND", "Order not found", 404);
    const drivers = this.masterData.listDrivers(actor, true);
    const vehicles = this.masterData.listVehicles(actor, true);
    const assignment = details.assignments.find((item) => item.driverId || item.vehicleId);
    const driver = assignment?.driverId ? drivers.find((candidate) => candidate.id === assignment.driverId) : undefined;
    const vehicle = assignment?.vehicleId ? vehicles.find((candidate) => candidate.id === assignment.vehicleId) : undefined;
    const summary = this.execution.getOrderSummary(actor, orderId);
    const finance = this.finance.getOrderFinance(actor, orderId);

    return {
      order: clone(details.order),
      driver: driver ? clone(driver) : undefined,
      vehicle: vehicle ? clone(vehicle) : undefined,
      latestEta: summary.latestEta ? clone(summary.latestEta) : undefined,
      openIncidents: summary.openIncidents.map(clone),
      receivableAmount: finance.receivableAmount,
      marginAmount: finance.marginAmount
    };
  }

  private buildFleetActivity(actor: Actor, activeTrips: number): MobileManagerFleetActivity {
    const vehicles = this.masterData.listVehicles(actor, true);
    let connectedVehicles = 0;
    let mobileFallbackVehicles = 0;
    let offlineVehicles = 0;
    for (const vehicle of vehicles) {
      const status = this.tracking.getVehicleConnectionStatus(actor, vehicle.id);
      if (status.status === "connected") connectedVehicles += 1;
      if (status.status === "mobile_fallback") mobileFallbackVehicles += 1;
      if (status.status === "offline" || status.status === "degraded" || status.status === "not_configured") offlineVehicles += 1;
    }
    return {
      totalVehicles: vehicles.length,
      connectedVehicles,
      mobileFallbackVehicles,
      offlineVehicles,
      activeTrips
    };
  }

  private buildWeeklySummary(kpi: MobileManagerKpi, fleet: MobileManagerFleetActivity) {
    return [
      `Active trips ${kpi.activeOrders}, delayed ${kpi.delayedTrips}, open incidents ${kpi.openIncidents}.`,
      `Revenue snapshot ${kpi.revenueAmount} RUB, margin ${kpi.marginAmount} RUB, receivables ${kpi.receivableAmount} RUB.`,
      `Fleet total ${fleet.totalVehicles}, connected ${fleet.connectedVehicles}, mobile fallback ${fleet.mobileFallbackVehicles}, offline ${fleet.offlineVehicles}.`
    ].join(" ");
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const mobileManagerStore = new MobileManagerStore();
