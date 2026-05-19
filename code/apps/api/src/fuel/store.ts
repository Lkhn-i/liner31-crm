import { coreStore, type CoreStore } from "../core/store.ts";
import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { financeStore, type FinanceStore } from "../finance/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import { routingStore, type RoutingStore } from "../routing/store.ts";
import type { GeoPoint } from "../routing/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import { trackingStore, type TrackingStore } from "../tracking/store.ts";
import type {
  ActualRefuel,
  CreateFuelCardInput,
  CreateFuelPolicyInput,
  CreateFuelPriceInput,
  CreateFuelStationInput,
  FuelCard,
  FuelLimitEvent,
  FuelPlan,
  FuelPlanStop,
  FuelPolicy,
  FuelPrice,
  FuelReport,
  FuelSensorSnapshot,
  FuelStation,
  FuelType,
  ListActualRefuelsInput,
  NearbyStationCheckInput,
  PlanFuelInput,
  RecordActualRefuelInput,
  SyncFuelSensorInput,
  UpdateFuelCardInput,
  UpdateFuelPolicyInput,
  UpdateFuelStationInput
} from "./types.ts";

export class FuelError extends Error {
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

export class FuelStore {
  stations = new Map<string, FuelStation>();
  prices = new Map<string, FuelPrice>();
  cards = new Map<string, FuelCard>();
  policies = new Map<string, FuelPolicy>();
  plans = new Map<string, FuelPlan>();
  actualRefuels = new Map<string, ActualRefuel>();
  events = new Map<string, FuelLimitEvent>();
  sensorSnapshots = new Map<string, FuelSensorSnapshot>();
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private routing: RoutingStore;
  private tracking: TrackingStore;
  private finance: FinanceStore;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    routing: RoutingStore = routingStore,
    tracking: TrackingStore = trackingStore,
    finance: FinanceStore = financeStore
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.routing = routing;
    this.tracking = tracking;
    this.finance = finance;
  }

