export type TrackingSource = "mobile" | "tracker" | "egts" | "monitoring_adapter" | "relay";

export type TrackerStatus = "active" | "inactive" | "blocked" | "archived";

export type SensorValue = string | number | boolean | null;

export type SensorPayload = Record<string, SensorValue>;

export type Tracker = {
  id: string;
  organizationId: string;
  externalId: string;
  provider: string;
  label: string;
  status: TrackerStatus;
  providerConnectionId?: string;
  vehicleId?: string;
  lastSeenAt?: string;
  lastProviderPullAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProviderConnectionStatus = "draft" | "active" | "error" | "disabled";
export type MonitoringProviderAuthType = "api_token" | "login_password" | "oauth";

export type MonitoringProviderConnection = {
  id: string;
  organizationId: string;
  provider: string;
  providerVariant?: string;
  name: string;
  baseUrl?: string;
  authType?: MonitoringProviderAuthType;
  username?: string;
  credentialsRef?: string;
  status: ProviderConnectionStatus;
  lastCheckedAt?: string;
  lastSuccessfulPullAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type MonitoringProviderConnectionInput = {
  provider?: string;
  providerVariant?: string;
  name?: string;
  baseUrl?: string;
  authType?: MonitoringProviderAuthType;
  username?: string;
  password?: string;
  token?: string;
  status?: ProviderConnectionStatus;
};

export type SensorKind = "fuel" | "temperature" | "ignition" | "battery" | "speed" | "odometer" | "gsm" | "custom";

export type ProviderSensorInput = {
  externalId: string;
  name: string;
  type?: SensorKind;
  unit?: string;
  value?: SensorValue;
  capturedAt?: string;
};

export type TrackerSensor = {
  id: string;
  organizationId: string;
  trackerId: string;
  provider: string;
  externalId: string;
  name: string;
  type: SensorKind;
  unit?: string;
  status: "active" | "disabled";
  lastValue?: SensorValue;
  lastCapturedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type TrackerLogType = "connection" | "pull" | "sensor_sync" | "egts_relay" | "fallback" | "ingest";

export type TrackerLogStatus = "success" | "warning" | "error";

export type TrackerLog = {
  id: string;
  organizationId: string;
  trackerId?: string;
  providerConnectionId?: string;
  vehicleId?: string;
  type: TrackerLogType;
  status: TrackerLogStatus;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type TelemetryRawRecord = {
  id: string;
  organizationId: string;
  source: TrackingSource;
  provider?: string;
  trackerId?: string;
  externalTrackerId?: string;
  vehicleId?: string;
  orderId?: string;
  deviceId?: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
  status: "accepted" | "duplicate" | "rejected";
  errorCode?: string;
  errorMessage?: string;
  receivedAt: string;
};

export type TelemetryPoint = {
  id: string;
  organizationId: string;
  rawId: string;
  source: TrackingSource;
  provider?: string;
  trackerId?: string;
  vehicleId: string;
  orderId?: string;
  driverUserId?: string;
  deviceId?: string;
  lat: number;
  lon: number;
  speedKmh?: number;
  heading?: number;
  accuracyM?: number;
  sensors?: SensorPayload;
  capturedAt: string;
  receivedAt: string;
};

export type TrackingDiagnosticEvent = {
  id: string;
  organizationId: string;
  type:
    | "ingest_error"
    | "missing_data"
    | "duplicate"
    | "adapter_error"
    | "relay_stub"
    | "provider_connection"
    | "sensor_sync"
    | "provider_failure"
    | "mobile_fallback_used";
  severity: "info" | "warning" | "error";
  source?: TrackingSource;
  vehicleId?: string;
  orderId?: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type TelemetryIngestInput = {
  source?: TrackingSource;
  provider?: string;
  trackerId?: string;
  externalTrackerId?: string;
  vehicleId?: string;
  orderId?: string;
  driverUserId?: string;
  deviceId?: string;
  lat?: number;
  lon?: number;
  speedKmh?: number;
  heading?: number;
  accuracyM?: number;
  sensors?: SensorPayload;
  capturedAt?: string;
  dedupeKey?: string;
  payload?: Record<string, unknown>;
};

export type IngestResult = {
  status: "accepted" | "duplicate" | "rejected";
  raw: TelemetryRawRecord;
  point?: TelemetryPoint;
  duplicateOfPointId?: string;
};

export type TrackQuery = {
  from?: string;
  to?: string;
};

export type EgtsRelayFrame = {
  id: string;
  organizationId: string;
  status: "queued_stub" | "parsed";
  payload: Record<string, unknown>;
  telemetryPointId?: string;
  receivedAt: string;
};

export type ProviderConnectionTestResult = {
  ok: boolean;
  status: ProviderConnectionStatus;
  message: string;
  checkedAt: string;
};

export type ProviderPullResult = {
  provider: string;
  providerConnectionId: string;
  trackerId?: string;
  vehicleId?: string;
  pulled: number;
  accepted: number;
  duplicates: number;
  fallbackUsed: boolean;
  fallbackPoint?: TelemetryPoint;
  errorCode?: string;
  errorMessage?: string;
  results: IngestResult[];
};

export type MonitoringActivityEntry = {
  id: string;
  organizationId: string;
  provider?: string;
  connectionId?: string;
  trackerId?: string;
  vehicleId?: string;
  kind: "provider_connection" | "tracker_log" | "diagnostic";
  severity: "info" | "success" | "warning" | "error";
  status: string;
  message: string;
  createdAt: string;
  details: Record<string, unknown>;
};

export type VehicleConnectionStatus = {
  vehicleId: string;
  trackerId?: string;
  provider?: string;
  providerConnectionId?: string;
  providerConnectionStatus?: ProviderConnectionStatus;
  status: "connected" | "degraded" | "offline" | "mobile_fallback" | "not_configured";
  lastSeenAt?: string;
  lastProviderPointAt?: string;
  lastMobilePointAt?: string;
  fallbackSource?: "mobile";
  sensorCount: number;
  diagnosticsCount: number;
  message: string;
};

export type VehicleFleetLocation = {
  vehicle: {
    id: string;
    plateNumber: string;
    brand?: string;
    model?: string;
    vehicleType?: string;
    status: string;
  };
  latestPoint?: TelemetryPoint;
  connectionStatus: VehicleConnectionStatus;
  tracker?: {
    id: string;
    provider: string;
    externalId: string;
    label: string;
  };
  driver?: {
    id: string;
    fullName: string;
    phone?: string;
  };
  trailer?: {
    id: string;
    plateNumber: string;
    trailerType?: string;
  };
  activeOrder?: {
    id: string;
    number: string;
    status: string;
    cargoName?: string;
    customerId?: string;
    plannedEndAt?: string;
  };
  destination?: {
    addressText: string;
    lat?: number;
    lon?: number;
  };
  movement: {
    remainingKm?: number;
    remainingMin?: number;
    etaAt?: string;
    speedKmh?: number;
    fuelPercent?: number;
    fuelEnough?: boolean;
    source: "provider_route" | "telemetry_projection" | "schedule" | "unknown";
  };
  sensors: Array<{
    key: string;
    label: string;
    value: SensorValue;
  }>;
};

export interface MonitoringAdapter {
  provider: string;
  fetchTrack(input: {
    tracker: Tracker;
    vehicleId: string;
    connection?: MonitoringProviderConnection;
    from?: string;
    to?: string;
    empty?: boolean;
    fail?: boolean;
  }): Promise<TelemetryIngestInput[]>;
}

export interface IndustrialMonitoringAdapter extends MonitoringAdapter {
  testConnection(input: { connection: MonitoringProviderConnection }): Promise<ProviderConnectionTestResult>;
  fetchSensors(input: { connection: MonitoringProviderConnection; tracker: Tracker }): Promise<ProviderSensorInput[]>;
}
