import type { OrderPointType } from "../tms/types.ts";

export type SyncSystemType = "1c" | "erp" | "file_api";
export type SyncSystemTransport = "api" | "file";
export type SyncSystemStatus = "active" | "paused" | "disabled";

export type SyncSystem = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: SyncSystemType;
  transport: SyncSystemTransport;
  baseUrl?: string;
  folderPath?: string;
  authType: "none" | "basic" | "token";
  secretRefs: Record<string, string>;
  settings: Record<string, unknown>;
  status: SyncSystemStatus;
  createdAt: string;
  updatedAt: string;
};

export type SyncSystemInput = {
  code?: string;
  name?: string;
  type?: SyncSystemType;
  transport?: SyncSystemTransport;
  baseUrl?: string;
  folderPath?: string;
  authType?: SyncSystem["authType"];
  secrets?: Record<string, string>;
  settings?: Record<string, unknown>;
  status?: SyncSystemStatus;
};

export type SyncDirection = "import" | "export";
export type ImportEntityType = "vehicles" | "trailers" | "drivers" | "orders";
export type ExportEntityType = "order_statuses" | "execution_facts";
export type SyncEntityType = ImportEntityType | ExportEntityType;
export type MappingEntityType = "vehicle" | "trailer" | "driver" | "counterparty" | "order";
export type SyncTaskStatus = "queued" | "running" | "success" | "partial_success" | "failed";

export type ExternalMapping = {
  id: string;
  organizationId: string;
  systemId: string;
  entityType: MappingEntityType;
  externalId: string;
  internalId: string;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
};

export type SyncObjectError = {
  rowNumber?: number;
  externalId?: string;
  code: string;
  message: string;
  field?: string;
};

export type SyncTask = {
  id: string;
  organizationId: string;
  systemId: string;
  direction: SyncDirection;
  entityType: SyncEntityType;
  status: SyncTaskStatus;
  attempts: number;
  maxAttempts: number;
  idempotencyKey?: string;
  externalObjectId?: string;
  payload: Record<string, unknown>;
  result?: SyncTaskResult;
  errors: SyncObjectError[];
  deadLetterId?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
};

export type SyncTaskResult = {
  rowsTotal: number;
  rowsSuccess: number;
  rowsFailed: number;
  created: number;
  updated: number;
  exported: number;
  rows?: Record<string, unknown>[];
  pushed?: boolean;
};

export type SyncLogEntry = {
  id: string;
  organizationId: string;
  systemId: string;
  taskId?: string;
  direction: SyncDirection;
  entityType: SyncEntityType;
  status: "success" | "failed";
  externalId?: string;
  internalId?: string;
  message: string;
  error?: SyncObjectError;
  payload?: Record<string, unknown>;
  createdAt: string;
};

export type VehicleImportRow = {
  externalId: string;
  plateNumber: string;
  vin?: string;
  brand?: string;
  model?: string;
  vehicleType?: string;
  capacityKg?: number;
  volumeM3?: number;
};

export type TrailerImportRow = {
  externalId: string;
  plateNumber: string;
  trailerType?: string;
  capacityKg?: number;
  volumeM3?: number;
};

export type DriverImportRow = {
  externalId: string;
  fullName: string;
  phone?: string;
  licenseNumber?: string;
};

export type OrderPointImportRow = {
  type: OrderPointType;
  addressText: string;
  plannedArrivalFrom?: string;
  plannedArrivalTo?: string;
  lat?: number;
  lon?: number;
  contactName?: string;
  contactPhone?: string;
};

export type OrderImportRow = {
  externalId: string;
  number?: string;
  customerExternalId?: string;
  customerName?: string;
  plannedStartAt?: string;
  plannedEndAt?: string;
  priceAmount?: number;
  priceCurrency?: string;
  cargo?: {
    name: string;
    weightKg?: number;
    volumeM3?: number;
    places?: number;
    temperatureMode?: string;
    hazardClass?: string;
  };
  points?: OrderPointImportRow[];
  vehicleExternalId?: string;
  trailerExternalId?: string;
  driverExternalId?: string;
};

export type ImportRowsInput = {
  rows: Record<string, unknown>[];
  maxAttempts?: number;
  idempotencyKey?: string;
  externalObjectId?: string;
};

export type ExportRowsInput = {
  orderIds?: string[];
  maxAttempts?: number;
  idempotencyKey?: string;
  externalObjectId?: string;
};

export type RetryTaskInput = {
  payload?: Record<string, unknown>;
  maxAttempts?: number;
};

