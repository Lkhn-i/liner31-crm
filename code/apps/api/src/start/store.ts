import { coreStore, type CoreStore } from "../core/store.ts";
import type { Actor } from "../core/types.ts";
import { createId, daysFromNow, nowIso } from "../core/security.ts";
import { documentsStore, type DocumentsStore } from "../documents/store.ts";
import { financeStore, type FinanceStore } from "../finance/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Counterparty, Driver, Vehicle } from "../master-data/types.ts";
import { routingStore, type RoutingStore } from "../routing/store.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { OrderDetails } from "../tms/types.ts";
import type {
  SaveStartAddressInput,
  StartAddressSuggestion,
  StartFinanceDashboard,
  StartFirstOrderInput,
  StartFirstOrderResult,
  StartOneClickDocumentInput,
  StartOnboardingInput,
  StartOnboardingResult,
  StartPlanCode,
  StartPlanLimits,
  StartQuickSetupInput,
  StartQuickSetupResult,
  StartReturnLoadRecommendation,
  StartSavedAddress,
  StartWorkspace
} from "./types.ts";

export class StartError extends Error {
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

export class StartStore {
  workspaces = new Map<string, StartWorkspace>();
  savedAddresses = new Map<string, StartSavedAddress>();
  private orderIdsByOrg = new Map<string, Set<string>>();
  private documentIdsByOrg = new Map<string, Set<string>>();
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private documents: DocumentsStore;
  private finance: FinanceStore;
  private routing: RoutingStore;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    documents: DocumentsStore = documentsStore,
    finance: FinanceStore = financeStore,
    routing: RoutingStore = routingStore
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.documents = documents;
    this.finance = finance;
    this.routing = routing;
  }

  onboard(input: StartOnboardingInput): StartOnboardingResult {
    if (!input.organizationName?.trim()) throw new StartError("START_ORGANIZATION_NAME_REQUIRED", "organizationName is required");
    if (!input.adminEmail?.trim()) throw new StartError("START_ADMIN_EMAIL_REQUIRED", "adminEmail is required");
    if (!input.adminFullName?.trim()) throw new StartError("START_ADMIN_NAME_REQUIRED", "adminFullName is required");
    if (!input.adminPassword?.trim()) throw new StartError("START_ADMIN_PASSWORD_REQUIRED", "adminPassword is required");
    const auth = this.core.createOrganization({
      organizationName: input.organizationName,
      legalName: input.legalName,
      inn: input.inn,
      kpp: input.kpp,
      ogrn: input.ogrn,
      legalAddress: input.legalAddress,
      ownerPosition: input.ownerPosition,
      adminEmail: input.adminEmail,
      adminFullName: input.adminFullName,
      adminPassword: input.adminPassword,
      timezone: input.timezone
    });
    const workspace = this.createWorkspace(auth.organization.id, input.planCode ?? "trial");
    return { auth, workspace: clone(workspace) };
  }

  getWorkspace(actor: Actor) {
    return clone(this.ensureWorkspace(actor));
  }