  listStations(actor: Actor) {
    return [...this.stations.values()]
      .filter((station) => station.organizationId === actor.organization.id && station.status !== "archived")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  async createStation(actor: Actor, input: CreateFuelStationInput) {
    const name = input.name?.trim();
    const addressText = input.addressText?.trim();
    if (!name) throw new FuelError("FUEL_STATION_NAME_REQUIRED", "name is required");
    if (!addressText && (!Number.isFinite(input.lat) || !Number.isFinite(input.lon))) {
      throw new FuelError("FUEL_STATION_LOCATION_REQUIRED", "addressText or lat/lon are required");
    }
    const geocode = addressText ? await this.routing.geocode(actor, addressText) : undefined;
    const at = nowIso();
    const station: FuelStation = {
      id: createId("fst"),
      organizationId: actor.organization.id,
      name,
      network: input.network?.trim() || undefined,
      addressText: addressText ?? `${input.lat}, ${input.lon}`,
      lat: input.lat ?? geocode?.lat ?? 0,
      lon: input.lon ?? geocode?.lon ?? 0,
      status: "active",
      amenities: input.amenities ?? [],
      createdAt: at,
      updatedAt: at
    };
    this.stations.set(station.id, station);
    return clone(station);
  }

  async updateStation(actor: Actor, stationId: string, input: UpdateFuelStationInput) {
    const station = this.requireStation(actor, stationId);
    const before = clone(station);
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new FuelError("FUEL_STATION_NAME_REQUIRED", "name is required");
      station.name = name;
    }
    if (input.network !== undefined) station.network = input.network.trim() || undefined;
    if (input.addressText !== undefined) {
      const addressText = input.addressText.trim();
      if (!addressText && (!Number.isFinite(input.lat) || !Number.isFinite(input.lon))) {
        throw new FuelError("FUEL_STATION_LOCATION_REQUIRED", "addressText or lat/lon are required");
      }
      const geocode = addressText ? await this.routing.geocode(actor, addressText) : undefined;
      station.addressText = addressText || `${input.lat}, ${input.lon}`;
      station.lat = input.lat ?? geocode?.lat ?? station.lat;
      station.lon = input.lon ?? geocode?.lon ?? station.lon;
    } else {
      if (input.lat !== undefined) {
        if (!Number.isFinite(input.lat)) throw new FuelError("FUEL_STATION_LOCATION_REQUIRED", "lat must be finite");
        station.lat = input.lat;
      }
      if (input.lon !== undefined) {
        if (!Number.isFinite(input.lon)) throw new FuelError("FUEL_STATION_LOCATION_REQUIRED", "lon must be finite");
        station.lon = input.lon;
      }
    }
    if (input.status !== undefined) station.status = validStationStatus(input.status);
    if (input.amenities !== undefined) station.amenities = input.amenities;
    station.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.station.updated", "fuel_station", station.id, {
      before: stationAuditPayload(before),
      after: stationAuditPayload(station)
    });
    return clone(station);
  }

  archiveStation(actor: Actor, stationId: string) {
    const station = this.requireStation(actor, stationId);
    const before = clone(station);
    station.status = "archived";
    station.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.station.archived", "fuel_station", station.id, {
      before: stationAuditPayload(before),
      after: stationAuditPayload(station)
    });
    return clone(station);
  }

  listPrices(actor: Actor, stationId?: string) {
    return [...this.prices.values()]
      .filter((price) => price.organizationId === actor.organization.id && (!stationId || price.stationId === stationId))
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
      .map(clone);
  }

  createPrice(actor: Actor, stationId: string, input: CreateFuelPriceInput) {
    this.requireStation(actor, stationId);
    const pricePerLiter = Number(input.pricePerLiter);
    if (!Number.isFinite(pricePerLiter) || pricePerLiter <= 0) {
      throw new FuelError("FUEL_PRICE_INVALID", "pricePerLiter must be positive");
    }
    const at = nowIso();
    const price: FuelPrice = {
      id: createId("fpr"),
      organizationId: actor.organization.id,
      stationId,
      fuelType: input.fuelType ?? "diesel",
      pricePerLiter: roundMoney(pricePerLiter),
      currency: input.currency ?? "RUB",
      discountPercent: clamp(Number(input.discountPercent ?? 0), 0, 100),
      validFrom: input.validFrom ?? at,
      validTo: input.validTo,
      createdAt: at
    };
    this.prices.set(price.id, price);
    return clone(price);
  }

  listCards(actor: Actor) {
    return [...this.cards.values()]
      .filter((card) => card.organizationId === actor.organization.id && card.status !== "archived")
      .sort((a, b) => a.provider.localeCompare(b.provider) || a.cardNumber.localeCompare(b.cardNumber))
      .map(clone);
  }

  createCard(actor: Actor, input: CreateFuelCardInput) {
    const cardNumber = input.cardNumber?.trim();
    const provider = input.provider?.trim();
    if (!cardNumber) throw new FuelError("FUEL_CARD_NUMBER_REQUIRED", "cardNumber is required");
    if (!provider) throw new FuelError("FUEL_CARD_PROVIDER_REQUIRED", "provider is required");
    if (input.vehicleId) this.requireVehicle(actor, input.vehicleId);
    if (input.driverId) this.requireDriver(actor, input.driverId);
    const duplicate = [...this.cards.values()].find((card) =>
      card.organizationId === actor.organization.id &&
      card.cardNumber === cardNumber &&
      card.status !== "archived"
    );
    if (duplicate) throw new FuelError("FUEL_CARD_DUPLICATE", "Fuel card already exists", 409);
    const at = nowIso();
    const card: FuelCard = {
      id: createId("fcd"),
      organizationId: actor.organization.id,
      cardNumber,
      provider,
      vehicleId: input.vehicleId,
      driverId: input.driverId,
      status: "active",
      transactionLimitAmount: positiveOrUndefined(input.transactionLimitAmount),
      dailyLimitLiters: positiveOrUndefined(input.dailyLimitLiters),
      monthlyLimitAmount: positiveOrUndefined(input.monthlyLimitAmount),
      createdAt: at,
      updatedAt: at
    };
    this.cards.set(card.id, card);
    return clone(card);
  }

  updateCard(actor: Actor, cardId: string, input: UpdateFuelCardInput) {
    const card = this.requireEditableCard(actor, cardId);
    const before = clone(card);
    if (input.provider !== undefined) {
      const provider = input.provider.trim();
      if (!provider) throw new FuelError("FUEL_CARD_PROVIDER_REQUIRED", "provider is required");
      card.provider = provider;
    }
    if (input.vehicleId !== undefined) {
      if (input.vehicleId) this.requireVehicle(actor, input.vehicleId);
      card.vehicleId = input.vehicleId || undefined;
    }
    if (input.driverId !== undefined) {
      if (input.driverId) this.requireDriver(actor, input.driverId);
      card.driverId = input.driverId || undefined;
    }
    if (input.status !== undefined) card.status = validCardStatus(input.status);
    if (input.transactionLimitAmount !== undefined) card.transactionLimitAmount = positiveOrUndefinedOrNull(input.transactionLimitAmount);
    if (input.dailyLimitLiters !== undefined) card.dailyLimitLiters = positiveOrUndefinedOrNull(input.dailyLimitLiters);
    if (input.monthlyLimitAmount !== undefined) card.monthlyLimitAmount = positiveOrUndefinedOrNull(input.monthlyLimitAmount);
    card.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.card.updated", "fuel_card", card.id, {
      before: cardAuditPayload(before),
      after: cardAuditPayload(card)
    });
    return clone(card);
  }

  blockCard(actor: Actor, cardId: string) {
    const card = this.requireEditableCard(actor, cardId);
    const before = clone(card);
    card.status = "blocked";
    card.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.card.blocked", "fuel_card", card.id, {
      before: cardAuditPayload(before),
      after: cardAuditPayload(card)
    });
    return clone(card);
  }

  unblockCard(actor: Actor, cardId: string) {
    const card = this.requireEditableCard(actor, cardId);
    const before = clone(card);
    card.status = "active";
    card.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.card.unblocked", "fuel_card", card.id, {
      before: cardAuditPayload(before),
      after: cardAuditPayload(card)
    });
    return clone(card);
  }

  archiveCard(actor: Actor, cardId: string) {
    const card = this.requireEditableCard(actor, cardId);
    const before = clone(card);
    card.status = "archived";
    card.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.card.archived", "fuel_card", card.id, {
      before: cardAuditPayload(before),
      after: cardAuditPayload(card)
    });
    return clone(card);
  }

  listPolicies(actor: Actor) {
    return [...this.policies.values()]
      .filter((policy) => policy.organizationId === actor.organization.id && policy.status !== "archived")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  createPolicy(actor: Actor, input: CreateFuelPolicyInput) {
    const name = input.name?.trim();
    if (!name) throw new FuelError("FUEL_POLICY_NAME_REQUIRED", "name is required");
    if (input.vehicleId) this.requireVehicle(actor, input.vehicleId);
    const preferredStationIds = input.preferredStationIds ?? [];
    for (const stationId of preferredStationIds) this.requireStation(actor, stationId);
    const at = nowIso();
    const policy: FuelPolicy = {
      id: createId("fplc"),
      organizationId: actor.organization.id,
      name,
      vehicleId: input.vehicleId,
      fuelType: input.fuelType ?? "diesel",
      consumptionLPer100Km: positiveOrDefault(input.consumptionLPer100Km, 32),
      reserveLiters: positiveOrDefault(input.reserveLiters, 80),
      minRefuelLiters: positiveOrDefault(input.minRefuelLiters, 50),
      maxRefuelLiters: positiveOrDefault(input.maxRefuelLiters, 500),
      maxPricePerLiter: positiveOrUndefined(input.maxPricePerLiter),
      preferredStationIds,
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.policies.set(policy.id, policy);
    return clone(policy);
  }

  updatePolicy(actor: Actor, policyId: string, input: UpdateFuelPolicyInput) {
    const policy = this.requirePolicy(actor, policyId);
    const before = clone(policy);
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new FuelError("FUEL_POLICY_NAME_REQUIRED", "name is required");
      policy.name = name;
    }
    if (input.vehicleId !== undefined) {
      if (input.vehicleId) this.requireVehicle(actor, input.vehicleId);
      policy.vehicleId = input.vehicleId || undefined;
    }
    if (input.fuelType !== undefined) policy.fuelType = input.fuelType;
    if (input.consumptionLPer100Km !== undefined) policy.consumptionLPer100Km = positiveOrDefault(input.consumptionLPer100Km, policy.consumptionLPer100Km);
    if (input.reserveLiters !== undefined) policy.reserveLiters = positiveOrDefault(input.reserveLiters, policy.reserveLiters);
    if (input.minRefuelLiters !== undefined) policy.minRefuelLiters = positiveOrDefault(input.minRefuelLiters, policy.minRefuelLiters);
    if (input.maxRefuelLiters !== undefined) policy.maxRefuelLiters = positiveOrDefault(input.maxRefuelLiters, policy.maxRefuelLiters);
    if (input.maxPricePerLiter !== undefined) policy.maxPricePerLiter = positiveOrUndefinedOrNull(input.maxPricePerLiter);
    if (input.preferredStationIds !== undefined) {
      for (const stationId of input.preferredStationIds) this.requireStation(actor, stationId);
      policy.preferredStationIds = input.preferredStationIds;
    }
    if (input.status !== undefined) policy.status = validPolicyStatus(input.status);
    policy.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.policy.updated", "fuel_policy", policy.id, {
      before: policyAuditPayload(before),
      after: policyAuditPayload(policy)
    });
    return clone(policy);
  }

  archivePolicy(actor: Actor, policyId: string) {
    const policy = this.requirePolicy(actor, policyId);
    const before = clone(policy);
    policy.status = "archived";
    policy.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "fuel.policy.archived", "fuel_policy", policy.id, {
      before: policyAuditPayload(before),
      after: policyAuditPayload(policy)
    });
    return clone(policy);
  }

  listPlans(actor: Actor, orderId?: string) {
    return [...this.plans.values()]
      .filter((plan) => plan.organizationId === actor.organization.id && (!orderId || plan.orderId === orderId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  getPlan(actor: Actor, planId: string) {
    return clone(this.requirePlan(actor, planId));
  }

  listActualRefuels(actor: Actor, input: ListActualRefuelsInput = {}) {
    return [...this.actualRefuels.values()]
      .filter((refuel) =>
        refuel.organizationId === actor.organization.id &&
        (!input.planId || refuel.planId === input.planId) &&
        (!input.orderId || refuel.orderId === input.orderId) &&
        (!input.vehicleId || refuel.vehicleId === input.vehicleId) &&
        (!input.source || refuel.source === input.source)
      )
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async planOrderFuel(actor: Actor, orderId: string, input: PlanFuelInput = {}) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new FuelError("FUEL_ORDER_NOT_FOUND", "Order not found", 404);
    const vehicleId = input.vehicleId ?? this.tms.listAssignments(actor, orderId).find((assignment) => assignment.vehicleId)?.vehicleId;
    if (vehicleId) this.requireVehicle(actor, vehicleId);
    const policy = this.resolvePolicy(actor, input.policyId, vehicleId);
    const route = await this.routing.calculateOrderRoute(actor, orderId, { vehicleType: "truck" });
    const consumptionLPer100Km = positiveOrDefault(input.consumptionLPer100Km, policy?.consumptionLPer100Km ?? 32);
    const reserveLiters = positiveOrDefault(input.reserveLiters, policy?.reserveLiters ?? 80);
    const startFuelLiters = nonNegativeOrDefault(input.startFuelLiters, 0);
    const maxRefuelLiters = positiveOrDefault(input.maxRefuelLiters, policy?.maxRefuelLiters ?? 500);
    const expectedFuelLiters = round1(route.route.distanceKm * consumptionLPer100Km / 100 + reserveLiters);
    const toBuyLiters = Math.max(0, round1(expectedFuelLiters - startFuelLiters));
    const stationCandidates = this.pickStationCandidates(actor, policy?.fuelType ?? "diesel", policy?.preferredStationIds ?? []);
    if (stationCandidates.length === 0) throw new FuelError("FUEL_STATION_WITH_PRICE_REQUIRED", "At least one active station with price is required", 409);
    const warnings: string[] = [];
    if (toBuyLiters > maxRefuelLiters) {
      warnings.push(`Требуется ${toBuyLiters} л, один плановый stop ограничен ${maxRefuelLiters} л`);
    }
    const at = nowIso();
    const plannedLiterChunks = splitPlannedLiters(Math.max(policy?.minRefuelLiters ?? 0, toBuyLiters || policy?.minRefuelLiters || 0), maxRefuelLiters);
    const stops: FuelPlanStop[] = plannedLiterChunks.map((plannedLiters, index) => {
      const candidate = stationCandidates[index % stationCandidates.length];
      const plannedPricePerLiter = discountedPrice(candidate.price);
      if (policy?.maxPricePerLiter && plannedPricePerLiter > policy.maxPricePerLiter) {
        warnings.push(`Цена ${plannedPricePerLiter} выше лимита политики ${policy.maxPricePerLiter}`);
      }
      return {
        id: createId("fstp"),
        stationId: candidate.station.id,
        stationName: candidate.station.name,
        sequence: index + 1,
        priceId: candidate.price.id,
        basePricePerLiter: candidate.price.pricePerLiter,
        discountPercent: candidate.price.discountPercent,
        plannedLiters,
        plannedPricePerLiter,
        plannedAmount: roundMoney(plannedLiters * plannedPricePerLiter),
        distanceFromStartKm: round1(Math.min(route.route.distanceKm, route.route.distanceKm * ((index + 1) / (plannedLiterChunks.length + 1)))),
        reason: "Оптимальная доступная АЗС с учетом цены, политики и резерва",
        status: "planned"
      };
    });
    const plannedAmount = roundMoney(stops.reduce((sum, stop) => sum + stop.plannedAmount, 0));
    const plannedFuelLiters = round1(stops.reduce((sum, stop) => sum + stop.plannedLiters, 0));
    const plan: FuelPlan = {
      id: createId("fplan"),
      organizationId: actor.organization.id,
      orderId,
      routeVersionId: route.route.id,
      vehicleId,
      policyId: policy?.id,
      status: "planned",
      routeDistanceKm: route.route.distanceKm,
      routeDurationMin: route.route.durationMin,
      consumptionLPer100Km,
      startFuelLiters,
      reserveLiters,
      expectedFuelLiters,
      plannedFuelLiters,
      plannedAmount,
      actualFuelLiters: 0,
      actualAmount: 0,
      currency: stationCandidates[0].price.currency,
      stops,
      warnings: [...new Set(warnings)],
      revision: 1,
      routeGeometry: route.route.geometry,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.plans.set(plan.id, plan);
    return clone(plan);
  }

  async rebuildPlan(actor: Actor, planId: string, input: PlanFuelInput = {}) {
    const current = this.requirePlan(actor, planId);
    const rebuilt = await this.planOrderFuel(actor, current.orderId, {
      vehicleId: input.vehicleId ?? current.vehicleId,
      policyId: input.policyId ?? current.policyId,
      startFuelLiters: input.startFuelLiters ?? current.startFuelLiters,
      consumptionLPer100Km: input.consumptionLPer100Km ?? current.consumptionLPer100Km,
      reserveLiters: input.reserveLiters ?? current.reserveLiters,
      maxRefuelLiters: input.maxRefuelLiters
    });
    const mutable = this.plans.get(rebuilt.id);
    if (!mutable) return rebuilt;
    mutable.status = "replanned";
    mutable.revision = current.revision + 1;
    mutable.actualFuelLiters = current.actualFuelLiters;
    mutable.actualAmount = current.actualAmount;
    mutable.updatedAt = nowIso();
    current.status = "cancelled";
    current.updatedAt = mutable.updatedAt;
    return clone(mutable);
  }

  recordActualRefuel(actor: Actor, planId: string, input: RecordActualRefuelInput) {
    const plan = this.requirePlan(actor, planId);
    const liters = Number(input.liters);
    if (!Number.isFinite(liters) || liters <= 0) throw new FuelError("FUEL_REFUEL_LITERS_INVALID", "liters must be positive");
    const station = input.stationId ? this.requireStation(actor, input.stationId) : undefined;
    const card = input.fuelCardId ? this.requireCard(actor, input.fuelCardId) : undefined;
    const source = input.source ?? (card ? "fuel_card" : "manual");
    const isMonetaryFact = source !== "sensor";
    const pricePerLiter = input.pricePerLiter !== undefined
      ? Number(input.pricePerLiter)
      : station && isMonetaryFact
        ? discountedPrice(this.latestPrice(actor, station.id, this.resolvePolicy(actor, plan.policyId, plan.vehicleId)?.fuelType ?? "diesel"))
        : 0;
    if (isMonetaryFact && (!pricePerLiter || !Number.isFinite(pricePerLiter) || pricePerLiter <= 0)) {
      throw new FuelError("FUEL_REFUEL_PRICE_INVALID", "pricePerLiter is required when station has no price");
    }
    if (!Number.isFinite(pricePerLiter) || pricePerLiter < 0) {
      throw new FuelError("FUEL_REFUEL_PRICE_INVALID", "pricePerLiter must be non-negative");
    }
    const amount = isMonetaryFact ? roundMoney(input.amount ?? liters * pricePerLiter) : 0;
    const at = nowIso();
    const financeExpense = isMonetaryFact && amount > 0
      ? this.finance.addExpense(actor, plan.orderId, {
          category: "fuel",
          description: `Заправка ${round1(liters)} л${station ? ` на ${station.name}` : ""}`,
          amount,
          currency: plan.currency,
          occurredAt: input.capturedAt ?? at
        })
      : undefined;
    const refuel: ActualRefuel = {
      id: createId("faref"),
      organizationId: actor.organization.id,
      planId: plan.id,
      orderId: plan.orderId,
      vehicleId: plan.vehicleId,
      stationId: station?.id,
      fuelCardId: card?.id,
      financeExpenseId: financeExpense?.id,
      liters: round1(liters),
      pricePerLiter: roundMoney(pricePerLiter),
      amount,
      odometerKm: input.odometerKm,
      capturedAt: input.capturedAt ?? at,
      source,
      sourceTrust: clamp(Number(input.sourceTrust ?? defaultSourceTrust(source)), 0, 1),
      createdByUserId: actor.user.id,
      createdAt: at
    };
    this.actualRefuels.set(refuel.id, refuel);
    plan.actualFuelLiters = round1(plan.actualFuelLiters + refuel.liters);
    plan.actualAmount = roundMoney(plan.actualAmount + refuel.amount);
    plan.status = plan.actualFuelLiters >= plan.plannedFuelLiters * 0.98 ? "completed" : "in_progress";
    for (const stop of plan.stops) {
      if (!station || stop.stationId === station.id) stop.status = "completed";
    }
    plan.updatedAt = at;
    const events = this.evaluateLimits(actor, plan, refuel, card);
    return { refuel: clone(refuel), plan: clone(plan), events };
  }

  syncFuelSensors(actor: Actor, vehicleId: string, input: SyncFuelSensorInput = {}) {
    this.requireVehicle(actor, vehicleId);
    const points = this.tracking.listTrackByVehicle(actor, vehicleId, { from: input.from, to: input.to });
    const snapshots: FuelSensorSnapshot[] = [];
    for (const point of points) {
      const level = fuelLevelFromSensors(point.sensors);
      if (level === undefined) continue;
      const duplicate = [...this.sensorSnapshots.values()].find((snapshot) =>
        snapshot.organizationId === actor.organization.id &&
        snapshot.vehicleId === vehicleId &&
        snapshot.sourcePointId === point.id
      );
      if (duplicate) {
        snapshots.push(clone(duplicate));
        continue;
      }
      const snapshot: FuelSensorSnapshot = {
        id: createId("fsns"),
        organizationId: actor.organization.id,
        vehicleId,
        orderId: input.orderId ?? point.orderId,
        fuelLevelLiters: round1(level),
        sourcePointId: point.id,
        capturedAt: point.capturedAt,
        createdAt: nowIso()
      };
      this.sensorSnapshots.set(snapshot.id, snapshot);
      snapshots.push(clone(snapshot));
    }
    return { data: snapshots, sourcePoints: points.length };
  }

  checkNearbyStations(actor: Actor, vehicleId: string, input: NearbyStationCheckInput = {}) {
    this.requireVehicle(actor, vehicleId);
    let lat = input.lat;
    let lon = input.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      const lastPoint = this.tracking.listTrackByVehicle(actor, vehicleId).at(-1);
      lat = lastPoint?.lat;
      lon = lastPoint?.lon;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      throw new FuelError("FUEL_LOCATION_REQUIRED", "lat/lon or vehicle telemetry are required");
    }
    const radiusKm = positiveOrDefault(input.radiusKm, 5);
    const nearby = this.listStations(actor)
      .map((station) => ({ station, distanceKm: round1(distanceKm({ lat: lat as number, lon: lon as number }, station)) }))
      .filter((item) => item.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);
    const events = nearby.slice(0, 3).map((item) => this.addEvent(actor, {
      type: "near_station_push",
      severity: "info",
      vehicleId,
      stationId: item.station.id,
      message: `ТС рядом с АЗС ${item.station.name}: ${item.distanceKm} км`,
      details: { distanceKm: item.distanceKm, radiusKm }
    }));
    for (const event of events) {
      this.core.createNotification(actor.organization.id, actor.user.id, "fuel.near_station", "АЗС рядом", event.message);
    }
    return { data: nearby, events };
  }

  listEvents(actor: Actor, input: { planId?: string; vehicleId?: string } = {}) {
    return [...this.events.values()]
      .filter((event) =>
        event.organizationId === actor.organization.id &&
        (!input.planId || event.planId === input.planId) &&
        (!input.vehicleId || event.vehicleId === input.vehicleId)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  buildPlanFactReport(actor: Actor, period: { from?: string; to?: string } = {}): FuelReport {
    const plans = [...this.plans.values()]
      .filter((plan) => plan.organizationId === actor.organization.id && inPeriod(plan.createdAt, period));
    const reportPlanIds = new Set(plans.map((plan) => plan.id));
    const rows = plans.map((plan) => {
      const limitEvents = this.listEvents(actor, { planId: plan.id }).length;
      const refuels = this.listActualRefuels(actor, { planId: plan.id });
      const trustedActualLiters = trustedLiters(refuels);
      return {
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        status: plan.status,
        plannedLiters: plan.plannedFuelLiters,
        actualLiters: plan.actualFuelLiters,
        trustedActualLiters,
        plannedAmount: plan.plannedAmount,
        actualAmount: plan.actualAmount,
        deviationLiters: round1(plan.actualFuelLiters - plan.plannedFuelLiters),
        deviationAmount: roundMoney(plan.actualAmount - plan.plannedAmount),
        averageSourceTrust: averageSourceTrust(refuels),
        limitEvents,
        currency: plan.currency
      };
    });
    const currency = rows[0]?.currency ?? "RUB";
    return {
      period,
      totals: {
        plans: rows.length,
        plannedLiters: round1(rows.reduce((sum, row) => sum + row.plannedLiters, 0)),
        actualLiters: round1(rows.reduce((sum, row) => sum + row.actualLiters, 0)),
        trustedActualLiters: round1(rows.reduce((sum, row) => sum + row.trustedActualLiters, 0)),
        plannedAmount: roundMoney(rows.reduce((sum, row) => sum + row.plannedAmount, 0)),
        actualAmount: roundMoney(rows.reduce((sum, row) => sum + row.actualAmount, 0)),
        deviationLiters: round1(rows.reduce((sum, row) => sum + row.deviationLiters, 0)),
        deviationAmount: roundMoney(rows.reduce((sum, row) => sum + row.deviationAmount, 0)),
        averageSourceTrust: averageSourceTrust(this.listActualRefuels(actor, {}).filter((refuel) => reportPlanIds.has(refuel.planId))),
        limitEvents: rows.reduce((sum, row) => sum + row.limitEvents, 0),
        currency
      },
      rows
    };
  }

  private evaluateLimits(actor: Actor, plan: FuelPlan, refuel: ActualRefuel, card?: FuelCard) {
    const events: FuelLimitEvent[] = [];
    const policy = this.resolvePolicy(actor, plan.policyId, plan.vehicleId);
    if (policy && refuel.liters > policy.maxRefuelLiters) {
      events.push(this.addEvent(actor, {
        type: "policy_limit_exceeded",
        severity: "warning",
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        stationId: refuel.stationId,
        message: `Заправка ${refuel.liters} л выше лимита политики ${policy.maxRefuelLiters} л`,
        details: { refuelId: refuel.id, liters: refuel.liters, maxRefuelLiters: policy.maxRefuelLiters }
      }));
    }
    if (card?.transactionLimitAmount && refuel.amount > card.transactionLimitAmount) {
      events.push(this.addEvent(actor, {
        type: "card_limit_exceeded",
        severity: "critical",
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        fuelCardId: card.id,
        stationId: refuel.stationId,
        message: `Транзакция ${refuel.amount} выше лимита карты ${card.transactionLimitAmount}`,
        details: { refuelId: refuel.id, amount: refuel.amount, transactionLimitAmount: card.transactionLimitAmount }
      }));
    }
    if (card?.dailyLimitLiters && this.dailyLiters(actor, card.id, refuel.capturedAt) > card.dailyLimitLiters) {
      events.push(this.addEvent(actor, {
        type: "card_limit_exceeded",
        severity: "critical",
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        fuelCardId: card.id,
        stationId: refuel.stationId,
        message: `Суточный лимит карты ${card.dailyLimitLiters} л превышен`,
        details: { refuelId: refuel.id, dailyLiters: this.dailyLiters(actor, card.id, refuel.capturedAt), dailyLimitLiters: card.dailyLimitLiters }
      }));
    }
    if (card?.monthlyLimitAmount && this.monthlyAmount(actor, card.id, refuel.capturedAt) > card.monthlyLimitAmount) {
      events.push(this.addEvent(actor, {
        type: "card_limit_exceeded",
        severity: "critical",
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        fuelCardId: card.id,
        stationId: refuel.stationId,
        message: `Месячный лимит карты ${card.monthlyLimitAmount} превышен`,
        details: { refuelId: refuel.id, monthlyAmount: this.monthlyAmount(actor, card.id, refuel.capturedAt), monthlyLimitAmount: card.monthlyLimitAmount }
      }));
    }
    if (plan.actualFuelLiters > plan.plannedFuelLiters * 1.1) {
      events.push(this.addEvent(actor, {
        type: "plan_fact_deviation",
        severity: "warning",
        planId: plan.id,
        orderId: plan.orderId,
        vehicleId: plan.vehicleId,
        stationId: refuel.stationId,
        message: "Фактическая заправка отклоняется от плана больше чем на 10%",
        details: { plannedFuelLiters: plan.plannedFuelLiters, actualFuelLiters: plan.actualFuelLiters }
      }));
    }
    for (const event of events) {
      this.core.createNotification(actor.organization.id, actor.user.id, "fuel.limit", "Событие по топливу", event.message);
    }
    return events.map(clone);
  }

  private addEvent(actor: Actor, input: Omit<FuelLimitEvent, "id" | "organizationId" | "createdAt">) {
    const event: FuelLimitEvent = {
      id: createId("fevt"),
      organizationId: actor.organization.id,
      createdAt: nowIso(),
      ...input
    };
    this.events.set(event.id, event);
    return clone(event);
  }

  private pickStation(actor: Actor, fuelType: FuelType, preferredStationIds: string[]) {
    return this.pickStationCandidates(actor, fuelType, preferredStationIds)[0]?.station;
  }

  private pickStationCandidates(actor: Actor, fuelType: FuelType, preferredStationIds: string[]) {
    return this.listStations(actor)
      .filter((station) => preferredStationIds.length === 0 || preferredStationIds.includes(station.id))
      .map((station) => ({ station, price: this.latestPrice(actor, station.id, fuelType) }))
      .filter((item): item is { station: FuelStation; price: FuelPrice } => Boolean(item.price))
      .sort((a, b) => discountedPrice(a.price) - discountedPrice(b.price));
  }

  private latestPrice(actor: Actor, stationId: string, fuelType: FuelType) {
    const now = Date.now();
    return [...this.prices.values()]
      .filter((price) =>
        price.organizationId === actor.organization.id &&
        price.stationId === stationId &&
        price.fuelType === fuelType &&
        Date.parse(price.validFrom) <= now &&
        (!price.validTo || Date.parse(price.validTo) >= now)
      )
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  }

  private resolvePolicy(actor: Actor, policyId?: string, vehicleId?: string) {
    if (policyId) return this.requirePolicy(actor, policyId);
    return [...this.policies.values()]
      .filter((policy) => policy.organizationId === actor.organization.id && policy.status === "active")
      .find((policy) => Boolean(vehicleId && policy.vehicleId === vehicleId)) ??
      [...this.policies.values()].find((policy) => policy.organizationId === actor.organization.id && policy.status === "active" && !policy.vehicleId);
  }

  private requireStation(actor: Actor, stationId: string) {
    const station = this.stations.get(stationId);
    if (!station || station.organizationId !== actor.organization.id || station.status === "archived") {
      throw new FuelError("FUEL_STATION_NOT_FOUND", "Fuel station not found", 404);
    }
    return station;
  }

  private requireCard(actor: Actor, cardId: string) {
    const card = this.cards.get(cardId);
    if (!card || card.organizationId !== actor.organization.id || card.status === "archived") {
      throw new FuelError("FUEL_CARD_NOT_FOUND", "Fuel card not found", 404);
    }
    if (card.status === "blocked") throw new FuelError("FUEL_CARD_BLOCKED", "Fuel card is blocked", 409);
    return card;
  }

  private requireEditableCard(actor: Actor, cardId: string) {
    const card = this.cards.get(cardId);
    if (!card || card.organizationId !== actor.organization.id || card.status === "archived") {
      throw new FuelError("FUEL_CARD_NOT_FOUND", "Fuel card not found", 404);
    }
    return card;
  }

  private requirePolicy(actor: Actor, policyId: string) {
    const policy = this.policies.get(policyId);
    if (!policy || policy.organizationId !== actor.organization.id || policy.status === "archived") {
      throw new FuelError("FUEL_POLICY_NOT_FOUND", "Fuel policy not found", 404);
    }
    return policy;
  }

  private requirePlan(actor: Actor, planId: string) {
    const plan = this.plans.get(planId);
    if (!plan || plan.organizationId !== actor.organization.id) {
      throw new FuelError("FUEL_PLAN_NOT_FOUND", "Fuel plan not found", 404);
    }
    return plan;
  }

  private requireVehicle(actor: Actor, vehicleId: string) {
    const vehicle = this.masterData.listVehicles(actor, true).find((item) => item.id === vehicleId);
    if (!vehicle || vehicle.organizationId !== actor.organization.id || vehicle.status === "archived") {
      throw new FuelError("FUEL_VEHICLE_NOT_FOUND", "Vehicle not found", 404);
    }
    return vehicle;
  }

  private requireDriver(actor: Actor, driverId: string) {
    const driver = this.masterData.listDrivers(actor, true).find((item) => item.id === driverId);
    if (!driver || driver.organizationId !== actor.organization.id || driver.status === "archived") {
      throw new FuelError("FUEL_DRIVER_NOT_FOUND", "Driver not found", 404);
    }
    return driver;
  }

  private dailyLiters(actor: Actor, cardId: string, capturedAt: string) {
    const day = capturedAt.slice(0, 10);
    return round1([...this.actualRefuels.values()]
      .filter((refuel) => refuel.organizationId === actor.organization.id && refuel.fuelCardId === cardId && refuel.capturedAt.slice(0, 10) === day)
      .reduce((sum, refuel) => sum + refuel.liters, 0));
  }

  private monthlyAmount(actor: Actor, cardId: string, capturedAt: string) {
    const month = capturedAt.slice(0, 7);
    return roundMoney([...this.actualRefuels.values()]
      .filter((refuel) => refuel.organizationId === actor.organization.id && refuel.fuelCardId === cardId && refuel.capturedAt.slice(0, 7) === month)
      .reduce((sum, refuel) => sum + refuel.amount, 0));
  }
}

function discountedPrice(price?: FuelPrice) {
  if (!price) return undefined;
  return roundMoney(price.pricePerLiter * (1 - price.discountPercent / 100));
}

function fuelLevelFromSensors(sensors?: Record<string, unknown>) {
  if (!sensors) return undefined;
  for (const key of ["fuelLevelLiters", "fuel_level_liters", "fuel_liters", "fuel", "fuelLevel"]) {
    const value = Number(sensors[key]);
    if (Number.isFinite(value)) return value;
  }
  return undefined;
}

function splitPlannedLiters(totalLiters: number, maxRefuelLiters: number) {
  const chunks: number[] = [];
  let remaining = round1(Math.max(0, totalLiters));
  const maxChunk = Math.max(1, maxRefuelLiters);
  while (remaining > 0) {
    const chunk = round1(Math.min(remaining, maxChunk));
    chunks.push(chunk);
    remaining = round1(remaining - chunk);
  }
  return chunks.length > 0 ? chunks : [0];
}

function defaultSourceTrust(source: ActualRefuel["source"]) {
  if (source === "fuel_card") return 0.95;
  if (source === "sensor") return 0.75;
  return 0.6;
}

function trustedLiters(refuels: ActualRefuel[]) {
  return round1(refuels.reduce((sum, refuel) => sum + refuel.liters * refuel.sourceTrust, 0));
}

function averageSourceTrust(refuels: ActualRefuel[]) {
  const liters = refuels.reduce((sum, refuel) => sum + refuel.liters, 0);
  if (liters <= 0) return 0;
  return Math.round((refuels.reduce((sum, refuel) => sum + refuel.liters * refuel.sourceTrust, 0) / liters) * 100) / 100;
}

function inPeriod(date: string, period: { from?: string; to?: string }) {
  const timestamp = Date.parse(date);
  return (!period.from || timestamp >= Date.parse(period.from)) && (!period.to || timestamp <= Date.parse(period.to));
}

function distanceKm(a: GeoPoint, b: GeoPoint) {
  const radiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return radiusKm * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toRad(value: number) {
  return value * Math.PI / 180;
}

function positiveOrDefault(value: number | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function positiveOrUndefined(value: number | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function positiveOrUndefinedOrNull(value: number | null | undefined) {
  if (value === null || value === undefined) return undefined;
  return positiveOrUndefined(value);
}

function nonNegativeOrDefault(value: number | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function validStationStatus(status: FuelStation["status"]) {
  if (status === "active" || status === "inactive" || status === "archived") return status;
  throw new FuelError("FUEL_STATION_STATUS_INVALID", "station status is invalid");
}

function validCardStatus(status: FuelCard["status"]) {
  if (status === "active" || status === "blocked" || status === "archived") return status;
  throw new FuelError("FUEL_CARD_STATUS_INVALID", "card status is invalid");
}

function validPolicyStatus(status: FuelPolicy["status"]) {
  if (status === "active" || status === "inactive" || status === "archived") return status;
  throw new FuelError("FUEL_POLICY_STATUS_INVALID", "policy status is invalid");
}

function stationAuditPayload(station: FuelStation) {
  return {
    name: station.name,
    status: station.status,
    addressText: station.addressText,
    lat: station.lat,
    lon: station.lon
  };
}

function cardAuditPayload(card: FuelCard) {
  return {
    provider: card.provider,
    vehicleId: card.vehicleId,
    driverId: card.driverId,
    status: card.status,
    transactionLimitAmount: card.transactionLimitAmount,
    dailyLimitLiters: card.dailyLimitLiters,
    monthlyLimitAmount: card.monthlyLimitAmount
  };
}

function policyAuditPayload(policy: FuelPolicy) {
  return {
    name: policy.name,
    vehicleId: policy.vehicleId,
    fuelType: policy.fuelType,
    consumptionLPer100Km: policy.consumptionLPer100Km,
    reserveLiters: policy.reserveLiters,
    minRefuelLiters: policy.minRefuelLiters,
    maxRefuelLiters: policy.maxRefuelLiters,
    maxPricePerLiter: policy.maxPricePerLiter,
    preferredStationIds: policy.preferredStationIds,
    status: policy.status
  };
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const fuelStore = new FuelStore();
