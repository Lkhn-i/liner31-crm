import { nowIso } from "../core/security.ts";
import type { Actor } from "../core/types.ts";
import { documentsStore, type DocumentsStore } from "../documents/store.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import { financeStore, type FinanceStore } from "../finance/store.ts";
import { loadsStore, type LoadsStore } from "../loads/store.ts";
import type { LoadOrder, PartnerOrganization } from "../loads/types.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { CarrierQualityScoreSnapshot, Counterparty } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { Order } from "../tms/types.ts";
import type { CarrierProfile } from "./types.ts";

export class CarriersError extends Error {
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

type CarriersStoreOptions = {
  masterData?: MasterDataStore;
  loads?: LoadsStore;
  tms?: TmsStore;
  documents?: DocumentsStore;
  finance?: FinanceStore;
  execution?: ExecutionControlStore;
};

export class CarriersStore {
  private masterData: MasterDataStore;
  private loads: LoadsStore;
  private tms: TmsStore;
  private documents: DocumentsStore;
  private finance: FinanceStore;
  private execution: ExecutionControlStore;

  constructor(options: CarriersStoreOptions = {}) {
    this.masterData = options.masterData ?? masterDataStore;
    this.loads = options.loads ?? loadsStore;
    this.tms = options.tms ?? tmsStore;
    this.documents = options.documents ?? documentsStore;
    this.finance = options.finance ?? financeStore;
    this.execution = options.execution ?? executionControlStore;
  }

  getProfile(actor: Actor, counterpartyId: string): CarrierProfile {
    const counterparty = this.requireCarrier(actor, counterpartyId);
    const partnerOrganizations = this.listCarrierPartners(actor, counterparty.id);
    const loadOrders = this.listCarrierLoadOrders(actor, partnerOrganizations);
    const orders = this.tms.listOrdersByCarrier(actor, counterparty.id);
    const documents = orders.flatMap((order) => this.documents.listOrderDocuments(actor, order.id));
    const payments = orders.flatMap((order) => this.finance.getOrderFinance(actor, order.id).payments);
    const incidents = orders.flatMap((order) => this.execution.listIncidents(actor, { orderId: order.id }));
    const blockReasons = counterparty.carrierProfile?.blockReasons ?? [];
    const quality = calculateCarrierQuality(counterparty, {
      partnerOrganizations,
      loadOrders,
      orders,
      documentsCount: documents.length,
      paymentsCount: payments.length,
      incidentsCount: incidents.length,
      openIncidentsCount: incidents.filter((incident) => incident.status === "open").length,
      activeBlockReasonsCount: blockReasons.filter((reason) => !reason.resolvedAt).length
    });

    return {
      counterparty,
      history: this.masterData.listCounterpartyHistory(actor, counterparty.id),
      blockReasons,
      correctionRules: counterparty.carrierProfile?.correctionRules ?? [],
      partnerOrganizations,
      loadOrders,
      orders,
      documents,
      payments,
      incidents,
      quality
    };
  }

  recalculateQuality(actor: Actor, counterpartyId: string) {
    const profile = this.getProfile(actor, counterpartyId);
    const quality = this.masterData.setCarrierQualityScore(actor, counterpartyId, profile.quality);
    return {
      ...profile,
      counterparty: this.requireCarrier(actor, counterpartyId),
      history: this.masterData.listCounterpartyHistory(actor, counterpartyId),
      quality
    };
  }

  private requireCarrier(actor: Actor, counterpartyId: string) {
    const counterparty = this.masterData.getCounterparty(actor, counterpartyId, true);
    if (!counterparty) throw new CarriersError("CARRIER_NOT_FOUND", "Carrier counterparty not found", 404);
    if (counterparty.type !== "carrier") throw new CarriersError("COUNTERPARTY_NOT_CARRIER", "Counterparty is not a carrier", 409);
    return counterparty;
  }

  private listCarrierPartners(actor: Actor, counterpartyId: string) {
    return this.loads.listPartnerOrganizations(actor)
      .filter((partner) => partner.counterpartyId === counterpartyId);
  }