  listSavedAddresses(actor: Actor) {
    this.ensureWorkspace(actor);
    return [...this.savedAddresses.values()]
      .filter((address) => address.organizationId === actor.organization.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  async suggestAddresses(actor: Actor, query: string): Promise<StartAddressSuggestion[]> {
    this.ensureWorkspace(actor);
    const normalizedQuery = normalizeText(query);
    const savedAddresses = this.listSavedAddresses(actor);
    const saved = savedAddresses
      .filter((address) => normalizedQuery.length < 2 || normalizeText(`${address.label} ${address.originalText} ${address.normalizedText}`).includes(normalizedQuery))
      .map((address): StartAddressSuggestion => ({
        label: address.label,
        normalizedText: address.normalizedText,
        city: address.city,
        lat: address.lat,
        lon: address.lon,
        confidence: address.confidence ?? 0.9,
        source: "saved",
        savedAddressId: address.id
      }));
    if (normalizedQuery.length < 2) return saved.slice(0, 8);
    const geocoder = await this.routing.suggest(actor, query);
    const geocoderSuggestions = geocoder.map((suggestion): StartAddressSuggestion => ({
      label: suggestion.label,
      normalizedText: suggestion.normalizedText,
      city: cityFromAddress(suggestion.normalizedText),
      lat: suggestion.lat,
      lon: suggestion.lon,
      confidence: suggestion.confidence,
      source: "geocoder"
    }));
    return [...saved, ...geocoderSuggestions].slice(0, 8);
  }

  async saveAddress(actor: Actor, input: SaveStartAddressInput) {
    const workspace = this.ensureWorkspace(actor);
    this.assertLimit(actor, "savedAddresses", this.listSavedAddresses(actor).length + 1);
    const addressText = input.addressText?.trim();
    if (!addressText) throw new StartError("START_ADDRESS_TEXT_REQUIRED", "addressText is required");
    const geocode = await this.routing.geocode(actor, addressText);
    const at = nowIso();
    const saved: StartSavedAddress = {
      id: createId("sadr"),
      organizationId: actor.organization.id,
      label: input.label?.trim() || cityFromAddress(geocode.normalizedText) || addressText,
      originalText: addressText,
      normalizedText: geocode.normalizedText,
      city: cityFromAddress(geocode.normalizedText),
      lat: geocode.lat,
      lon: geocode.lon,
      confidence: geocode.confidence,
      source: geocode.requiresConfirmation ? "manual" : "geocoder",
      usage: input.usage ?? "both",
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.savedAddresses.set(saved.id, saved);
    this.touchWorkspace(workspace, actor);
    return clone(saved);
  }

  async quickSetup(actor: Actor, input: StartQuickSetupInput): Promise<StartQuickSetupResult> {
    const workspace = this.ensureWorkspace(actor);
    let vehicle: Vehicle | undefined;
    let driver: Driver | undefined;
    let customer: Counterparty | undefined;
    const addresses = input.addresses ?? [];
    if (addresses.some((address) => !address.addressText?.trim())) {
      throw new StartError("START_ADDRESS_TEXT_REQUIRED", "addressText is required");
    }
    const addressesToSave = addresses.filter((address) => address.addressText?.trim()).length;
    if (addressesToSave > 0) {
      this.assertLimit(actor, "savedAddresses", this.listSavedAddressesForOrg(actor.organization.id).length + addressesToSave);
    }
    if (input.vehicle?.plateNumber) {
      this.assertLimit(actor, "vehicles", this.masterData.listVehicles(actor).length + 1);
      vehicle = this.masterData.createVehicle(actor, {
        plateNumber: input.vehicle.plateNumber,
        brand: input.vehicle.brand,
        model: input.vehicle.model,
        capacityKg: input.vehicle.capacityKg,
        volumeM3: input.vehicle.volumeM3
      });
    }
    if (input.driver?.fullName) {
      driver = this.masterData.createDriver(actor, {
        fullName: input.driver.fullName,
        phone: input.driver.phone,
        licenseNumber: input.driver.licenseNumber
      });
    }
    if (input.customer?.name) {
      customer = this.masterData.createCounterparty(actor, {
        name: input.customer.name,
        inn: input.customer.inn,
        contactPhone: input.customer.phone,
        type: "customer"
      });
    }
    const savedAddresses: StartSavedAddress[] = [];
    for (const address of addresses) {
      savedAddresses.push(await this.saveAddress(actor, address));
    }
    workspace.completedSteps.quickSetup = true;
    this.touchWorkspace(workspace, actor);
    return {
      workspace: clone(workspace),
      vehicle: vehicle ? clone(vehicle) : undefined,
      driver: driver ? clone(driver) : undefined,
      customer: customer ? clone(customer) : undefined,
      savedAddresses
    };
  }

  async createFirstOrder(actor: Actor, input: StartFirstOrderInput): Promise<StartFirstOrderResult> {
    const workspace = this.ensureWorkspace(actor);
    const orderIds = this.getOrderIds(actor.organization.id);
    this.assertLimit(actor, "orders", orderIds.size + 1);
    const loadingAddress = input.loadingAddress?.trim();
    const unloadingAddress = input.unloadingAddress?.trim();
    if (!loadingAddress) throw new StartError("START_LOADING_ADDRESS_REQUIRED", "loadingAddress is required");
    if (!unloadingAddress) throw new StartError("START_UNLOADING_ADDRESS_REQUIRED", "unloadingAddress is required");
    if (input.saveAddresses) {
      this.assertLimit(actor, "savedAddresses", this.listSavedAddressesForOrg(actor.organization.id).length + 2);
      await this.saveAddress(actor, { label: cityFromAddress(loadingAddress) ?? "Загрузка", addressText: loadingAddress, usage: "loading" });
      await this.saveAddress(actor, { label: cityFromAddress(unloadingAddress) ?? "Выгрузка", addressText: unloadingAddress, usage: "unloading" });
    }
    let customerId: string | undefined;
    if (input.customerName?.trim()) {
      customerId = this.findOrCreateCustomer(actor, input.customerName).id;
    }
    const order = this.tms.createOrder(actor, {
      customerId,
      plannedStartAt: input.plannedStartAt,
      plannedEndAt: input.plannedEndAt,
      priceAmount: input.priceAmount,
      priceCurrency: input.priceCurrency ?? "RUB",
      cargo: {
        name: input.cargoName ?? "Груз",
        weightKg: input.cargoWeightKg
      },
      points: [
        { type: "loading", addressText: loadingAddress },
        { type: "unloading", addressText: unloadingAddress }
      ]
    });
    let vehicle: Vehicle | undefined;
    let driver: Driver | undefined;
    if (input.vehicleId || input.driverId) {
      this.tms.createAssignment(actor, order.order.id, { vehicleId: input.vehicleId, driverId: input.driverId });
      const details = this.requireOrder(actor, order.order.id);
      vehicle = input.vehicleId ? this.masterData.listVehicles(actor, true).find((item) => item.id === input.vehicleId) : undefined;
      driver = input.driverId ? this.masterData.listDrivers(actor, true).find((item) => item.id === input.driverId) : undefined;
      order.assignments = details.assignments;
    }
    orderIds.add(order.order.id);
    workspace.completedSteps.firstOrder = true;
    this.touchWorkspace(workspace, actor);
    return {
      workspace: clone(workspace),
      order: clone(order),
      vehicle: vehicle ? clone(vehicle) : undefined,
      driver: driver ? clone(driver) : undefined
    };
  }

  createOneClickDocument(actor: Actor, orderId: string, input: StartOneClickDocumentInput = {}) {
    const workspace = this.ensureWorkspace(actor);
    this.requireOrder(actor, orderId);
    const documentIds = this.getDocumentIds(actor.organization.id);
    this.assertLimit(actor, "documents", documentIds.size + 1);
    const generated = input.type === "contract_request"
      ? this.documents.generateDocument(actor, orderId, { type: "contract_request" })
      : this.documents.generateWaybill(actor, orderId);
    documentIds.add(generated.document.id);
    if (input.createInvoice) {
      const existing = this.finance.listInvoices(actor, { orderId });
      if (existing.length === 0) this.finance.createInvoice(actor, orderId, {});
    }
    workspace.completedSteps.firstDocument = true;
    this.touchWorkspace(workspace, actor);
    return {
      workspace: clone(workspace),
      order: this.requireOrder(actor, orderId),
      document: clone(generated.document),
      finance: this.finance.getOrderFinance(actor, orderId)
    };
  }

  getFinanceDashboard(actor: Actor): StartFinanceDashboard {
    const workspace = this.ensureWorkspace(actor);
    const rows = this.tms.listOrders(actor).map((order) => {
      const finance = this.finance.getOrderFinance(actor, order.id);
      return {
        orderId: finance.orderId,
        orderNumber: finance.orderNumber,
        priceAmount: finance.priceAmount,
        invoicesAmount: finance.invoicesAmount,
        paidAmount: finance.paidAmount,
        receivableAmount: finance.receivableAmount,
        marginAmount: finance.marginAmount,
        currency: finance.currency
      };
    });
    const currency = rows[0]?.currency ?? "RUB";
    return {
      workspace: clone(workspace),
      totals: {
        orders: rows.length,
        priceAmount: roundMoney(rows.reduce((sum, row) => sum + row.priceAmount, 0)),
        invoicesAmount: roundMoney(rows.reduce((sum, row) => sum + row.invoicesAmount, 0)),
        paidAmount: roundMoney(rows.reduce((sum, row) => sum + row.paidAmount, 0)),
        receivableAmount: roundMoney(rows.reduce((sum, row) => sum + row.receivableAmount, 0)),
        marginAmount: roundMoney(rows.reduce((sum, row) => sum + row.marginAmount, 0)),
        currency
      },
      rows
    };
  }

  recommendReturnLoads(actor: Actor, orderId: string): StartReturnLoadRecommendation[] {
    this.ensureWorkspace(actor);
    const order = this.requireOrder(actor, orderId);
    const loadingCity = cityFromOrder(order, "loading");
    const unloadingCity = cityFromOrder(order, "unloading");
    if (!unloadingCity) throw new StartError("START_RETURN_CITY_UNKNOWN", "Order unloading city is required for return-load recommendations");
    const candidates = this.tms.listOrders(actor)
      .filter((candidate) => candidate.id !== orderId)
      .filter((candidate) => candidate.status === "draft" || candidate.status === "ready")
      .map((candidate) => this.tms.getOrder(actor, candidate.id))
      .filter((candidate): candidate is OrderDetails => Boolean(candidate))
      .filter((candidate) => !candidate.assignments.some((assignment) => assignment.vehicleId))
      .filter((candidate) => normalizeText(cityFromOrder(candidate, "loading")) === normalizeText(unloadingCity))
      .map((candidate): StartReturnLoadRecommendation => ({
        id: createId("srl"),
        organizationId: actor.organization.id,
        source: "existing_order",
        orderId,
        candidateOrderId: candidate.order.id,
        loadingCity: cityFromOrder(candidate, "loading"),
        unloadingCity: cityFromOrder(candidate, "unloading"),
        score: normalizeText(cityFromOrder(candidate, "unloading")) === normalizeText(loadingCity) ? 95 : 75,
        reasons: [
          `Загрузка кандидата начинается в городе выгрузки текущего рейса: ${unloadingCity}`,
          candidate.order.plannedStartAt ? `Старт кандидата: ${candidate.order.plannedStartAt}` : "Можно уточнить дату обратной загрузки вручную"
        ],
        createdAt: nowIso()
      }));
    if (candidates.length > 0) return candidates.sort((a, b) => b.score - a.score).slice(0, 5);
    const savedTarget = this.listSavedAddresses(actor).find((address) => normalizeText(address.city) === normalizeText(loadingCity));
    return [{
      id: createId("srl"),
      organizationId: actor.organization.id,
      source: savedTarget ? "saved_address" : "market_stub",
      orderId,
      loadingCity: unloadingCity,
      unloadingCity: loadingCity,
      score: savedTarget ? 55 : 40,
      reasons: [
        `После выгрузки в ${unloadingCity} стоит искать обратную загрузку в сторону ${loadingCity ?? "домашнего региона"}`,
        savedTarget ? `Есть сохраненный адрес возврата: ${savedTarget.label}` : "Подходящих заявок в системе пока нет, создана рыночная подсказка"
      ],
      createdAt: nowIso()
    }];
  }

  getFeatureStatus(actor: Actor, feature: string) {
    const workspace = this.ensureWorkspace(actor);
    const enabled = feature === "integrations"
      ? workspace.limits.integrationsEnabled
      : feature === "advanced_planning"
        ? workspace.limits.advancedPlanningEnabled
        : true;
    return {
      feature,
      enabled,
      planCode: workspace.planCode,
      reason: enabled ? "Feature is available for this plan" : "Feature is disabled by the current tariff"
    };
  }

  private createWorkspace(organizationId: string, planCode: StartPlanCode): StartWorkspace {
    const existing = this.workspaces.get(organizationId);
    if (existing) return existing;
    const at = nowIso();
    const workspace: StartWorkspace = {
      id: createId("swk"),
      organizationId,
      planCode,
      trialStartedAt: at,
      trialEndsAt: daysFromNow(14),
      status: planCode === "trial" ? "trialing" : "active",
      limits: planLimits(planCode),
      usage: {
        orders: 0,
        vehicles: 0,
        documents: 0,
        savedAddresses: 0
      },
      completedSteps: {
        onboarded: true,
        quickSetup: false,
        firstOrder: false,
        firstDocument: false
      },
      createdAt: at,
      updatedAt: at
    };
    this.workspaces.set(organizationId, workspace);
    return workspace;
  }

  private ensureWorkspace(actor: Actor) {
    const workspace = this.workspaces.get(actor.organization.id) ?? this.createWorkspace(actor.organization.id, "trial");
    this.refreshUsage(actor, workspace);
    return workspace;
  }

  private refreshUsage(actor: Actor, workspace: StartWorkspace) {
    workspace.usage = {
      orders: this.getOrderIds(actor.organization.id).size,
      vehicles: this.masterData.listVehicles(actor).length,
      documents: this.getDocumentIds(actor.organization.id).size,
      savedAddresses: this.listSavedAddressesForOrg(actor.organization.id).length
    };
    if (workspace.status === "trialing" && Date.parse(workspace.trialEndsAt) < Date.now()) {
      workspace.status = "expired";
    }
    workspace.updatedAt = nowIso();
  }

  private touchWorkspace(workspace: StartWorkspace, actor: Actor) {
    this.refreshUsage(actor, workspace);
  }

  private assertLimit(actor: Actor, limit: keyof Pick<StartPlanLimits, "orders" | "vehicles" | "documents" | "savedAddresses">, nextValue: number) {
    const workspace = this.ensureWorkspace(actor);
    const max = workspace.limits[limit];
    if (nextValue > max) {
      throw new StartError("START_TRIAL_LIMIT_EXCEEDED", `Trial limit exceeded for ${limit}`, 409, {
        limit,
        max,
        current: nextValue - 1,
        planCode: workspace.planCode
      });
    }
  }

  private findOrCreateCustomer(actor: Actor, name: string) {
    const normalized = normalizeText(name);
    const existing = this.masterData.listCounterparties(actor).find((counterparty) => normalizeText(counterparty.name) === normalized);
    if (existing) return existing;
    return this.masterData.createCounterparty(actor, { name, type: "customer" });
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new StartError("START_ORDER_NOT_FOUND", "Order not found", 404);
    return order;
  }

  private getOrderIds(organizationId: string) {
    const existing = this.orderIdsByOrg.get(organizationId);
    if (existing) return existing;
    const created = new Set<string>();
    this.orderIdsByOrg.set(organizationId, created);
    return created;
  }

  private getDocumentIds(organizationId: string) {
    const existing = this.documentIdsByOrg.get(organizationId);
    if (existing) return existing;
    const created = new Set<string>();
    this.documentIdsByOrg.set(organizationId, created);
    return created;
  }

  private listSavedAddressesForOrg(organizationId: string) {
    return [...this.savedAddresses.values()].filter((address) => address.organizationId === organizationId);
  }
}

function planLimits(planCode: StartPlanCode): StartPlanLimits {
  if (planCode === "growth") {
    return { orders: 500, vehicles: 100, documents: 1000, savedAddresses: 300, integrationsEnabled: true, advancedPlanningEnabled: true };
  }
  if (planCode === "starter") {
    return { orders: 50, vehicles: 10, documents: 100, savedAddresses: 50, integrationsEnabled: false, advancedPlanningEnabled: true };
  }
  return { orders: 3, vehicles: 2, documents: 5, savedAddresses: 10, integrationsEnabled: false, advancedPlanningEnabled: false };
}

function cityFromOrder(order: OrderDetails, type: "loading" | "unloading") {
  return cityFromAddress(order.points.find((point) => point.type === type)?.addressText);
}

function cityFromAddress(address?: string) {
  return address?.split(",")[0]?.trim() || undefined;
}

function normalizeText(value?: string) {
  return value?.trim().toLowerCase() ?? "";
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const startStore = new StartStore();
