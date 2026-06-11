import type { LoginResult } from "../core/store.ts";
import type { Address, Counterparty, Driver, Vehicle } from "../master-data/types.ts";
import type { OrderDetails } from "../tms/types.ts";
import type { OrderDocument } from "../documents/types.ts";
import type { OrderFinanceSummary } from "../finance/types.ts";

export type StartPlanCode = "standard" | "trial" | "starter" | "growth";

export type StartPlanLimits = {
  orders: number;
  vehicles: number;
  documents: number;
  savedAddresses: number;
  integrationsEnabled: boolean;
  advancedPlanningEnabled: boolean;
};

export type StartWorkspace = {
  id: string;
  organizationId: string;
  planCode: StartPlanCode;
  trialStartedAt: string;
  trialEndsAt: string;
  status: "trialing" | "active" | "limited" | "expired";
  limits: StartPlanLimits;
  usage: {
    orders: number;
    vehicles: number;
    documents: number;
    savedAddresses: number;
  };
  completedSteps: {
    onboarded: boolean;
    quickSetup: boolean;
    firstOrder: boolean;
    firstDocument: boolean;
  };
  createdAt: string;
  updatedAt: string;
};

export type StartOnboardingInput = {
  organizationName?: string;
  legalName?: string;
  inn?: string;
  kpp?: string;
  ogrn?: string;
  legalAddress?: string;
  ownerPosition?: string;
  adminEmail?: string;
  adminFullName?: string;
  adminPassword?: string;
  timezone?: string;
  planCode?: StartPlanCode;
};

export type StartOnboardingResult = {
  auth: LoginResult;
  workspace: StartWorkspace;
};

export type StartSavedAddress = {
  id: string;
  organizationId: string;
  label: string;
  originalText: string;
  normalizedText: string;
  city?: string;
  lat?: number;
  lon?: number;
  confidence?: number;
  source: "manual" | "geocoder";
  usage: "loading" | "unloading" | "both";
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type SaveStartAddressInput = {
  label?: string;
  addressText?: string;
  usage?: StartSavedAddress["usage"];
};

export type StartAddressSuggestion = {
  label: string;
  normalizedText: string;
  city?: string;
  lat?: number;
  lon?: number;
  confidence: number;
  source: "saved" | "geocoder";
  savedAddressId?: string;
};

export type StartQuickSetupInput = {
  vehicle?: {
    plateNumber?: string;
    brand?: string;
    model?: string;
    capacityKg?: number;
    volumeM3?: number;
  };
  driver?: {
    fullName?: string;
    phone?: string;
    licenseNumber?: string;
  };
  customer?: {
    name?: string;
    inn?: string;
    phone?: string;
  };
  addresses?: SaveStartAddressInput[];
};

export type StartQuickSetupResult = {
  workspace: StartWorkspace;
  vehicle?: Vehicle;
  driver?: Driver;
  customer?: Counterparty;
  savedAddresses: StartSavedAddress[];
};

export type StartFirstOrderInput = {
  customerName?: string;
  loadingAddress?: string;
  unloadingAddress?: string;
  cargoName?: string;
  cargoWeightKg?: number;
  priceAmount?: number;
  priceCurrency?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
  vehicleId?: string;
  driverId?: string;
  saveAddresses?: boolean;
};

export type StartFirstOrderResult = {
  workspace: StartWorkspace;
  order: OrderDetails;
  vehicle?: Vehicle;
  driver?: Driver;
};

export type StartOneClickDocumentInput = {
  type?: "contract_request" | "waybill";
  createInvoice?: boolean;
};

export type StartOneClickDocumentResult = {
  workspace: StartWorkspace;
  order: OrderDetails;
  document: OrderDocument;
  finance: OrderFinanceSummary;
};

export type StartFinanceDashboard = {
  workspace: StartWorkspace;
  totals: {
    orders: number;
    priceAmount: number;
    invoicesAmount: number;
    paidAmount: number;
    receivableAmount: number;
    marginAmount: number;
    currency: string;
  };
  rows: Array<{
    orderId: string;
    orderNumber: string;
    priceAmount: number;
    invoicesAmount: number;
    paidAmount: number;
    receivableAmount: number;
    marginAmount: number;
    currency: string;
  }>;
};

export type StartReturnLoadRecommendation = {
  id: string;
  organizationId: string;
  source: "existing_order" | "market_stub" | "saved_address";
  orderId: string;
  candidateOrderId?: string;
  loadingCity?: string;
  unloadingCity?: string;
  score: number;
  reasons: string[];
  createdAt: string;
};