  private listCarrierLoadOrders(actor: Actor, partners: PartnerOrganization[]) {
    const partnerIds = new Set(partners.map((partner) => partner.id));
    if (partnerIds.size === 0) return [];

    const responses = this.loads.listResponses(actor);
    return this.loads.listOrders(actor)
      .filter((order) =>
        Boolean(order.selectedPartnerOrganizationId && partnerIds.has(order.selectedPartnerOrganizationId)) ||
        responses.some((response) => response.orderId === order.id && response.partnerOrganizationId && partnerIds.has(response.partnerOrganizationId))
      );
  }
}

function calculateCarrierQuality(
  counterparty: Counterparty,
  context: {
    partnerOrganizations: PartnerOrganization[];
    loadOrders: LoadOrder[];
    orders: Order[];
    documentsCount: number;
    paymentsCount: number;
    incidentsCount: number;
    openIncidentsCount: number;
    activeBlockReasonsCount: number;
  }
): CarrierQualityScoreSnapshot {
  const completedOrders = context.orders.filter((order) => order.status === "completed").length;
  const cancelledOrders = context.orders.filter((order) => order.status === "cancelled").length;
  const activeOrders = context.orders.length - completedOrders - cancelledOrders;
  const completedTrips = context.partnerOrganizations.reduce((sum, partner) => sum + partner.completedTrips, 0);
  const delayedTrips = context.partnerOrganizations.reduce((sum, partner) => sum + partner.delayedTrips, 0);
  const ratedPartners = context.partnerOrganizations.filter((partner) => Number.isFinite(partner.rating));
  const averageRating = ratedPartners.length
    ? ratedPartners.reduce((sum, partner) => sum + partner.rating, 0) / ratedPartners.length
    : 0;
  const tripBase = completedTrips + delayedTrips;
  const delayRate = tripBase > 0 ? delayedTrips / tripBase : 0;
  const completionRate = context.orders.length > 0 ? completedOrders / context.orders.length : 0;

  let score = 70;
  if (averageRating > 0) score += (averageRating - 3.5) * 8;
  score += completionRate * 12;
  score -= delayRate * 30;
  score -= context.openIncidentsCount * 10;
  score -= Math.max(0, context.incidentsCount - context.openIncidentsCount) * 2;
  score -= cancelledOrders * 4;
  score += Math.min(context.paymentsCount, 3);
  if (context.activeBlockReasonsCount > 0 || counterparty.status === "blocked") score = Math.min(score, 20);
  score = Math.max(0, Math.min(100, Math.round(score)));

  const reasons = [
    context.activeBlockReasonsCount > 0 ? `Активных блокировок: ${context.activeBlockReasonsCount}` : "Активных блокировок нет",
    averageRating > 0 ? `Средний рейтинг партнера ${averageRating.toFixed(1)}` : "Рейтинг партнера не накоплен",
    `Завершено рейсов TMS: ${completedOrders}`,
    `Открытых инцидентов: ${context.openIncidentsCount}`,
    `Доля задержек: ${Math.round(delayRate * 100)}%`
  ];

  return {
    score,
    grade: context.activeBlockReasonsCount > 0 || counterparty.status === "blocked"
      ? "BLOCKED"
      : score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D",
    calculatedAt: nowIso(),
    reasons,
    metrics: {
      partnerProfiles: context.partnerOrganizations.length,
      loadOrders: context.loadOrders.length,
      orders: context.orders.length,
      activeOrders,
      completedOrders,
      cancelledOrders,
      documents: context.documentsCount,
      payments: context.paymentsCount,
      incidents: context.incidentsCount,
      openIncidents: context.openIncidentsCount,
      activeBlockReasons: context.activeBlockReasonsCount,
      averageRating: Number(averageRating.toFixed(2)),
      completedTrips,
      delayedTrips,
      delayRate: Number(delayRate.toFixed(4)),
      completionRate: Number(completionRate.toFixed(4))
    }
  };
}

export const carriersStore = new CarriersStore();