export type AdapterPullResult = {
  rows: Record<string, unknown>[];
};

export type AdapterPushResult = {
  accepted: number;
  reference?: string;
};

export interface IntegrationAdapter {
  kind: SyncSystemTransport;
  pull(system: SyncSystem, entityType: ImportEntityType): Promise<AdapterPullResult>;
  push(system: SyncSystem, entityType: ExportEntityType, rows: Record<string, unknown>[]): Promise<AdapterPushResult>;
}

export type DeliveryChannel = "email" | "push";
export type DeliveryProviderTransport = "api";
export type DeliveryProviderStatus = "draft" | "active" | "error" | "disabled";

export type DeliveryProvider = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  channel: DeliveryChannel;
  transport: DeliveryProviderTransport;
  baseUrl?: string;
  authType: "none" | "token";
  secretRef?: string;
  settings: Record<string, unknown>;
  status: DeliveryProviderStatus;
  lastCheckedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type DeliveryProviderInput = {
  code?: string;
  name?: string;
  channel?: DeliveryChannel;
  transport?: DeliveryProviderTransport;
  baseUrl?: string;
  authType?: DeliveryProvider["authType"];
  secret?: string;
  settings?: Record<string, unknown>;
  status?: DeliveryProviderStatus;
};

export type DeliveryProviderTestInput = {
  recipient?: string;
  subject?: string;
  title?: string;
  body?: string;
  simulateError?: boolean;
};

export type DeliverySendInput = {
  recipient?: string;
  subject?: string;
  title?: string;
  body?: string;
  idempotencyKey?: string;
  maxAttempts?: number;
  simulateError?: boolean;
  metadata?: Record<string, unknown>;
  topic?: string;
  sourceType?: string;
  sourceId?: string;
  taskId?: string;
};

export type DeliveryAttemptAction = "test" | "send" | "replay";
export type DeliveryAttemptStatus = "success" | "failed";

export type DeliveryAttempt = {
  id: string;
  organizationId: string;
  providerId?: string;
  channel: DeliveryChannel;
  action: DeliveryAttemptAction;
  recipient: string;
  subject?: string;
  title?: string;
  body: string;
  idempotencyKey?: string;
  attempts: number;
  maxAttempts: number;
  status: DeliveryAttemptStatus;
  providerMessageId?: string;
  errorMessage?: string;
  deadLetterId?: string;
  topic?: string;
  sourceType?: string;
  sourceId?: string;
  taskId?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type DeliveryProviderTestResult = {
  ok: boolean;
  status: DeliveryProviderStatus;
  message: string;
  checkedAt: string;
};

export type DeliverySendResult = {
  providerMessageId: string;
  message: string;
};

export type IntegrationDeadLetterSource = "sync_task" | "delivery_attempt";
export type IntegrationDeadLetterStatus = "open" | "replayed" | "resolved";

export type IntegrationDeadLetter = {
  id: string;
  organizationId: string;
  sourceType: IntegrationDeadLetterSource;
  sourceId: string;
  systemId?: string;
  providerId?: string;
  reasonCode: string;
  message: string;
  payload: Record<string, unknown>;
  status: IntegrationDeadLetterStatus;
  replayCount: number;
  lastReplayedAt?: string;
  replayedTaskId?: string;
  replayedAttemptId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ReplayDeadLetterInput = {
  payload?: Record<string, unknown>;
  recipient?: string;
  subject?: string;
  title?: string;
  body?: string;
  idempotencyKey?: string;
  maxAttempts?: number;
  simulateError?: boolean;
  metadata?: Record<string, unknown>;
};

export type IntegrationActivitySeverity = "info" | "success" | "warning" | "error";

export type IntegrationActivity = {
  id: string;
  organizationId: string;
  source: "integrations" | "tracking" | "documents";
  category: string;
  provider?: string;
  systemId?: string;
  taskId?: string;
  providerId?: string;
  documentId?: string;
  orderId?: string;
  vehicleId?: string;
  severity: IntegrationActivitySeverity;
  status: string;
  message: string;
  createdAt: string;
  details: Record<string, unknown>;
};

export type IntegrationMonitoringOverview = {
  totals: {
    activeSystems: number;
    queuedTasks: number;
    failedTasks: number;
    openDeadLetters: number;
    activeDeliveryProviders: number;
    failingDeliveryProviders: number;
    alerts: number;
  };
  alerts: IntegrationActivity[];
  latest: IntegrationActivity[];
};
