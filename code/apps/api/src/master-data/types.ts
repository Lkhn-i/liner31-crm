export type MasterStatus = "active" | "inactive" | "maintenance" | "blocked" | "archived";

export type BaseMasterEntity = {
  id: string;
  organizationId: string;
  status: MasterStatus;
  externalIds: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
};

export type Vehicle = BaseMasterEntity & {
  plateNumber: string;
  vin?: string;
  brand?: string;
  model?: string;
  vehicleType?: string;
  capacityKg?: number;
  volumeM3?: number;
  trackerId?: string;
  groupId?: string;
  columnId?: string;
};

export type Trailer = BaseMasterEntity & {
  plateNumber: string;
  trailerType?: string;
  capacityKg?: number;
  volumeM3?: number;
};

export type Driver = BaseMasterEntity & {
  fullName: string;
  phone?: string;
  licenseNumber?: string;
  userId?: string;
};

export type VehicleGroup = {
  id: string;
  organizationId: string;
  name: string;
  status: MasterStatus;
  createdAt: string;
  updatedAt: string;
};

export type TransportColumn = {
  id: string;
  organizationId: string;
  name: string;
  dispatcherUserId?: string;
  status: MasterStatus;
  createdAt: string;
  updatedAt: string;
};

export type Coupling = {
  id: string;
  organizationId: string;
  vehicleId: string;
  trailerId?: string;
  driverId?: string;
  status: MasterStatus;
  validFrom?: string;
  validTo?: string;
  createdAt: string;
  updatedAt: string;
};

export type CounterpartyType = "customer" | "shipper" | "consignee" | "carrier" | "supplier";

export type CounterpartyChangeAction =
  | "created"
  | "updated"
  | "archived"
  | "dedup_upserted"
  | "carrier_blocked"
  | "carrier_unblocked"
  | "carrier_quality_recalculated"
  | "carrier_correction_rule_added";

export type CounterpartyChangeEvent = {
  id: string;
  organizationId: string;
  counterpartyId: string;
  actorUserId: string;
  action: CounterpartyChangeAction;
  changes: Record<string, { from: unknown; to: unknown }>;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type CarrierBlockReasonCode =
  | "documents_expired"
  | "payment_risk"
  | "quality_incidents"
  | "manual_compliance"
  | "duplicate_card"
  | "other";

export type CarrierBlockReason = {
  id: string;
  code: CarrierBlockReasonCode;
  comment?: string;
  createdByUserId: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedByUserId?: string;
  resolutionComment?: string;
};

export type CarrierCorrectionRuleKind =
  | "duplicate_card"
  | "wrong_legal_entity"
  | "wrong_type"
  | "bad_import"
  | "manual_cleanup";

export type CarrierCorrectionRuleAction =
  | "merge_into_existing"
  | "archive_duplicate"
  | "convert_type"
  | "keep_with_note";

export type CarrierCorrectionRule = {
  id: string;
  kind: CarrierCorrectionRuleKind;
  action: CarrierCorrectionRuleAction;
  targetCounterpartyId?: string;
  reason: string;
  createdByUserId: string;
  createdAt: string;
  appliedAt?: string;
};

export type CarrierQualityScoreSnapshot = {
  score: number;
  grade: "A" | "B" | "C" | "D" | "BLOCKED";
  calculatedAt: string;
  reasons: string[];
  metrics: Record<string, number>;
};

export type CarrierProfileState = {
  blockReasons: CarrierBlockReason[];
  correctionRules: CarrierCorrectionRule[];
  qualityScore?: CarrierQualityScoreSnapshot;
};

export type Counterparty = BaseMasterEntity & {
  name: string;
  inn?: string;
  kpp?: string;
  type: CounterpartyType;
  contactName?: string;
  contactPhone?: string;
  carrierProfile?: CarrierProfileState;
};

export type Address = {
  id: string;
  organizationId: string;
  originalText: string;
  normalizedText: string;
  lat?: number;
  lon?: number;
  confidence?: number;
  source: "manual" | "geocoder" | "import";
  status: MasterStatus;
  createdAt: string;
  updatedAt: string;
};

export type CounterpartyPoint = {
  id: string;
  organizationId: string;
  counterpartyId: string;
  name: string;
  addressId: string;
  contactName?: string;
  contactPhone?: string;
  status: MasterStatus;
  createdAt: string;
  updatedAt: string;
};

export type Geofence = {
  id: string;
  organizationId: string;
  name: string;
  type: "circle" | "polygon";
  purpose: "counterparty_point" | "custom_point" | "danger_zone" | "unstable_zone";
  centerLat?: number;
  centerLon?: number;
  radiusM?: number;
  geometry?: unknown;
  status: MasterStatus;
  createdAt: string;
  updatedAt: string;
};

export type ImportEntityType = "vehicles" | "trailers" | "drivers" | "counterparties" | "addresses";

export type ImportRow = Record<string, unknown>;

export type ImportRowError = {
  rowNumber: number;
  code: string;
  message: string;
  field?: string;
};

export type ImportJob = {
  id: string;
  organizationId: string;
  entityType: ImportEntityType;
  status: "success" | "partial_success" | "failed";
  rowsTotal: number;
  rowsSuccess: number;
  rowsFailed: number;
  errors: ImportRowError[];
  createdAt: string;
};

export type MasterEntityName =
  | "vehicles"
  | "trailers"
  | "drivers"
  | "vehicle-groups"
  | "transport-columns"
  | "couplings"
  | "counterparties"
  | "addresses"
  | "counterparty-points"
  | "geofences";
