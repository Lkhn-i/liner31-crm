import type { Actor, PublicUser } from "../core/types.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { createId, nowIso } from "../core/security.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import { loadsStore, type LoadsStore } from "../loads/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Counterparty, CounterpartyType } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { OrderDetails } from "../tms/types.ts";
import type {
  ClaimSubjectType,
  ClientRequest,
  CommercialClaim,
  CommercialClaimSeverity,
  CommercialClaimStatus,
  CommercialCrmCard,
  CommercialInteraction,
  CommercialOfficeWorkspace,
  CommercialPartyKind,
  CommercialReport,
  CommercialReportGroupBy,
  CommercialReportRow,
  CommercialTerms,
  ConvertClientRequestInput,
  CreateClientRequestInput,
  CreateCommercialCardInput,
  CreateCommercialClaimInput,
  CreateCommercialInteractionInput,
  InteractionSubjectType,
  UpdateCommercialCardInput,
  UpdateCommercialClaimInput
} from "./types.ts";

export class CommercialOfficeError extends Error {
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

type CommercialOfficeStoreOptions = {
  core?: CoreStore;
  masterData?: MasterDataStore;
  tms?: TmsStore;
  loads?: LoadsStore;
  execution?: ExecutionControlStore;
};

export class CommercialOfficeStore {
  cards = new Map<string, CommercialCrmCard>();
  requests = new Map<string, ClientRequest>();
  interactions = new Map<string, CommercialInteraction>();
  claims = new Map<string, CommercialClaim>();
  private requestSequence = 1;
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private loads: LoadsStore;
  private execution: ExecutionControlStore;

  constructor(options: CommercialOfficeStoreOptions = {}) {
    this.core = options.core ?? coreStore;
    this.masterData = options.masterData ?? masterDataStore;
    this.tms = options.tms ?? tmsStore;
    this.loads = options.loads ?? loadsStore;
    this.execution = options.execution ?? executionControlStore;
  }

  getWorkspace(actor: Actor): CommercialOfficeWorkspace {
    const cards = this.listCards(actor);
    const requests = this.listClientRequests(actor);
    const interactions = this.listInteractions(actor).slice(0, 12);
    const claims = this.listClaims(actor);
    const problemTrips = this.problemTrips(actor);
    const reportByMargin = this.buildCommercialReport(actor, "margin");
    return {
      metrics: {
        cards: cards.length,
        activeClients: cards.filter((card) => card.partyKind === "client" && card.status === "active").length,
        carriers: cards.filter((card) => card.partyKind === "carrier" || card.partyKind === "partner").length,
        openRequests: requests.filter((request) => request.status === "new" || request.status === "qualified").length,
        convertedRequests: requests.filter((request) => request.status === "converted").length,
        openClaims: claims.filter((claim) => claim.status === "open" || claim.status === "in_review").length,
        problemTrips: problemTrips.length,
        marginAmount: reportByMargin.totals.marginAmount,
        marginPercent: reportByMargin.totals.marginPercent
      },
      cards,
      requests: requests.slice(0, 20),
      interactions,
      claims: claims.slice(0, 20),
      problemTrips,
      reports: {
        byClient: this.buildCommercialReport(actor, "client"),
        byDirection: this.buildCommercialReport(actor, "direction"),
        byCarrier: this.buildCommercialReport(actor, "carrier"),
        byManager: this.buildCommercialReport(actor, "manager"),
        byMargin: reportByMargin
      }
    };
  }

