import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { CreateOrderInput, OrderDetails } from "../tms/types.ts";
import type {
  AvailableTransportOffer,
  CarrierResponse,
  CreateAvailableTransportOfferInput,
  CreateCarrierResponseInput,
  CreateLoadOrderInput,
  CreatePartnerOrganizationInput,
  CreateSelectionPlanInput,
  ConvertLoadOrderInput,
  ForwardingSelectionCandidate,
  ForwardingSelectionPlan,
  LoadOrder,
  LoadOrderDetails,
  LoadOrderPoint,
  PartnerOrganization,
  SelectResponseInput,
  SelectSelectionCandidateInput,
  WatchedLoadOrder,
  WatchedLoadOrderSummary,
  WatchLoadOrderInput
} from "./types.ts";

export class LoadsError extends Error {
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

export class LoadsStore {
  orders = new Map<string, LoadOrder>();
  points = new Map<string, LoadOrderPoint>();
  partnerOrganizations = new Map<string, PartnerOrganization>();
  transportOffers = new Map<string, AvailableTransportOffer>();
  responses = new Map<string, CarrierResponse>();
  watches = new Map<string, WatchedLoadOrder>();
  selectionPlans = new Map<string, ForwardingSelectionPlan>();
  orderSequence = 1;

  private masterData: MasterDataStore;
  private tms: TmsStore;

  constructor(masterData: MasterDataStore = masterDataStore, tms: TmsStore = tmsStore) {
    this.masterData = masterData;
    this.tms = tms;
  }

