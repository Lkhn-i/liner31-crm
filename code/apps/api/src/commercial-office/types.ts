import type { OrderCargo } from "../tms/types.ts";

export type CommercialPartyKind = "client" | "cargo_owner" | "carrier" | "partner";

export type CommercialCardStatus = "active" | "watch" | "blocked" | "archived";

export type CommercialAgreementStatus = "draft" | "active" | "paused" | "expired";

export type CommercialRateBasis = "spot" | "contract" | "tariff_grid";

export type CommercialTerms = {
  agreementNumber?: string;
  agreementStatus: CommercialAgreementStatus;
  rateBasis: CommercialRateBasis;
  rateAmount?: number;
  rateCurrency: string;
  paymentTerms?: string;
  paymentDelayDays?: number;
  specialRequirements: string[];
  marginTargetPercent?: number;
};

export type CommercialCrmCard = {
  id: string;
  organizationId: string;
  counterpartyId: string;
  partyKind: CommercialPartyKind;
  managerUserId?: string;
  status: CommercialCardStatus;
  tags: string[];
  terms: CommercialTerms;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateCommercialCardInput = {
  counterpartyId?: string;
  counterpartyName?: string;
  counterpartyInn?: string;
  partyKind: CommercialPartyKind;
  managerUserId?: string;
  status?: CommercialCardStatus;
  tags?: string[];
  terms?: Partial<CommercialTerms>;
  contactName?: string;
  contactPhone?: string;
};

export type UpdateCommercialCardInput = {
  partyKind?: CommercialPartyKind;
  managerUserId?: string;
  status?: CommercialCardStatus;
  tags?: string[];
  terms?: Partial<CommercialTerms>;
};

export type ClientRequestStatus = "new" | "qualified" | "converted" | "lost";

export type ClientRequestSource = "phone" | "email" | "messenger" | "web" | "manager";

export type ClientRequestDirection = {
  from: string;
  to: string;
};

export type ClientRequest = {
  id: string;
  organizationId: string;
  number: string;
  title: string;
  source: ClientRequestSource;
  status: ClientRequestStatus;
  cardId?: string;
  customerCounterpartyId?: string;
  cargoOwnerCounterpartyId?: string;
  managerUserId: string;
  direction: ClientRequestDirection;
  cargo?: OrderCargo;
  targetPriceAmount?: number;
  expectedCarrierCostAmount?: number;
  marginAmount?: number;
  marginPercent?: number;
  specialRequirements: string[];
  notes?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
  convertedOrderId?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  convertedAt?: string;
};

export type CreateClientRequestInput = {
  title?: string;
  source?: ClientRequestSource;
  cardId?: string;
  customerName?: string;
  customerInn?: string;
  customerCounterpartyId?: string;
  cargoOwnerCounterpartyId?: string;
  managerUserId?: string;
  direction?: Partial<ClientRequestDirection>;
  cargo?: OrderCargo;
  targetPriceAmount?: number;
  expectedCarrierCostAmount?: number;
  specialRequirements?: string[];
  notes?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
};

export type ConvertClientRequestInput = {
  number?: string;
  carrierCounterpartyId?: string;
  responsibleUserId?: string;
  note?: string;
};

export type InteractionSubjectType = CommercialPartyKind | "pre_order" | "order" | "load_order";

export type InteractionChannel = "call" | "email" | "messenger" | "meeting" | "system";

export type InteractionDirection = "inbound" | "outbound" | "internal";

export type CommercialInteraction = {
  id: string;
  organizationId: string;
  subjectType: InteractionSubjectType;
  cardId?: string;
  counterpartyId?: string;
  clientRequestId?: string;
  orderId?: string;
  loadOrderId?: string;
  channel: InteractionChannel;
  direction: InteractionDirection;
  summary: string;
  outcome?: string;
  nextActionAt?: string;
  createdByUserId: string;
  createdAt: string;
};

export type CreateCommercialInteractionInput = {
  subjectType: InteractionSubjectType;
  cardId?: string;
  counterpartyId?: string;
  clientRequestId?: string;
  orderId?: string;
  loadOrderId?: string;
  channel?: InteractionChannel;
  direction?: InteractionDirection;
  summary?: string;
  outcome?: string;
  nextActionAt?: string;
};

export type ClaimSubjectType = CommercialPartyKind | "order" | "load_order";

export type CommercialClaimStatus = "open" | "in_review" | "resolved" | "rejected";

export type CommercialClaimSeverity = "low" | "medium" | "high";

export type CommercialClaim = {
  id: string;
  organizationId: string;
  subjectType: ClaimSubjectType;
  cardId?: string;
  counterpartyId?: string;
  orderId?: string;
  loadOrderId?: string;
  title: string;
  description: string;
  severity: CommercialClaimSeverity;
  status: CommercialClaimStatus;
  resolution?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
};

export type CreateCommercialClaimInput = {
  subjectType: ClaimSubjectType;
  cardId?: string;
  counterpartyId?: string;
  orderId?: string;
  loadOrderId?: string;
  title?: string;
  description?: string;
  severity?: CommercialClaimSeverity;
};

export type UpdateCommercialClaimInput = {
  status?: CommercialClaimStatus;
  resolution?: string;
};

export type CommercialReportGroupBy = "client" | "direction" | "carrier" | "manager" | "margin";

export type CommercialReportRow = {
  key: string;
  label: string;
  requestsCount: number;
  convertedCount: number;
  ordersCount: number;
  revenueAmount: number;
  expectedCostAmount: number;
  marginAmount: number;
  marginPercent: number;
  openClaims: number;
};

export type CommercialReport = {
  type: "commercial";
  groupBy: CommercialReportGroupBy;
  generatedAt: string;
  rows: CommercialReportRow[];
  totals: Omit<CommercialReportRow, "key" | "label" | "marginPercent"> & { marginPercent: number };
};

export type CommercialOfficeWorkspace = {
  metrics: {
    cards: number;
    activeClients: number;
    carriers: number;
    openRequests: number;
    convertedRequests: number;
    openClaims: number;
    problemTrips: number;
    marginAmount: number;
    marginPercent: number;
  };
  cards: CommercialCrmCard[];
  requests: ClientRequest[];
  interactions: CommercialInteraction[];
  claims: CommercialClaim[];
  problemTrips: Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    openIncidents: number;
    managerUserId?: string;
  }>;
  reports: {
    byClient: CommercialReport;
    byDirection: CommercialReport;
    byCarrier: CommercialReport;
    byManager: CommercialReport;
    byMargin: CommercialReport;
  };
};
