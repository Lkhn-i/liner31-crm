import type { OrderCargo, OrderPointType } from "../tms/types.ts";

export const loadOrderStatuses = [
  "draft",
  "searching_transport",
  "responses_received",
  "carrier_selected",
  "converted",
  "cancelled"
] as const;

export type LoadOrderStatus = typeof loadOrderStatuses[number];

export const loadPriceModes = ["fixed", "auction", "price_offer"] as const;
export type LoadPriceMode = typeof loadPriceModes[number];

export const loadContours = ["private_network", "public_marketplace"] as const;
export type LoadContour = typeof loadContours[number];

export const partnerContours = ["private_network", "public_marketplace"] as const;
export type PartnerContour = typeof partnerContours[number];

export const partnerStatuses = ["active", "paused", "blocked"] as const;
export type PartnerStatus = typeof partnerStatuses[number];

export const transportOfferStatuses = ["available", "reserved", "assigned", "withdrawn"] as const;
export type TransportOfferStatus = typeof transportOfferStatuses[number];

export const carrierResponseKinds = ["response", "auction_bid", "price_offer"] as const;
export type CarrierResponseKind = typeof carrierResponseKinds[number];

export const carrierResponseStatuses = ["new", "shortlisted", "winner", "rejected", "withdrawn"] as const;
export type CarrierResponseStatus = typeof carrierResponseStatuses[number];

export const selectionPlanStatuses = ["draft", "selected", "converted", "cancelled"] as const;
export type SelectionPlanStatus = typeof selectionPlanStatuses[number];

export const selectionCandidateTypes = ["response", "offer"] as const;
export type SelectionCandidateType = typeof selectionCandidateTypes[number];

export type LoadOrderPoint = {
  id: string;
  organizationId: string;
  orderId: string;
  type: OrderPointType;
  sequence: number;
  addressText: string;
  plannedArrivalFrom?: string;
  plannedArrivalTo?: string;
  contactName?: string;
  contactPhone?: string;
  createdAt: string;
  updatedAt: string;
};

export type LoadOrder = {
  id: string;
  organizationId: string;
  number: string;
  source: "manual" | "marketplace" | "api";
  title: string;
  status: LoadOrderStatus;
  contour: LoadContour;
  priceMode: LoadPriceMode;
  cargoOwnerId?: string;
  cargoOwnerName?: string;
  priceAmount?: number;
  priceCurrency: string;
  auctionStepAmount?: number;
  availableFrom?: string;
  availableTo?: string;
  contactMasked?: string;
  notes?: string;
  cargo?: OrderCargo;
  selectedResponseId?: string;
  selectedOfferId?: string;
  selectedPartnerOrganizationId?: string;
  convertedOrderId?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type PartnerOrganization = {
  id: string;
  organizationId: string;
  counterpartyId?: string;
  name: string;
  contour: PartnerContour;
  status: PartnerStatus;
  contactName?: string;
  contactPhoneMasked?: string;
  inviteEmail?: string;
  rating: number;
  completedTrips: number;
  delayedTrips: number;
  createdAt: string;
  updatedAt: string;
};

export type AvailableTransportOffer = {
  id: string;
  organizationId: string;
  partnerOrganizationId?: string;
  vehiclePlateNumber?: string;
  trailerPlateNumber?: string;
  driverName?: string;
  loadingCity?: string;
  unloadingCity?: string;
  availableFrom?: string;
  availableTo?: string;
  capacityKg?: number;
  askAmount?: number;
  currency: string;
  trackingAvailable: boolean;
  status: TransportOfferStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type CarrierResponse = {
  id: string;
  organizationId: string;
  orderId: string;
  partnerOrganizationId?: string;
  availableTransportOfferId?: string;
  carrierName: string;
  kind: CarrierResponseKind;
  status: CarrierResponseStatus;
  priceAmount: number;
  currency: string;
  trackingAvailable: boolean;
  validUntil?: string;
  message?: string;
  createdAt: string;
  updatedAt: string;
};

export type WatchedLoadOrder = {
  id: string;
  organizationId: string;
  orderId: string;
  userId: string;
  note?: string;
  createdAt: string;
};

export type ForwardingSelectionCandidate = {
  candidateId: string;
  candidateType: SelectionCandidateType;
  partnerOrganizationId?: string;
  partnerName: string;
  priceAmount?: number;
  currency: string;
  rating: number;
  trackingAvailable: boolean;
  transportLabel: string;
  score: number;
  reasons: string[];
};

export type ForwardingSelectionPlan = {
  id: string;
  organizationId: string;
  orderId: string;
  status: SelectionPlanStatus;
  selectedCandidateId?: string;
  selectedCandidateType?: SelectionCandidateType;
  selectedPartnerOrganizationId?: string;
  hiredAmount?: number;
  currency: string;
  notes?: string;
  candidates: ForwardingSelectionCandidate[];
  internalOrderId?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  convertedAt?: string;
};

export type LoadOrderDetails = {
  order: LoadOrder;
  points: LoadOrderPoint[];
  responses: CarrierResponse[];
  watches: WatchedLoadOrder[];
  selectionPlans: ForwardingSelectionPlan[];
};

export type WatchedLoadOrderSummary = {
  watch: WatchedLoadOrder;
  order: LoadOrder;
};

export type CreateLoadOrderInput = {
  number?: string;
  source?: LoadOrder["source"];
  title?: string;
  contour?: LoadContour;
  priceMode?: LoadPriceMode;
  cargoOwnerId?: string;
  cargoOwnerName?: string;
  priceAmount?: number;
  priceCurrency?: string;
  auctionStepAmount?: number;
  availableFrom?: string;
  availableTo?: string;
  contactMasked?: string;
  notes?: string;
  cargo?: OrderCargo;
  points?: Array<{
    type: OrderPointType;
    addressText: string;
    plannedArrivalFrom?: string;
    plannedArrivalTo?: string;
    contactName?: string;
    contactPhone?: string;
  }>;
};

export type CreatePartnerOrganizationInput = {
  counterpartyId?: string;
  name?: string;
  contour?: PartnerContour;
  status?: PartnerStatus;
  contactName?: string;
  contactPhoneMasked?: string;
  inviteEmail?: string;
  rating?: number;
  completedTrips?: number;
  delayedTrips?: number;
};

export type CreateAvailableTransportOfferInput = {
  partnerOrganizationId?: string;
  vehiclePlateNumber?: string;
  trailerPlateNumber?: string;
  driverName?: string;
  loadingCity?: string;
  unloadingCity?: string;
  availableFrom?: string;
  availableTo?: string;
  capacityKg?: number;
  askAmount?: number;
  currency?: string;
  trackingAvailable?: boolean;
  notes?: string;
};

export type CreateCarrierResponseInput = {
  partnerOrganizationId?: string;
  availableTransportOfferId?: string;
  carrierName?: string;
  kind?: CarrierResponseKind;
  priceAmount?: number;
  currency?: string;
  trackingAvailable?: boolean;
  validUntil?: string;
  message?: string;
};

export type WatchLoadOrderInput = {
  note?: string;
};

export type CreateSelectionPlanInput = {
  notes?: string;
};

export type SelectResponseInput = {
  note?: string;
};

export type SelectSelectionCandidateInput = {
  candidateId?: string;
  candidateType?: SelectionCandidateType;
  note?: string;
};

export type ConvertLoadOrderInput = {
  number?: string;
  responsibleUserId?: string;
  note?: string;
};