  listOrders(actor: Actor, filter: { status?: LoadOrder["status"] } = {}) {
    return [...this.orders.values()]
      .filter((order) => order.organizationId === actor.organization.id)
      .filter((order) => !filter.status || order.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  getOrder(actor: Actor, orderId: string): LoadOrderDetails {
    const order = this.requireOrder(actor, orderId);
    return {
      order: clone(order),
      points: this.listPoints(actor, orderId),
      responses: this.listResponses(actor, { orderId }),
      watches: this.listOrderWatches(actor, orderId),
      selectionPlans: this.listSelectionPlans(actor, { orderId })
    };
  }

  createOrder(actor: Actor, input: CreateLoadOrderInput) {
    const title = input.title?.trim();
    if (!title) throw new LoadsError("LOAD_ORDER_TITLE_REQUIRED", "title is required");
    const priceMode = input.priceMode ?? "fixed";
    const pointsInput = input.points ?? [];
    if (pointsInput.length < 2) throw new LoadsError("LOAD_ORDER_POINTS_REQUIRED", "At least loading and unloading points are required");
    if (!pointsInput.some((point) => point.type === "loading")) {
      throw new LoadsError("LOAD_ORDER_LOADING_POINT_REQUIRED", "At least one loading point is required");
    }
    if (!pointsInput.some((point) => point.type === "unloading")) {
      throw new LoadsError("LOAD_ORDER_UNLOADING_POINT_REQUIRED", "At least one unloading point is required");
    }
    if (input.cargoOwnerId) this.assertCargoOwnerCounterparty(actor, input.cargoOwnerId);
    const currency = normalizeCurrency(input.priceCurrency ?? "RUB");
    const at = nowIso();
    const order: LoadOrder = {
      id: createId("lod"),
      organizationId: actor.organization.id,
      number: input.number?.trim() || this.nextNumber(),
      source: input.source ?? "manual",
      title,
      status: "searching_transport",
      contour: input.contour ?? "private_network",
      priceMode,
      cargoOwnerId: input.cargoOwnerId,
      cargoOwnerName: input.cargoOwnerName?.trim() || this.lookupCargoOwnerName(actor, input.cargoOwnerId),
      priceAmount: roundMoneyOrUndefined(input.priceAmount),
      priceCurrency: currency,
      auctionStepAmount: roundMoneyOrUndefined(input.auctionStepAmount),
      availableFrom: input.availableFrom,
      availableTo: input.availableTo,
      contactMasked: input.contactMasked?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      cargo: input.cargo ? clone(input.cargo) : undefined,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.assertUniqueNumber(actor, order.number);
    if (order.priceMode === "auction" && !order.auctionStepAmount) {
      order.auctionStepAmount = roundMoney(order.priceAmount ? Math.max(order.priceAmount * 0.01, 500) : 500);
    }
    this.orders.set(order.id, order);
    pointsInput.forEach((point, index) => {
      const item: LoadOrderPoint = {
        id: createId("lop"),
        organizationId: actor.organization.id,
        orderId: order.id,
        type: point.type,
        sequence: index + 1,
        addressText: point.addressText,
        plannedArrivalFrom: point.plannedArrivalFrom,
        plannedArrivalTo: point.plannedArrivalTo,
        contactName: point.contactName?.trim() || undefined,
        contactPhone: point.contactPhone?.trim() || undefined,
        createdAt: at,
        updatedAt: at
      };
      this.points.set(item.id, item);
    });
    return this.getOrder(actor, order.id);
  }

  listPoints(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.points.values()]
      .filter((point) => point.organizationId === actor.organization.id && point.orderId === orderId)
      .sort((a, b) => a.sequence - b.sequence)
      .map(clone);
  }

  listPartnerOrganizations(actor: Actor) {
    return [...this.partnerOrganizations.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  createPartnerOrganization(actor: Actor, input: CreatePartnerOrganizationInput) {
    const linkedCounterparty = this.resolveCarrierCounterpartyForPartner(actor, input);
    const existing = linkedCounterparty ? this.findPartnerByCounterparty(actor, linkedCounterparty.id) : null;
    if (existing) {
      const at = nowIso();
      existing.name = linkedCounterparty.name;
      existing.contour = input.contour ?? existing.contour;
      existing.status = input.status ?? existing.status;
      existing.contactName = input.contactName?.trim() || linkedCounterparty.contactName || existing.contactName;
      existing.contactPhoneMasked = input.contactPhoneMasked?.trim() || maskPhone(linkedCounterparty.contactPhone) || existing.contactPhoneMasked;
      existing.inviteEmail = input.inviteEmail?.trim() || existing.inviteEmail;
      existing.rating = input.rating === undefined ? existing.rating : clampRating(input.rating);
      existing.completedTrips = input.completedTrips === undefined ? existing.completedTrips : asCount(input.completedTrips);
      existing.delayedTrips = input.delayedTrips === undefined ? existing.delayedTrips : asCount(input.delayedTrips);
      existing.updatedAt = at;
      return clone(existing);
    }
    const name = linkedCounterparty?.name || input.name?.trim();
    if (!name) throw new LoadsError("PARTNER_NAME_REQUIRED", "name is required");
    const at = nowIso();
    const partner: PartnerOrganization = {
      id: createId("lpt"),
      organizationId: actor.organization.id,
      counterpartyId: linkedCounterparty?.id,
      name,
      contour: input.contour ?? "private_network",
      status: input.status ?? "active",
      contactName: input.contactName?.trim() || linkedCounterparty?.contactName,
      contactPhoneMasked: input.contactPhoneMasked?.trim() || maskPhone(linkedCounterparty?.contactPhone),
      inviteEmail: input.inviteEmail?.trim() || undefined,
      rating: clampRating(input.rating),
      completedTrips: asCount(input.completedTrips),
      delayedTrips: asCount(input.delayedTrips),
      createdAt: at,
      updatedAt: at
    };
    this.partnerOrganizations.set(partner.id, partner);
    return clone(partner);
  }

  listTransportOffers(actor: Actor, filter: { status?: AvailableTransportOffer["status"] } = {}) {
    return [...this.transportOffers.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .filter((item) => !filter.status || item.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createTransportOffer(actor: Actor, input: CreateAvailableTransportOfferInput) {
    const partner = input.partnerOrganizationId ? this.requirePartner(actor, input.partnerOrganizationId) : null;
    if (partner) this.assertPartnerSelectable(actor, partner);
    if (!input.vehiclePlateNumber?.trim() && !input.driverName?.trim() && !partner) {
      throw new LoadsError("TRANSPORT_OFFER_EMPTY", "Transport offer must include partner organization, vehicle or driver");
    }
    const at = nowIso();
    const offer: AvailableTransportOffer = {
      id: createId("lof"),
      organizationId: actor.organization.id,
      partnerOrganizationId: partner?.id,
      vehiclePlateNumber: input.vehiclePlateNumber?.trim() || undefined,
      trailerPlateNumber: input.trailerPlateNumber?.trim() || undefined,
      driverName: input.driverName?.trim() || undefined,
      loadingCity: input.loadingCity?.trim() || undefined,
      unloadingCity: input.unloadingCity?.trim() || undefined,
      availableFrom: input.availableFrom,
      availableTo: input.availableTo,
      capacityKg: asPositiveNumber(input.capacityKg),
      askAmount: roundMoneyOrUndefined(input.askAmount),
      currency: normalizeCurrency(input.currency ?? "RUB"),
      trackingAvailable: Boolean(input.trackingAvailable),
      status: "available",
      notes: input.notes?.trim() || undefined,
      createdAt: at,
      updatedAt: at
    };
    this.transportOffers.set(offer.id, offer);
    return clone(offer);
  }

  listResponses(actor: Actor, filter: { orderId?: string } = {}) {
    return [...this.responses.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .filter((item) => !filter.orderId || item.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createResponse(actor: Actor, orderId: string, input: CreateCarrierResponseInput) {
    const order = this.requireOrder(actor, orderId);
    const partner = input.partnerOrganizationId ? this.requirePartner(actor, input.partnerOrganizationId) : null;
    if (partner) this.assertPartnerSelectable(actor, partner);
    const offer = input.availableTransportOfferId ? this.requireTransportOffer(actor, input.availableTransportOfferId) : null;
    const priceAmount = roundMoney(assertPositiveAmount(input.priceAmount, "priceAmount"));
    const carrierName = partner?.name || input.carrierName?.trim() || offerDriverLabel(offer);
    if (!carrierName) throw new LoadsError("LOAD_RESPONSE_CARRIER_REQUIRED", "carrierName is required");
    const at = nowIso();
    const response: CarrierResponse = {
      id: createId("lrs"),
      organizationId: actor.organization.id,
      orderId: order.id,
      partnerOrganizationId: partner?.id,
      availableTransportOfferId: offer?.id,
      carrierName,
      kind: input.kind ?? defaultResponseKind(order.priceMode),
      status: "new",
      priceAmount,
      currency: normalizeCurrency(input.currency ?? order.priceCurrency),
      trackingAvailable: input.trackingAvailable ?? offer?.trackingAvailable ?? false,
      validUntil: input.validUntil,
      message: input.message?.trim() || undefined,
      createdAt: at,
      updatedAt: at
    };
    this.responses.set(response.id, response);
    if (offer) {
      offer.status = "reserved";
      offer.updatedAt = at;
    }
    if (order.status === "searching_transport" || order.status === "draft") {
      order.status = "responses_received";
      order.updatedAt = at;
    }
    return clone(response);
  }

  selectResponse(actor: Actor, orderId: string, responseId: string, input: SelectResponseInput = {}) {
    const order = this.requireOrder(actor, orderId);
    const response = this.requireResponse(actor, responseId);
    if (response.orderId !== order.id) throw new LoadsError("LOAD_RESPONSE_ORDER_MISMATCH", "Response does not belong to this load order", 409);
    const selectedPartner = response.partnerOrganizationId ? this.requirePartner(actor, response.partnerOrganizationId) : null;
    if (selectedPartner) this.assertPartnerSelectable(actor, selectedPartner);
    const at = nowIso();
    for (const item of this.responses.values()) {
      if (item.organizationId !== actor.organization.id || item.orderId !== order.id || item.id === response.id) continue;
      if (item.status !== "withdrawn") {
        item.status = "rejected";
        item.updatedAt = at;
      }
    }
    response.status = "winner";
    response.updatedAt = at;
    order.selectedResponseId = response.id;
    order.selectedPartnerOrganizationId = response.partnerOrganizationId;
    order.selectedOfferId = response.availableTransportOfferId;
    order.status = "carrier_selected";
    order.notes = appendNote(order.notes, input.note);
    order.updatedAt = at;
    const offer = response.availableTransportOfferId ? this.transportOffers.get(response.availableTransportOfferId) : null;
    if (offer) {
      offer.status = "assigned";
      offer.updatedAt = at;
    }
    return this.getOrder(actor, order.id);
  }

  watchOrder(actor: Actor, orderId: string, input: WatchLoadOrderInput = {}) {
    const order = this.requireOrder(actor, orderId);
    const existing = [...this.watches.values()].find((item) => item.organizationId === actor.organization.id && item.orderId === order.id && item.userId === actor.user.id);
    if (existing) {
      if (input.note !== undefined) existing.note = input.note.trim() || undefined;
      return clone(existing);
    }
    const watch: WatchedLoadOrder = {
      id: createId("lwt"),
      organizationId: actor.organization.id,
      orderId: order.id,
      userId: actor.user.id,
      note: input.note?.trim() || undefined,
      createdAt: nowIso()
    };
    this.watches.set(watch.id, watch);
    return clone(watch);
  }

  listWatchedOrders(actor: Actor) {
    return [...this.watches.values()]
      .filter((watch) => watch.organizationId === actor.organization.id && watch.userId === actor.user.id)
      .map((watch) => {
        const order = this.orders.get(watch.orderId);
        return order ? { watch: clone(watch), order: clone(order) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.watch.createdAt.localeCompare(a.watch.createdAt)) as WatchedLoadOrderSummary[];
  }

  listOrderWatches(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.watches.values()]
      .filter((watch) => watch.organizationId === actor.organization.id && watch.orderId === orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listSelectionPlans(actor: Actor, filter: { orderId?: string } = {}) {
    return [...this.selectionPlans.values()]
      .filter((plan) => plan.organizationId === actor.organization.id)
      .filter((plan) => !filter.orderId || plan.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createSelectionPlan(actor: Actor, orderId: string, input: CreateSelectionPlanInput = {}) {
    const order = this.requireOrder(actor, orderId);
    const candidates = this.buildCandidates(actor, order);
    if (!candidates.length) {
      throw new LoadsError("SELECTION_PLAN_CANDIDATES_EMPTY", "No carrier responses or transport offers available for selection");
    }
    const at = nowIso();
    const plan: ForwardingSelectionPlan = {
      id: createId("lsp"),
      organizationId: actor.organization.id,
      orderId: order.id,
      status: "draft",
      hiredAmount: candidates[0].priceAmount,
      currency: candidates[0].currency,
      notes: input.notes?.trim() || undefined,
      candidates,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.selectionPlans.set(plan.id, plan);
    return clone(plan);
  }

  selectPlanCandidate(actor: Actor, planId: string, input: SelectSelectionCandidateInput) {
    const plan = this.requireSelectionPlan(actor, planId);
    const order = this.requireOrder(actor, plan.orderId);
    const candidateId = input.candidateId?.trim();
    if (!candidateId) throw new LoadsError("SELECTION_CANDIDATE_REQUIRED", "candidateId is required");
    const candidateType = input.candidateType;
    const candidate = plan.candidates.find((item) => item.candidateId === candidateId && (!candidateType || item.candidateType === candidateType));
    if (!candidate) throw new LoadsError("SELECTION_CANDIDATE_NOT_FOUND", "Selection candidate not found", 404);
    const selectedPartner = candidate.partnerOrganizationId ? this.requirePartner(actor, candidate.partnerOrganizationId) : null;
    if (selectedPartner) this.assertPartnerSelectable(actor, selectedPartner);
    plan.selectedCandidateId = candidate.candidateId;
    plan.selectedCandidateType = candidate.candidateType;
    plan.selectedPartnerOrganizationId = candidate.partnerOrganizationId;
    plan.hiredAmount = candidate.priceAmount;
    plan.currency = candidate.currency;
    plan.notes = appendNote(plan.notes, input.note);
    plan.status = "selected";
    plan.updatedAt = nowIso();
    order.selectedPartnerOrganizationId = candidate.partnerOrganizationId;
    order.status = "carrier_selected";
    if (candidate.candidateType === "response") {
      order.selectedResponseId = candidate.candidateId;
      const response = this.responses.get(candidate.candidateId);
      if (response) {
        this.selectResponse(actor, order.id, response.id);
      }
    } else {
      order.selectedOfferId = candidate.candidateId;
      order.updatedAt = nowIso();
      const offer = this.transportOffers.get(candidate.candidateId);
      if (offer) {
        offer.status = "assigned";
        offer.updatedAt = nowIso();
      }
    }
    return clone(plan);
  }

  convertOrder(actor: Actor, orderId: string, input: ConvertLoadOrderInput = {}) {
    const order = this.requireOrder(actor, orderId);
    if (order.convertedOrderId) {
      throw new LoadsError("LOAD_ORDER_ALREADY_CONVERTED", "Load order is already converted", 409, {
        convertedOrderId: order.convertedOrderId
      });
    }
    const selectedPlan = this.listSelectionPlans(actor, { orderId }).find((item) => item.status === "selected") ?? null;
    if (!order.selectedResponseId && !order.selectedOfferId && !selectedPlan) {
      throw new LoadsError("LOAD_ORDER_SELECTION_REQUIRED", "Select a carrier response or transport offer before conversion");
    }
    const carrierCounterpartyId = this.resolveSelectedCarrierCounterpartyId(actor, order, selectedPlan);
    const internalInput: CreateOrderInput = {
      number: input.number?.trim() || undefined,
      source: "api",
      customerId: order.cargoOwnerId,
      carrierCounterpartyId,
      responsibleUserId: input.responsibleUserId || actor.user.id,
      plannedStartAt: order.availableFrom,
      plannedEndAt: order.availableTo,
      priceAmount: selectedPlan?.hiredAmount ?? winningAmount(this, order),
      priceCurrency: selectedPlan?.currency ?? order.priceCurrency,
      cargo: order.cargo ? clone(order.cargo) : undefined,
      points: this.listPoints(actor, order.id).map((point) => ({
        type: point.type,
        addressText: point.addressText,
        plannedArrivalFrom: point.plannedArrivalFrom,
        plannedArrivalTo: point.plannedArrivalTo,
        contactName: point.contactName,
        contactPhone: point.contactPhone
      }))
    };
    const created = this.tms.createOrder(actor, internalInput);
    const at = nowIso();
    order.convertedOrderId = created.order.id;
    order.status = "converted";
    order.notes = appendNote(order.notes, input.note);
    order.updatedAt = at;
    if (selectedPlan) {
      const plan = this.selectionPlans.get(selectedPlan.id);
      if (plan) {
        plan.status = "converted";
        plan.internalOrderId = created.order.id;
        plan.convertedAt = at;
        plan.updatedAt = at;
      }
    }
    return {
      order: this.getOrder(actor, order.id),
      internalOrder: created
    };
  }

  private buildCandidates(actor: Actor, order: LoadOrder): ForwardingSelectionCandidate[] {
    const loadingCity = cityFromAddress(this.listPoints(actor, order.id).find((point) => point.type === "loading")?.addressText);
    const unloadingCity = cityFromAddress(this.listPoints(actor, order.id).find((point) => point.type === "unloading")?.addressText);
    const responseCandidates = this.listResponses(actor, { orderId: order.id }).map((response) => {
      const partner = response.partnerOrganizationId ? this.partnerOrganizations.get(response.partnerOrganizationId) : null;
      const rating = partner?.rating ?? 3.5;
      const reasons = [
        `Ставка ${formatAmount(response.priceAmount, response.currency)}`,
        partner ? `Рейтинг партнера ${rating.toFixed(1)}` : "Внешний отклик без профиля"
      ];
      if (response.trackingAvailable) reasons.push("Есть GPS-доступ для заказчика");
      return {
        candidateId: response.id,
        candidateType: "response",
        partnerOrganizationId: partner?.id,
        partnerName: partner?.name || response.carrierName,
        priceAmount: response.priceAmount,
        currency: response.currency,
        rating,
        trackingAvailable: response.trackingAvailable,
        transportLabel: transportLabelFromResponse(response),
        score: scoreCandidate(order.priceAmount, response.priceAmount, rating, response.trackingAvailable),
        reasons
      } as ForwardingSelectionCandidate;
    });
    const offerCandidates = this.listTransportOffers(actor, { status: "available" })
      .filter((offer) => !loadingCity || !offer.loadingCity || normalizeText(offer.loadingCity) === loadingCity)
      .filter((offer) => !unloadingCity || !offer.unloadingCity || normalizeText(offer.unloadingCity) === unloadingCity)
      .map((offer) => {
        const partner = offer.partnerOrganizationId ? this.partnerOrganizations.get(offer.partnerOrganizationId) : null;
        const rating = partner?.rating ?? 3;
        const reasons = [
          partner ? `Партнер ${partner.name}` : "Свободный транспорт без партнера",
          offer.askAmount ? `Ожидаемая ставка ${formatAmount(offer.askAmount, offer.currency)}` : "Цена уточняется"
        ];
        if (offer.trackingAvailable) reasons.push("Есть трекинг");
        return {
          candidateId: offer.id,
          candidateType: "offer",
          partnerOrganizationId: partner?.id,
          partnerName: partner?.name || "Открытый контур",
          priceAmount: offer.askAmount,
          currency: offer.currency,
          rating,
          trackingAvailable: offer.trackingAvailable,
          transportLabel: transportLabelFromOffer(offer),
          score: scoreCandidate(order.priceAmount, offer.askAmount, rating, offer.trackingAvailable),
          reasons
        } as ForwardingSelectionCandidate;
      });
    return [...responseCandidates, ...offerCandidates].sort((a, b) => b.score - a.score || (a.priceAmount ?? Number.MAX_SAFE_INTEGER) - (b.priceAmount ?? Number.MAX_SAFE_INTEGER));
  }

  private lookupCargoOwnerName(actor: Actor, cargoOwnerId?: string) {
    if (!cargoOwnerId) return undefined;
    return this.masterData.listCounterparties(actor, true).find((item) => item.id === cargoOwnerId)?.name;
  }

  private assertCargoOwnerCounterparty(actor: Actor, counterpartyId: string) {
    const counterparty = this.masterData.getCounterparty(actor, counterpartyId, true);
    if (!counterparty) throw new LoadsError("LOAD_CARGO_OWNER_NOT_FOUND", "Cargo owner counterparty not found", 404);
    if (counterparty.status === "archived") throw new LoadsError("LOAD_CARGO_OWNER_ARCHIVED", "Archived counterparty cannot own load order", 409);
    if (counterparty.type === "carrier") throw new LoadsError("LOAD_CARGO_OWNER_TYPE_INVALID", "Cargo owner cannot be a carrier-only counterparty", 409);
  }

  private resolveCarrierCounterpartyForPartner(actor: Actor, input: CreatePartnerOrganizationInput) {
    if (input.counterpartyId) {
      const counterparty = this.masterData.getCounterparty(actor, input.counterpartyId, true);
      if (!counterparty) throw new LoadsError("PARTNER_COUNTERPARTY_NOT_FOUND", "Counterparty for partner organization not found", 404);
      if (counterparty.status === "archived") throw new LoadsError("PARTNER_COUNTERPARTY_ARCHIVED", "Archived carrier counterparty cannot be linked", 409);
      if (counterparty.type !== "carrier") throw new LoadsError("PARTNER_COUNTERPARTY_TYPE_INVALID", "Partner counterparty must have carrier type", 409);
      return counterparty;
    }

    const name = input.name?.trim();
    if (!name) return null;
    const existing = this.masterData.listCounterparties(actor, true).find((counterparty) =>
      counterparty.type === "carrier" &&
      counterparty.status !== "archived" &&
      normalizeText(counterparty.name) === normalizeText(name)
    );
    if (existing) return existing;
    return this.masterData.createCounterparty(actor, {
      name,
      type: "carrier",
      contactName: input.contactName?.trim() || undefined
    });
  }

  private findPartnerByCounterparty(actor: Actor, counterpartyId: string) {
    return [...this.partnerOrganizations.values()].find((partner) =>
      partner.organizationId === actor.organization.id &&
      partner.counterpartyId === counterpartyId
    );
  }

  private assertPartnerSelectable(actor: Actor, partner: PartnerOrganization) {
    if (partner.status === "blocked") throw new LoadsError("PARTNER_BLOCKED", "Partner organization is blocked", 409);
    if (!partner.counterpartyId) return;
    const counterparty = this.masterData.getCounterparty(actor, partner.counterpartyId, true);
    if (!counterparty) throw new LoadsError("PARTNER_COUNTERPARTY_NOT_FOUND", "Carrier counterparty not found", 404);
    if (counterparty.status === "archived") throw new LoadsError("PARTNER_COUNTERPARTY_ARCHIVED", "Archived carrier cannot be selected", 409);
    if (counterparty.status === "blocked" || this.masterData.listActiveCarrierBlockReasons(actor, counterparty.id).length > 0) {
      throw new LoadsError("PARTNER_CARRIER_BLOCKED", "Carrier is blocked and cannot be selected", 409);
    }
  }

  private resolveSelectedCarrierCounterpartyId(actor: Actor, order: LoadOrder, selectedPlan: ForwardingSelectionPlan | null) {
    const partnerId = selectedPlan?.selectedPartnerOrganizationId ?? order.selectedPartnerOrganizationId ?? this.resolveSelectedPartnerId(order);
    if (!partnerId) return undefined;
    const partner = this.requirePartner(actor, partnerId);
    this.assertPartnerSelectable(actor, partner);
    return partner.counterpartyId;
  }

  private resolveSelectedPartnerId(order: LoadOrder) {
    if (order.selectedResponseId) {
      const response = this.responses.get(order.selectedResponseId);
      if (response?.partnerOrganizationId) return response.partnerOrganizationId;
    }
    if (order.selectedOfferId) {
      const offer = this.transportOffers.get(order.selectedOfferId);
      if (offer?.partnerOrganizationId) return offer.partnerOrganizationId;
    }
    return undefined;
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.orders.get(orderId);
    if (!order || order.organizationId !== actor.organization.id) {
      throw new LoadsError("LOAD_ORDER_NOT_FOUND", "Load order not found", 404);
    }
    return order;
  }

  private requirePartner(actor: Actor, partnerId: string) {
    const partner = this.partnerOrganizations.get(partnerId);
    if (!partner || partner.organizationId !== actor.organization.id) {
      throw new LoadsError("PARTNER_NOT_FOUND", "Partner organization not found", 404);
    }
    return partner;
  }

  private requireTransportOffer(actor: Actor, offerId: string) {
    const offer = this.transportOffers.get(offerId);
    if (!offer || offer.organizationId !== actor.organization.id) {
      throw new LoadsError("TRANSPORT_OFFER_NOT_FOUND", "Transport offer not found", 404);
    }
    return offer;
  }

  private requireResponse(actor: Actor, responseId: string) {
    const response = this.responses.get(responseId);
    if (!response || response.organizationId !== actor.organization.id) {
      throw new LoadsError("LOAD_RESPONSE_NOT_FOUND", "Carrier response not found", 404);
    }
    return response;
  }

  private requireSelectionPlan(actor: Actor, planId: string) {
    const plan = this.selectionPlans.get(planId);
    if (!plan || plan.organizationId !== actor.organization.id) {
      throw new LoadsError("SELECTION_PLAN_NOT_FOUND", "Selection plan not found", 404);
    }
    return plan;
  }

  private assertUniqueNumber(actor: Actor, number: string) {
    if (this.listOrders(actor).some((order) => order.number === number)) {
      throw new LoadsError("LOAD_ORDER_NUMBER_DUPLICATE", `Duplicate load order number: ${number}`, 409);
    }
  }

  private nextNumber() {
    const next = this.orderSequence++;
    return `LOAD-${String(next).padStart(6, "0")}`;
  }
}

export const loadsStore = new LoadsStore();

function winningAmount(store: LoadsStore, order: LoadOrder) {
  const response = order.selectedResponseId ? store.responses.get(order.selectedResponseId) : null;
  if (response) return response.priceAmount;
  const offer = order.selectedOfferId ? store.transportOffers.get(order.selectedOfferId) : null;
  return offer?.askAmount ?? order.priceAmount;
}

function defaultResponseKind(priceMode: LoadOrder["priceMode"]) {
  if (priceMode === "auction") return "auction_bid";
  if (priceMode === "price_offer") return "price_offer";
  return "response";
}

function scoreCandidate(targetPrice: number | undefined, actualPrice: number | undefined, rating: number, trackingAvailable: boolean) {
  let score = rating * 20;
  if (typeof targetPrice === "number" && typeof actualPrice === "number" && targetPrice > 0) {
    const deltaPercent = ((actualPrice - targetPrice) / targetPrice) * 100;
    score -= Math.max(0, deltaPercent) * 1.5;
    score += Math.max(0, -deltaPercent) * 0.8;
  }
  if (trackingAvailable) score += 8;
  return Number(score.toFixed(2));
}

function cityFromAddress(value?: string) {
  if (!value) return "";
  return normalizeText(value.split(",")[0] ?? value);
}

function normalizeText(value?: string) {
  return value?.trim().toLowerCase() || "";
}

function transportLabelFromOffer(offer: AvailableTransportOffer) {
  return [offer.vehiclePlateNumber, offer.trailerPlateNumber, offer.driverName].filter(Boolean).join(" / ") || "Свободный транспорт";
}

function transportLabelFromResponse(response: CarrierResponse) {
  return response.carrierName;
}

function offerDriverLabel(offer: AvailableTransportOffer | null) {
  if (!offer) return "";
  return transportLabelFromOffer(offer);
}

function formatAmount(value: number | undefined, currency: string) {
  return value === undefined ? "не указана" : `${value.toFixed(2)} ${currency}`;
}

function normalizeCurrency(value: string) {
  return value.trim().toUpperCase() || "RUB";
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function roundMoneyOrUndefined(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? roundMoney(value) : undefined;
}

function assertPositiveAmount(value: number | undefined, field: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new LoadsError("LOAD_AMOUNT_INVALID", `${field} must be a positive number`);
  }
  return value;
}

function asPositiveNumber(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function asCount(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

function clampRating(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 4.2;
  return Math.max(0, Math.min(5, Math.round(value * 10) / 10));
}

function maskPhone(value?: string) {
  if (!value) return undefined;
  const digits = value.replace(/\D+/g, "");
  if (digits.length < 4) return value;
  return `***${digits.slice(-4)}`;
}

function appendNote(existing: string | undefined, note: string | undefined) {
  const next = note?.trim();
  if (!next) return existing;
  return existing ? `${existing}\n${next}` : next;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