  listCards(actor: Actor, filter: { partyKind?: CommercialPartyKind; status?: CommercialCrmCard["status"] } = {}) {
    return [...this.cards.values()]
      .filter((card) => card.organizationId === actor.organization.id)
      .filter((card) => !filter.partyKind || card.partyKind === filter.partyKind)
      .filter((card) => !filter.status || card.status === filter.status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  createCard(actor: Actor, input: CreateCommercialCardInput) {
    const partyKind = normalizePartyKind(input.partyKind);
    const counterparty = this.resolveCounterpartyForCard(actor, partyKind, input);
    const existing = this.findCardByCounterparty(actor, counterparty.id, partyKind);
    if (existing) {
      return this.updateCard(actor, existing.id, {
        managerUserId: input.managerUserId,
        status: input.status,
        tags: input.tags,
        terms: input.terms
      });
    }
    const at = nowIso();
    const card: CommercialCrmCard = {
      id: createId("crm"),
      organizationId: actor.organization.id,
      counterpartyId: counterparty.id,
      partyKind,
      managerUserId: input.managerUserId || actor.user.id,
      status: input.status ?? "active",
      tags: normalizeTags(input.tags),
      terms: normalizeTerms(input.terms),
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.cards.set(card.id, card);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "crm.card_created", "crm_card", card.id, {
      counterpartyId: card.counterpartyId,
      partyKind: card.partyKind
    });
    return clone(card);
  }

  updateCard(actor: Actor, cardId: string, patch: UpdateCommercialCardInput) {
    const card = this.requireCard(actor, cardId);
    if (patch.partyKind !== undefined) card.partyKind = normalizePartyKind(patch.partyKind);
    if (patch.managerUserId !== undefined) card.managerUserId = patch.managerUserId || undefined;
    if (patch.status !== undefined) card.status = normalizeCardStatus(patch.status);
    if (patch.tags !== undefined) card.tags = normalizeTags(patch.tags);
    if (patch.terms !== undefined) card.terms = normalizeTerms({ ...card.terms, ...patch.terms });
    card.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "crm.card_updated", "crm_card", card.id, {});
    return clone(card);
  }

  listClientRequests(actor: Actor, filter: { status?: ClientRequest["status"] } = {}) {
    return [...this.requests.values()]
      .filter((request) => request.organizationId === actor.organization.id)
      .filter((request) => !filter.status || request.status === filter.status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  createClientRequest(actor: Actor, input: CreateClientRequestInput) {
    const card = this.resolveRequestCard(actor, input);
    const customerCounterpartyId = input.customerCounterpartyId || card?.counterpartyId;
    const direction = normalizeDirection(input.direction);
    const price = roundMoneyOrUndefined(input.targetPriceAmount);
    const cost = roundMoneyOrUndefined(input.expectedCarrierCostAmount);
    const at = nowIso();
    const request: ClientRequest = {
      id: createId("pre"),
      organizationId: actor.organization.id,
      number: this.nextRequestNumber(),
      title: input.title?.trim() || `Запрос ${direction.from} - ${direction.to}`,
      source: input.source ?? "manager",
      status: "new",
      cardId: card?.id,
      customerCounterpartyId,
      cargoOwnerCounterpartyId: input.cargoOwnerCounterpartyId || customerCounterpartyId,
      managerUserId: input.managerUserId || card?.managerUserId || actor.user.id,
      direction,
      cargo: input.cargo ? clone(input.cargo) : undefined,
      targetPriceAmount: price,
      expectedCarrierCostAmount: cost,
      ...calculateMargin(price, cost),
      specialRequirements: normalizeTags(input.specialRequirements),
      notes: input.notes?.trim() || undefined,
      plannedStartAt: input.plannedStartAt,
      plannedEndAt: input.plannedEndAt,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.requests.set(request.id, request);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "crm.pre_order_created", "crm_pre_order", request.id, {});
    return clone(request);
  }

  convertClientRequest(actor: Actor, requestId: string, input: ConvertClientRequestInput = {}) {
    const request = this.requireClientRequest(actor, requestId);
    if (request.convertedOrderId) {
      throw new CommercialOfficeError("CRM_PRE_ORDER_ALREADY_CONVERTED", "Client request is already converted", 409, {
        convertedOrderId: request.convertedOrderId
      });
    }
    const created = this.tms.createOrder(actor, {
      number: input.number?.trim() || undefined,
      source: "manual",
      customerId: request.customerCounterpartyId,
      carrierCounterpartyId: input.carrierCounterpartyId,
      responsibleUserId: input.responsibleUserId || request.managerUserId || actor.user.id,
      plannedStartAt: request.plannedStartAt,
      plannedEndAt: request.plannedEndAt,
      priceAmount: request.targetPriceAmount,
      priceCurrency: "RUB",
      cargo: request.cargo,
      points: [
        { type: "loading", addressText: request.direction.from },
        { type: "unloading", addressText: request.direction.to }
      ]
    });
    const at = nowIso();
    request.status = "converted";
    request.convertedOrderId = created.order.id;
    request.convertedAt = at;
    request.updatedAt = at;
    request.notes = appendNote(request.notes, input.note);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "crm.pre_order_converted", "order", created.order.id, {
      clientRequestId: request.id
    });
    return {
      request: clone(request),
      order: created
    };
  }

  listInteractions(actor: Actor, filter: { cardId?: string; counterpartyId?: string; clientRequestId?: string; orderId?: string } = {}) {
    return [...this.interactions.values()]
      .filter((interaction) => interaction.organizationId === actor.organization.id)
      .filter((interaction) => !filter.cardId || interaction.cardId === filter.cardId)
      .filter((interaction) => !filter.counterpartyId || interaction.counterpartyId === filter.counterpartyId)
      .filter((interaction) => !filter.clientRequestId || interaction.clientRequestId === filter.clientRequestId)
      .filter((interaction) => !filter.orderId || interaction.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createInteraction(actor: Actor, input: CreateCommercialInteractionInput) {
    const summary = input.summary?.trim();
    if (!summary) throw new CommercialOfficeError("CRM_INTERACTION_SUMMARY_REQUIRED", "summary is required");
    const subjectType = normalizeInteractionSubjectType(input.subjectType);
    this.assertInteractionRefs(actor, input);
    const card = input.cardId ? this.requireCard(actor, input.cardId) : undefined;
    const at = nowIso();
    const interaction: CommercialInteraction = {
      id: createId("int"),
      organizationId: actor.organization.id,
      subjectType,
      cardId: input.cardId,
      counterpartyId: input.counterpartyId || card?.counterpartyId,
      clientRequestId: input.clientRequestId,
      orderId: input.orderId,
      loadOrderId: input.loadOrderId,
      channel: input.channel ?? "call",
      direction: input.direction ?? "inbound",
      summary,
      outcome: input.outcome?.trim() || undefined,
      nextActionAt: input.nextActionAt,
      createdByUserId: actor.user.id,
      createdAt: at
    };
    this.interactions.set(interaction.id, interaction);
    return clone(interaction);
  }

  listClaims(actor: Actor, filter: { status?: CommercialClaimStatus; orderId?: string; counterpartyId?: string } = {}) {
    return [...this.claims.values()]
      .filter((claim) => claim.organizationId === actor.organization.id)
      .filter((claim) => !filter.status || claim.status === filter.status)
      .filter((claim) => !filter.orderId || claim.orderId === filter.orderId)
      .filter((claim) => !filter.counterpartyId || claim.counterpartyId === filter.counterpartyId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  createClaim(actor: Actor, input: CreateCommercialClaimInput) {
    const title = input.title?.trim();
    const description = input.description?.trim();
    if (!title) throw new CommercialOfficeError("CRM_CLAIM_TITLE_REQUIRED", "title is required");
    if (!description) throw new CommercialOfficeError("CRM_CLAIM_DESCRIPTION_REQUIRED", "description is required");
    const card = input.cardId ? this.requireCard(actor, input.cardId) : undefined;
    this.assertClaimRefs(actor, input);
    const at = nowIso();
    const claim: CommercialClaim = {
      id: createId("clm"),
      organizationId: actor.organization.id,
      subjectType: normalizeClaimSubjectType(input.subjectType),
      cardId: input.cardId,
      counterpartyId: input.counterpartyId || card?.counterpartyId,
      orderId: input.orderId,
      loadOrderId: input.loadOrderId,
      title,
      description,
      severity: normalizeSeverity(input.severity ?? "medium"),
      status: "open",
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.claims.set(claim.id, claim);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "crm.claim_created", "crm_claim", claim.id, {
      subjectType: claim.subjectType,
      orderId: claim.orderId,
      counterpartyId: claim.counterpartyId
    });
    return clone(claim);
  }

  updateClaim(actor: Actor, claimId: string, input: UpdateCommercialClaimInput) {
    const claim = this.requireClaim(actor, claimId);
    if (input.status !== undefined) claim.status = normalizeClaimStatus(input.status);
    if (input.resolution !== undefined) claim.resolution = input.resolution.trim() || undefined;
    if (claim.status === "resolved" || claim.status === "rejected") claim.resolvedAt = claim.resolvedAt ?? nowIso();
    claim.updatedAt = nowIso();
    return clone(claim);
  }

  buildCommercialReport(actor: Actor, groupBy: CommercialReportGroupBy): CommercialReport {
    const rowsByKey = new Map<string, CommercialReportRow>();
    const counterparties = new Map(this.masterData.listCounterparties(actor, true).map((item) => [item.id, item]));
    const users = new Map(this.core.listUsers(actor).map((user) => [user.id, user]));
    for (const request of this.listClientRequests(actor)) {
      const { key, label } = this.reportGroupForRequest(groupBy, request, counterparties, users);
      const current = rowsByKey.get(key) ?? emptyReportRow(key, label);
      current.requestsCount += 1;
      current.convertedCount += request.status === "converted" ? 1 : 0;
      current.revenueAmount = roundMoney(current.revenueAmount + (request.targetPriceAmount ?? 0));
      current.expectedCostAmount = roundMoney(current.expectedCostAmount + (request.expectedCarrierCostAmount ?? 0));
      current.marginAmount = roundMoney(current.marginAmount + (request.marginAmount ?? 0));
      current.openClaims += this.claimsForRequest(actor, request).filter((claim) => claim.status === "open" || claim.status === "in_review").length;
      rowsByKey.set(key, updateMarginPercent(current));
    }
    for (const order of this.tms.listOrders(actor)) {
      const details = this.tms.getOrder(actor, order.id);
      if (!details) continue;
      const { key, label } = this.reportGroupForOrder(groupBy, details, counterparties, users);
      const current = rowsByKey.get(key) ?? emptyReportRow(key, label);
      current.ordersCount += 1;
      current.revenueAmount = roundMoney(current.revenueAmount + (order.priceAmount ?? 0));
      current.openClaims += this.listClaims(actor, { orderId: order.id }).filter((claim) => claim.status === "open" || claim.status === "in_review").length;
      rowsByKey.set(key, updateMarginPercent(current));
    }
    const rows = [...rowsByKey.values()]
      .map(updateMarginPercent)
      .sort((a, b) => b.marginAmount - a.marginAmount || a.label.localeCompare(b.label, "ru"));
    return {
      type: "commercial",
      groupBy,
      generatedAt: nowIso(),
      rows,
      totals: updateMarginPercent(rows.reduce((total, row) => ({
        ...total,
        requestsCount: total.requestsCount + row.requestsCount,
        convertedCount: total.convertedCount + row.convertedCount,
        ordersCount: total.ordersCount + row.ordersCount,
        revenueAmount: roundMoney(total.revenueAmount + row.revenueAmount),
        expectedCostAmount: roundMoney(total.expectedCostAmount + row.expectedCostAmount),
        marginAmount: roundMoney(total.marginAmount + row.marginAmount),
        openClaims: total.openClaims + row.openClaims
      }), emptyReportRow("total", "Итого")))
    };
  }

  private resolveCounterpartyForCard(actor: Actor, partyKind: CommercialPartyKind, input: CreateCommercialCardInput) {
    if (input.counterpartyId) {
      const counterparty = this.masterData.getCounterparty(actor, input.counterpartyId, true);
      if (!counterparty) throw new CommercialOfficeError("CRM_COUNTERPARTY_NOT_FOUND", "Counterparty not found", 404);
      return counterparty;
    }
    const name = input.counterpartyName?.trim();
    if (!name) throw new CommercialOfficeError("CRM_COUNTERPARTY_REQUIRED", "counterpartyId or counterpartyName is required");
    const existing = this.masterData.listCounterparties(actor, true).find((counterparty) =>
      normalizeText(counterparty.name) === normalizeText(name) &&
      counterparty.type === counterpartyTypeForPartyKind(partyKind) &&
      counterparty.status !== "archived"
    );
    if (existing) return existing;
    return this.masterData.createCounterparty(actor, {
      name,
      type: counterpartyTypeForPartyKind(partyKind),
      inn: input.counterpartyInn?.trim() || undefined,
      contactName: input.contactName?.trim() || undefined,
      contactPhone: input.contactPhone?.trim() || undefined
    });
  }

  private resolveRequestCard(actor: Actor, input: CreateClientRequestInput) {
    if (input.cardId) return this.requireCard(actor, input.cardId);
    if (input.customerCounterpartyId) return this.findCardByCounterparty(actor, input.customerCounterpartyId, "client") ?? undefined;
    if (!input.customerName?.trim()) return undefined;
    return this.createCard(actor, {
      counterpartyName: input.customerName,
      counterpartyInn: input.customerInn,
      partyKind: "client",
      managerUserId: input.managerUserId || actor.user.id
    });
  }

  private findCardByCounterparty(actor: Actor, counterpartyId: string, partyKind?: CommercialPartyKind) {
    return [...this.cards.values()].find((card) =>
      card.organizationId === actor.organization.id &&
      card.counterpartyId === counterpartyId &&
      (!partyKind || card.partyKind === partyKind)
    );
  }

  private requireCard(actor: Actor, cardId: string) {
    const card = this.cards.get(cardId);
    if (!card || card.organizationId !== actor.organization.id) {
      throw new CommercialOfficeError("CRM_CARD_NOT_FOUND", "CRM card not found", 404);
    }
    return card;
  }

  private requireClientRequest(actor: Actor, requestId: string) {
    const request = this.requests.get(requestId);
    if (!request || request.organizationId !== actor.organization.id) {
      throw new CommercialOfficeError("CRM_PRE_ORDER_NOT_FOUND", "Client request not found", 404);
    }
    return request;
  }

  private requireClaim(actor: Actor, claimId: string) {
    const claim = this.claims.get(claimId);
    if (!claim || claim.organizationId !== actor.organization.id) {
      throw new CommercialOfficeError("CRM_CLAIM_NOT_FOUND", "Claim not found", 404);
    }
    return claim;
  }

  private assertInteractionRefs(actor: Actor, input: CreateCommercialInteractionInput) {
    if (input.counterpartyId && !this.masterData.getCounterparty(actor, input.counterpartyId, true)) {
      throw new CommercialOfficeError("CRM_COUNTERPARTY_NOT_FOUND", "Counterparty not found", 404);
    }
    if (input.clientRequestId) this.requireClientRequest(actor, input.clientRequestId);
    if (input.orderId && !this.tms.getOrder(actor, input.orderId)) {
      throw new CommercialOfficeError("CRM_ORDER_NOT_FOUND", "Order not found", 404);
    }
    if (input.loadOrderId) this.loads.getOrder(actor, input.loadOrderId);
  }

  private assertClaimRefs(actor: Actor, input: CreateCommercialClaimInput) {
    if (input.counterpartyId && !this.masterData.getCounterparty(actor, input.counterpartyId, true)) {
      throw new CommercialOfficeError("CRM_COUNTERPARTY_NOT_FOUND", "Counterparty not found", 404);
    }
    if (input.orderId && !this.tms.getOrder(actor, input.orderId)) {
      throw new CommercialOfficeError("CRM_ORDER_NOT_FOUND", "Order not found", 404);
    }
    if (input.loadOrderId) this.loads.getOrder(actor, input.loadOrderId);
  }

  private problemTrips(actor: Actor) {
    const byOrder = new Map<string, { orderId: string; orderNumber: string; customerName: string; openIncidents: number; managerUserId?: string }>();
    const counterparties = new Map(this.masterData.listCounterparties(actor, true).map((item) => [item.id, item]));
    for (const incident of this.execution.listIncidents(actor, { status: "open" })) {
      const details = this.tms.getOrder(actor, incident.orderId);
      if (!details) continue;
      const current = byOrder.get(details.order.id) ?? {
        orderId: details.order.id,
        orderNumber: details.order.number,
        customerName: counterparties.get(details.order.customerId ?? "")?.name ?? "Без клиента",
        openIncidents: 0,
        managerUserId: details.order.responsibleUserId
      };
      current.openIncidents += 1;
      byOrder.set(details.order.id, current);
    }
    return [...byOrder.values()].sort((a, b) => b.openIncidents - a.openIncidents || a.orderNumber.localeCompare(b.orderNumber));
  }

  private claimsForRequest(actor: Actor, request: ClientRequest) {
    return this.listClaims(actor)
      .filter((claim) =>
        (request.customerCounterpartyId && claim.counterpartyId === request.customerCounterpartyId) ||
        (request.convertedOrderId && claim.orderId === request.convertedOrderId)
      );
  }

  private reportGroupForRequest(
    groupBy: CommercialReportGroupBy,
    request: ClientRequest,
    counterparties: Map<string, Counterparty>,
    users: Map<string, PublicUser>
  ) {
    if (groupBy === "client") {
      const counterparty = counterparties.get(request.customerCounterpartyId ?? "");
      return { key: request.customerCounterpartyId ?? "unknown", label: counterparty?.name ?? "Без клиента" };
    }
    if (groupBy === "direction") return { key: `${request.direction.from} -> ${request.direction.to}`, label: `${request.direction.from} -> ${request.direction.to}` };
    if (groupBy === "manager") return { key: request.managerUserId || "unknown", label: userName(users.get(request.managerUserId)) };
    if (groupBy === "margin") return marginBucket(request.marginPercent);
    return { key: "carrier_unknown", label: "Перевозчик не выбран" };
  }

  private reportGroupForOrder(
    groupBy: CommercialReportGroupBy,
    details: OrderDetails,
    counterparties: Map<string, Counterparty>,
    users: Map<string, PublicUser>
  ) {
    const order = details.order;
    if (groupBy === "client") return { key: order.customerId ?? "unknown", label: counterparties.get(order.customerId ?? "")?.name ?? "Без клиента" };
    if (groupBy === "carrier") return { key: order.carrierCounterpartyId ?? "unknown", label: counterparties.get(order.carrierCounterpartyId ?? "")?.name ?? "Без перевозчика" };
    if (groupBy === "manager") return { key: order.responsibleUserId ?? "unknown", label: userName(users.get(order.responsibleUserId ?? "")) };
    if (groupBy === "direction") {
      const loading = details.points.find((point) => point.type === "loading")?.addressText ?? "—";
      const unloading = details.points.find((point) => point.type === "unloading")?.addressText ?? "—";
      return { key: `${loading} -> ${unloading}`, label: `${loading} -> ${unloading}` };
    }
    return marginBucket(undefined);
  }

  private nextRequestNumber() {
    return `PRE-${String(this.requestSequence++).padStart(6, "0")}`;
  }
}

function normalizeTerms(input: Partial<CommercialTerms> = {}): CommercialTerms {
  return {
    agreementNumber: input.agreementNumber?.trim() || undefined,
    agreementStatus: input.agreementStatus ?? "draft",
    rateBasis: input.rateBasis ?? "spot",
    rateAmount: roundMoneyOrUndefined(input.rateAmount),
    rateCurrency: normalizeCurrency(input.rateCurrency ?? "RUB"),
    paymentTerms: input.paymentTerms?.trim() || undefined,
    paymentDelayDays: asOptionalCount(input.paymentDelayDays),
    specialRequirements: normalizeTags(input.specialRequirements),
    marginTargetPercent: roundMoneyOrUndefined(input.marginTargetPercent)
  };
}

function normalizePartyKind(value: CommercialPartyKind): CommercialPartyKind {
  const allowed: CommercialPartyKind[] = ["client", "cargo_owner", "carrier", "partner"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_PARTY_KIND_INVALID", "Invalid partyKind");
  return value;
}

function normalizeCardStatus(value: CommercialCrmCard["status"]) {
  const allowed: CommercialCrmCard["status"][] = ["active", "watch", "blocked", "archived"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_CARD_STATUS_INVALID", "Invalid card status");
  return value;
}

function normalizeDirection(value: Partial<{ from: string; to: string }> = {}) {
  const from = value.from?.trim();
  const to = value.to?.trim();
  if (!from || !to) throw new CommercialOfficeError("CRM_PRE_ORDER_DIRECTION_REQUIRED", "direction.from and direction.to are required");
  return { from, to };
}

function normalizeInteractionSubjectType(value: InteractionSubjectType) {
  const allowed: InteractionSubjectType[] = ["client", "cargo_owner", "carrier", "partner", "pre_order", "order", "load_order"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_INTERACTION_SUBJECT_INVALID", "Invalid interaction subjectType");
  return value;
}

function normalizeClaimSubjectType(value: ClaimSubjectType) {
  const allowed: ClaimSubjectType[] = ["client", "cargo_owner", "carrier", "partner", "order", "load_order"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_CLAIM_SUBJECT_INVALID", "Invalid claim subjectType");
  return value;
}

function normalizeClaimStatus(value: CommercialClaimStatus) {
  const allowed: CommercialClaimStatus[] = ["open", "in_review", "resolved", "rejected"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_CLAIM_STATUS_INVALID", "Invalid claim status");
  return value;
}

function normalizeSeverity(value: CommercialClaimSeverity) {
  const allowed: CommercialClaimSeverity[] = ["low", "medium", "high"];
  if (!allowed.includes(value)) throw new CommercialOfficeError("CRM_CLAIM_SEVERITY_INVALID", "Invalid claim severity");
  return value;
}

function counterpartyTypeForPartyKind(kind: CommercialPartyKind): CounterpartyType {
  if (kind === "carrier" || kind === "partner") return "carrier";
  if (kind === "cargo_owner") return "shipper";
  return "customer";
}

function normalizeTags(values?: string[]) {
  return Array.from(new Set((values ?? []).map((value) => value.trim()).filter(Boolean)));
}

function normalizeCurrency(value: string) {
  const normalized = value.trim().toUpperCase();
  if (!normalized) throw new CommercialOfficeError("CRM_CURRENCY_REQUIRED", "currency is required");
  return normalized;
}

function asOptionalCount(value?: number) {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value) || value < 0) throw new CommercialOfficeError("CRM_COUNT_INVALID", "Count value must be non-negative");
  return Math.floor(value);
}

function calculateMargin(revenue?: number, cost?: number) {
  const marginAmount = revenue === undefined || cost === undefined ? undefined : roundMoney(revenue - cost);
  const marginPercent = marginAmount === undefined || !revenue ? undefined : roundMoney((marginAmount / revenue) * 100);
  return { marginAmount, marginPercent };
}

function emptyReportRow(key: string, label: string): CommercialReportRow {
  return {
    key,
    label,
    requestsCount: 0,
    convertedCount: 0,
    ordersCount: 0,
    revenueAmount: 0,
    expectedCostAmount: 0,
    marginAmount: 0,
    marginPercent: 0,
    openClaims: 0
  };
}

function updateMarginPercent<T extends { revenueAmount: number; marginAmount: number; marginPercent: number }>(row: T): T {
  row.marginPercent = row.revenueAmount ? roundMoney((row.marginAmount / row.revenueAmount) * 100) : 0;
  return row;
}

function marginBucket(value?: number) {
  if (value === undefined) return { key: "unknown", label: "Маржа не рассчитана" };
  if (value < 8) return { key: "low", label: "Маржа ниже 8%" };
  if (value < 15) return { key: "target", label: "Маржа 8-15%" };
  return { key: "high", label: "Маржа выше 15%" };
}

function userName(user?: PublicUser) {
  return user?.fullName ?? "Без менеджера";
}

function appendNote(current?: string, next?: string) {
  const cleanNext = next?.trim();
  if (!cleanNext) return current;
  return [current, cleanNext].filter(Boolean).join("\n");
}

function normalizeText(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function roundMoneyOrUndefined(value?: number) {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(Number(value))) throw new CommercialOfficeError("CRM_AMOUNT_INVALID", "Amount must be a number");
  return roundMoney(Number(value));
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const commercialOfficeStore = new CommercialOfficeStore();
