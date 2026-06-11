import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Driver, Trailer } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { OrderAssignment, OrderDetails, OrderPoint } from "../tms/types.ts";
import { MockMonitoringAdapter, WialonMonitoringAdapter } from "./adapters.ts";
import type {
  EgtsRelayFrame,
  IngestResult,
  IndustrialMonitoringAdapter,
  MonitoringActivityEntry,
  MonitoringAdapter,
  MonitoringProviderConnection,
  MonitoringProviderConnectionInput,
  ProviderConnectionTestResult,
  ProviderPullResult,
  ProviderSensorInput,
  SensorPayload,
  TelemetryIngestInput,
  TelemetryPoint,
  TelemetryRawRecord,
  TrackingDiagnosticEvent,
  TrackingSource,
  TrackQuery,
  Tracker,
  TrackerLog,
  TrackerLogStatus,
  TrackerLogType,
  TrackerSensor,
  VehicleConnectionStatus,
  VehicleFleetLocation
} from "./types.ts";

export class TrackingError extends Error {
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

export class TrackingStore {
  trackers = new Map<string, Tracker>();
  rawTelemetry = new Map<string, TelemetryRawRecord>();
  telemetryPoints = new Map<string, TelemetryPoint>();
  diagnostics = new Map<string, TrackingDiagnosticEvent>();
  relayFrames = new Map<string, EgtsRelayFrame>();
  providerConnections = new Map<string, MonitoringProviderConnection>();
  trackerSensors = new Map<string, TrackerSensor>();
  trackerLogs = new Map<string, TrackerLog>();
  private acceptedByDedupeKey = new Map<string, TelemetryPoint>();
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private monitoringAdapter: MonitoringAdapter;
  private industrialAdapters = new Map<string, IndustrialMonitoringAdapter>();

  constructor(
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    monitoringAdapter: MonitoringAdapter = new MockMonitoringAdapter(),
    industrialAdapters: IndustrialMonitoringAdapter[] = [new WialonMonitoringAdapter()]
  ) {
    this.masterData = masterData;
    this.tms = tms;
    this.monitoringAdapter = monitoringAdapter;
    for (const adapter of industrialAdapters) this.industrialAdapters.set(adapter.provider, adapter);
  }

  listTrackers(actor: Actor) {
    return [...this.trackers.values()]
      .filter((tracker) => tracker.organizationId === actor.organization.id && tracker.status !== "archived")
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(clone);
  }

  createTracker(actor: Actor, input: { externalId?: string; provider?: string; label?: string; status?: Tracker["status"]; providerConnectionId?: string }) {
    if (!input.externalId?.trim()) throw new TrackingError("TRACKER_EXTERNAL_ID_REQUIRED", "externalId is required");
    if (!input.provider?.trim()) throw new TrackingError("TRACKER_PROVIDER_REQUIRED", "provider is required");
    if (input.providerConnectionId) this.requireProviderConnection(actor, input.providerConnectionId);
    const duplicate = [...this.trackers.values()].find((tracker) =>
      tracker.organizationId === actor.organization.id &&
      tracker.provider === input.provider &&
      tracker.externalId === input.externalId &&
      tracker.status !== "archived"
    );
    if (duplicate) throw new TrackingError("TRACKER_DUPLICATE", "Tracker with this provider and externalId already exists", 409);
    const at = nowIso();
    const tracker: Tracker = {
      id: createId("trk"),
      organizationId: actor.organization.id,
      externalId: input.externalId.trim(),
      provider: input.provider.trim(),
      label: input.label?.trim() || input.externalId.trim(),
      status: input.status ?? "active",
      providerConnectionId: input.providerConnectionId,
      createdAt: at,
      updatedAt: at
    };
    this.trackers.set(tracker.id, tracker);
    this.addTrackerLog(actor, {
      trackerId: tracker.id,
      providerConnectionId: tracker.providerConnectionId,
      type: "connection",
      status: "success",
      message: "Tracker created",
      details: { provider: tracker.provider, externalId: tracker.externalId }
    });
    return clone(tracker);
  }

  bindTracker(actor: Actor, trackerId: string, vehicleId: string) {
    const tracker = this.requireTracker(actor, trackerId);
    const vehicle = this.requireVehicle(actor, vehicleId);
    const existingVehicleTracker = [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.vehicleId === vehicle.id &&
      candidate.id !== tracker.id &&
      candidate.status !== "archived"
    );
    if (existingVehicleTracker) {
      throw new TrackingError("VEHICLE_TRACKER_ALREADY_BOUND", "Vehicle already has an active tracker binding", 409, {
        trackerId: existingVehicleTracker.id
      });
    }
    tracker.vehicleId = vehicle.id;
    tracker.updatedAt = nowIso();
    this.masterData.updateVehicle(actor, vehicle.id, { trackerId: tracker.id });
    this.addTrackerLog(actor, {
      trackerId: tracker.id,
      providerConnectionId: tracker.providerConnectionId,
      vehicleId: vehicle.id,
      type: "connection",
      status: "success",
      message: "Tracker bound to vehicle",
      details: { vehicleId: vehicle.id }
    });
    return clone(tracker);
  }

  ingestMobile(actor: Actor, input: TelemetryIngestInput) {
    return this.ingest(actor, {
      ...input,
      source: "mobile",
      driverUserId: input.driverUserId ?? actor.user.id
    });
  }

  ingest(actor: Actor, input: TelemetryIngestInput): IngestResult {
    const source = input.source ?? "tracker";
    const receivedAt = nowIso();
    const raw = this.createRaw(actor, source, input, receivedAt, "accepted");

    try {
      const normalized = this.normalize(actor, input, source, raw.id, receivedAt);
      raw.vehicleId = normalized.vehicleId;
      raw.orderId = normalized.orderId;
      raw.trackerId = normalized.trackerId;
      raw.externalTrackerId = input.externalTrackerId;
      raw.dedupeKey = normalized.dedupeKey;
      const duplicate = this.acceptedByDedupeKey.get(this.orgDedupeKey(actor, normalized.dedupeKey));
      if (duplicate) {
        raw.status = "duplicate";
        this.addDiagnostic(actor, {
          type: "duplicate",
          severity: "info",
          source,
          vehicleId: duplicate.vehicleId,
          orderId: duplicate.orderId,
          message: "Duplicate telemetry point ignored",
          details: { duplicateOfPointId: duplicate.id, dedupeKey: normalized.dedupeKey }
        });
        return { status: "duplicate", raw: clone(raw), point: clone(duplicate), duplicateOfPointId: duplicate.id };
      }

      const point: TelemetryPoint = {
        id: createId("tpt"),
        organizationId: actor.organization.id,
        rawId: raw.id,
        source,
        provider: input.provider,
        trackerId: normalized.trackerId,
        vehicleId: normalized.vehicleId,
        orderId: normalized.orderId,
        driverUserId: normalized.driverUserId,
        deviceId: input.deviceId,
        lat: normalized.lat,
        lon: normalized.lon,
        speedKmh: input.speedKmh,
        heading: input.heading,
        accuracyM: input.accuracyM,
        sensors: this.normalizeSensorPayload(input.sensors),
        capturedAt: normalized.capturedAt,
        receivedAt
      };
      this.telemetryPoints.set(point.id, point);
      this.acceptedByDedupeKey.set(this.orgDedupeKey(actor, normalized.dedupeKey), point);
      this.touchTracker(actor, normalized.trackerId, point.capturedAt);
      if (point.trackerId && point.sensors) this.applySensorPayload(actor, point.trackerId, point.provider ?? input.provider ?? source, point.sensors, point.capturedAt);
      this.addTrackerLog(actor, {
        trackerId: point.trackerId,
        vehicleId: point.vehicleId,
        type: "ingest",
        status: "success",
        message: "Telemetry point accepted",
        details: { source, provider: input.provider, pointId: point.id }
      });
      return { status: "accepted", raw: clone(raw), point: clone(point) };
    } catch (error) {
      raw.status = "rejected";
      raw.errorCode = error instanceof TrackingError ? error.code : "TELEMETRY_INVALID";
      raw.errorMessage = error instanceof Error ? error.message : String(error);
      this.addDiagnostic(actor, {
        type: "ingest_error",
        severity: "error",
        source,
        vehicleId: input.vehicleId,
        orderId: input.orderId,
        message: raw.errorMessage,
        details: { code: raw.errorCode, rawId: raw.id }
      });
      if (error instanceof TrackingError) throw error;
      throw new TrackingError(raw.errorCode, raw.errorMessage);
    }
  }

  listTrackByVehicle(actor: Actor, vehicleId: string, query: TrackQuery = {}) {
    this.requireVehicle(actor, vehicleId);
    const data = this.filterPoints(actor, query).filter((point) => point.vehicleId === vehicleId);
    if (data.length === 0) {
      this.addDiagnostic(actor, {
        type: "missing_data",
        severity: "warning",
        vehicleId,
        message: "No telemetry points for vehicle in requested period",
        details: { from: query.from, to: query.to }
      });
    }
    return data.map(clone);
  }

  listTrackByOrder(actor: Actor, orderId: string, query: TrackQuery = {}) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new TrackingError("ORDER_NOT_FOUND", "Order not found", 404);
    const assignments = this.tms.listAssignments(actor, orderId);
    const assignedVehicleIds = new Set(assignments.map((assignment) => assignment.vehicleId).filter(Boolean) as string[]);
    const effectiveQuery = {
      from: query.from ?? order.order.plannedStartAt,
      to: query.to ?? order.order.plannedEndAt
    };
    const data = this.filterPoints(actor, effectiveQuery).filter((point) =>
      point.orderId === orderId || assignedVehicleIds.has(point.vehicleId)
    );
    if (data.length === 0) {
      this.addDiagnostic(actor, {
        type: "missing_data",
        severity: "warning",
        orderId,
        message: "No telemetry points for order in requested period",
        details: {
          from: effectiveQuery.from,
          to: effectiveQuery.to,
          assignedVehicleIds: [...assignedVehicleIds]
        }
      });
    }
    return data.map(clone);
  }

  listDiagnostics(actor: Actor) {
    return [...this.diagnostics.values()]
      .filter((event) => event.organizationId === actor.organization.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listProviderConnections(actor: Actor) {
    return [...this.providerConnections.values()]
      .filter((connection) => connection.organizationId === actor.organization.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  createProviderConnection(actor: Actor, input: MonitoringProviderConnectionInput) {
    const provider = input.provider?.trim().toLowerCase();
    const name = input.name?.trim();
    if (!provider) throw new TrackingError("PROVIDER_REQUIRED", "provider is required");
    if (!name) throw new TrackingError("PROVIDER_CONNECTION_NAME_REQUIRED", "name is required");
    if (!this.industrialAdapters.has(provider)) {
      throw new TrackingError("PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`, 400);
    }
    const duplicate = [...this.providerConnections.values()].find((connection) =>
      connection.organizationId === actor.organization.id &&
      connection.provider === provider &&
      connection.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) throw new TrackingError("PROVIDER_CONNECTION_DUPLICATE", "Provider connection with this name already exists", 409);

    const at = nowIso();
    const authType = normalizeProviderAuthType(input);
    const credentialsRef = input.password?.trim() || input.token?.trim() ? createId("cred") : undefined;
    const connection: MonitoringProviderConnection = {
      id: createId("mpc"),
      organizationId: actor.organization.id,
      provider,
      providerVariant: input.providerVariant?.trim() || undefined,
      name,
      baseUrl: input.baseUrl?.trim() || defaultProviderBaseUrl(provider),
      authType,
      username: input.username?.trim() || undefined,
      credentialsRef,
      status: input.status ?? "draft",
      createdAt: at,
      updatedAt: at
    };
    this.providerConnections.set(connection.id, connection);
    this.addDiagnostic(actor, {
      type: "provider_connection",
      severity: "info",
      source: "monitoring_adapter",
      message: "Monitoring provider connection created",
      details: {
        connectionId: connection.id,
        provider: connection.provider,
        authType: connection.authType,
        hasCredentials: Boolean(connection.credentialsRef)
      }
    });
    this.addTrackerLog(actor, {
      providerConnectionId: connection.id,
      type: "connection",
      status: "success",
      message: "Monitoring provider connection created",
      details: { provider: connection.provider, name: connection.name }
    });
    return clone(connection);
  }

  async testProviderConnection(actor: Actor, connectionId: string): Promise<ProviderConnectionTestResult> {
    const connection = this.requireProviderConnection(actor, connectionId);
    const adapter = this.requireIndustrialAdapter(connection.provider);
    try {
      const result = await adapter.testConnection({ connection });
      connection.status = result.status;
      connection.lastCheckedAt = result.checkedAt;
      connection.lastError = result.ok ? undefined : result.message;
      connection.updatedAt = nowIso();
      this.addDiagnostic(actor, {
        type: "provider_connection",
        severity: result.ok ? "info" : "error",
        source: "monitoring_adapter",
        message: result.message,
        details: { connectionId: connection.id, provider: connection.provider, status: result.status }
      });
      this.addTrackerLog(actor, {
        providerConnectionId: connection.id,
        type: "connection",
        status: result.ok ? "success" : "error",
        message: result.message,
        details: { provider: connection.provider }
      });
      return clone(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      connection.status = "error";
      connection.lastCheckedAt = nowIso();
      connection.lastError = message;
      connection.updatedAt = nowIso();
      this.addDiagnostic(actor, {
        type: "provider_connection",
        severity: "error",
        source: "monitoring_adapter",
        message,
        details: { connectionId: connection.id, provider: connection.provider }
      });
      this.addTrackerLog(actor, {
        providerConnectionId: connection.id,
        type: "connection",
        status: "error",
        message,
        details: { provider: connection.provider }
      });
      return {
        ok: false,
        status: "error",
        message,
        checkedAt: connection.lastCheckedAt
      };
    }
  }

  connectVehicleToProvider(actor: Actor, vehicleId: string, input: { providerConnectionId?: string; externalTrackerId?: string; label?: string }) {
    const connection = this.requireProviderConnection(actor, input.providerConnectionId ?? "");
    const vehicle = this.requireVehicle(actor, vehicleId);
    const externalTrackerId = input.externalTrackerId?.trim();
    if (!externalTrackerId) throw new TrackingError("TRACKER_EXTERNAL_ID_REQUIRED", "externalTrackerId is required");

    let tracker = [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.provider === connection.provider &&
      candidate.externalId === externalTrackerId &&
      candidate.status !== "archived"
    );
    if (!tracker) {
      const created = this.createTracker(actor, {
        provider: connection.provider,
        providerConnectionId: connection.id,
        externalId: externalTrackerId,
        label: input.label ?? `${connection.provider}:${externalTrackerId}`
      });
      tracker = this.trackers.get(created.id);
    }
    if (!tracker) throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found", 404);
    tracker.providerConnectionId = connection.id;
    tracker.updatedAt = nowIso();
    const bound = this.bindTracker(actor, tracker.id, vehicle.id);
    return {
      tracker: bound,
      connection: clone(connection),
      status: this.getVehicleConnectionStatus(actor, vehicle.id)
    };
  }

  async syncProviderSensors(actor: Actor, connectionId: string, input: { trackerId?: string; vehicleId?: string; externalTrackerId?: string } = {}) {
    const connection = this.requireProviderConnection(actor, connectionId);
    const adapter = this.requireIndustrialAdapter(connection.provider);
    const trackers = this.resolveProviderTrackers(actor, connection, input);
    const synced: TrackerSensor[] = [];
    for (const tracker of trackers) {
      try {
        const sensors = await adapter.fetchSensors({ connection, tracker });
        for (const sensor of sensors) synced.push(this.upsertTrackerSensor(actor, tracker.id, connection.provider, sensor));
        this.addDiagnostic(actor, {
          type: "sensor_sync",
          severity: "info",
          source: "monitoring_adapter",
          vehicleId: tracker.vehicleId,
          message: "Provider sensors synchronized",
          details: { connectionId: connection.id, trackerId: tracker.id, count: sensors.length }
        });
        this.addTrackerLog(actor, {
          trackerId: tracker.id,
          providerConnectionId: connection.id,
          vehicleId: tracker.vehicleId,
          type: "sensor_sync",
          status: "success",
          message: "Provider sensors synchronized",
          details: { count: sensors.length }
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        connection.status = "error";
        connection.lastError = message;
        connection.updatedAt = nowIso();
        this.addDiagnostic(actor, {
          type: "sensor_sync",
          severity: "error",
          source: "monitoring_adapter",
          vehicleId: tracker.vehicleId,
          message,
          details: { connectionId: connection.id, trackerId: tracker.id }
        });
        this.addTrackerLog(actor, {
          trackerId: tracker.id,
          providerConnectionId: connection.id,
          vehicleId: tracker.vehicleId,
          type: "sensor_sync",
          status: "error",
          message,
          details: { connectionId: connection.id }
        });
        throw new TrackingError("SENSOR_SYNC_FAILED", message, 502);
      }
    }
    return { synced: synced.length, data: synced.map(clone) };
  }

  async pullProviderMonitoring(
    actor: Actor,
    connectionId: string,
    input: { trackerId?: string; vehicleId?: string; externalTrackerId?: string; from?: string; to?: string; empty?: boolean; fail?: boolean } = {}
  ): Promise<ProviderPullResult> {
    const connection = this.requireProviderConnection(actor, connectionId);
    const adapter = this.requireIndustrialAdapter(connection.provider);
    const tracker = this.resolveProviderTrackers(actor, connection, input)[0];
    if (!tracker.vehicleId && !input.vehicleId) {
      throw new TrackingError("TRACKER_NOT_BOUND", "Tracker must be bound to a vehicle before provider pull", 409);
    }
    const vehicleId = input.vehicleId ?? tracker.vehicleId;
    if (!vehicleId) throw new TrackingError("VEHICLE_REQUIRED", "vehicleId is required");
    this.requireVehicle(actor, vehicleId);

    try {
      const pulled = await adapter.fetchTrack({
        tracker,
        vehicleId,
        connection,
        from: input.from,
        to: input.to,
        empty: input.empty,
        fail: input.fail
      });
      const results = pulled.map((point) => this.ingest(actor, {
        ...point,
        provider: point.provider ?? connection.provider,
        trackerId: point.trackerId ?? tracker.id,
        externalTrackerId: point.externalTrackerId ?? tracker.externalId,
        vehicleId
      }));
      const at = nowIso();
      connection.status = "active";
      connection.lastSuccessfulPullAt = at;
      connection.lastError = undefined;
      connection.updatedAt = at;
      tracker.lastProviderPullAt = at;
      tracker.updatedAt = at;
      if (pulled.length === 0) {
        this.addDiagnostic(actor, {
          type: "adapter_error",
          severity: "warning",
          source: "monitoring_adapter",
          vehicleId,
          message: "Provider adapter returned no data",
          details: { provider: connection.provider, connectionId: connection.id, from: input.from, to: input.to }
        });
      }
      this.addTrackerLog(actor, {
        trackerId: tracker.id,
        providerConnectionId: connection.id,
        vehicleId,
        type: "pull",
        status: pulled.length > 0 ? "success" : "warning",
        message: pulled.length > 0 ? "Provider telemetry pulled" : "Provider telemetry pull returned no data",
        details: { pulled: pulled.length, accepted: results.filter((result) => result.status === "accepted").length }
      });
      return {
        provider: connection.provider,
        providerConnectionId: connection.id,
        trackerId: tracker.id,
        vehicleId,
        pulled: pulled.length,
        accepted: results.filter((result) => result.status === "accepted").length,
        duplicates: results.filter((result) => result.status === "duplicate").length,
        fallbackUsed: false,
        results
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      connection.status = "error";
      connection.lastError = message;
      connection.updatedAt = nowIso();
      this.addDiagnostic(actor, {
        type: "provider_failure",
        severity: "error",
        source: "monitoring_adapter",
        vehicleId,
        message,
        details: { provider: connection.provider, connectionId: connection.id, trackerId: tracker.id }
      });
      this.addTrackerLog(actor, {
        trackerId: tracker.id,
        providerConnectionId: connection.id,
        vehicleId,
        type: "pull",
        status: "error",
        message,
        details: { provider: connection.provider }
      });
      const fallbackPoint = this.latestPointBySource(actor, vehicleId, "mobile");
      if (fallbackPoint) {
        this.addDiagnostic(actor, {
          type: "mobile_fallback_used",
          severity: "warning",
          source: "mobile",
          vehicleId,
          message: "Provider pull failed; latest mobile coordinate remains available",
          details: { provider: connection.provider, fallbackPointId: fallbackPoint.id }
        });
        this.addTrackerLog(actor, {
          trackerId: tracker.id,
          providerConnectionId: connection.id,
          vehicleId,
          type: "fallback",
          status: "warning",
          message: "Mobile coordinate fallback used",
          details: { fallbackPointId: fallbackPoint.id }
        });
      }
      return {
        provider: connection.provider,
        providerConnectionId: connection.id,
        trackerId: tracker.id,
        vehicleId,
        pulled: 0,
        accepted: 0,
        duplicates: 0,
        fallbackUsed: Boolean(fallbackPoint),
        fallbackPoint: fallbackPoint ? clone(fallbackPoint) : undefined,
        errorCode: "PROVIDER_PULL_FAILED",
        errorMessage: message,
        results: []
      };
    }
  }

  listTrackerSensors(actor: Actor, trackerId: string) {
    this.requireTracker(actor, trackerId);
    return [...this.trackerSensors.values()]
      .filter((sensor) => sensor.organizationId === actor.organization.id && sensor.trackerId === trackerId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  listTrackerLogs(actor: Actor, trackerId?: string) {
    if (trackerId) this.requireTracker(actor, trackerId);
    return [...this.trackerLogs.values()]
      .filter((log) => log.organizationId === actor.organization.id)
      .filter((log) => !trackerId || log.trackerId === trackerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listMonitoringActivity(actor: Actor): MonitoringActivityEntry[] {
    const connectionEntries = [...this.providerConnections.values()]
      .filter((connection) => connection.organizationId === actor.organization.id)
      .map((connection) => ({
        id: `provider:${connection.id}`,
        organizationId: connection.organizationId,
        provider: connection.provider,
        connectionId: connection.id,
        kind: "provider_connection" as const,
        severity: connection.status === "error" ? "error" : connection.status === "disabled" ? "warning" : "info",
        status: connection.status,
        message: connection.lastError ?? `Provider connection ${connection.name} is ${connection.status}`,
        createdAt: connection.updatedAt,
        details: {
          name: connection.name,
          lastCheckedAt: connection.lastCheckedAt,
          lastSuccessfulPullAt: connection.lastSuccessfulPullAt
        }
      }));

    const trackerEntries = [...this.trackerLogs.values()]
      .filter((log) => log.organizationId === actor.organization.id)
      .map((log) => {
        const tracker = log.trackerId ? this.trackers.get(log.trackerId) : undefined;
        const connection = log.providerConnectionId ? this.providerConnections.get(log.providerConnectionId) : undefined;
        return {
          id: `tracker:${log.id}`,
          organizationId: log.organizationId,
          provider: tracker?.provider ?? connection?.provider,
          connectionId: log.providerConnectionId,
          trackerId: log.trackerId,
          vehicleId: log.vehicleId,
          kind: "tracker_log" as const,
          severity: log.status === "error" ? "error" : log.status === "warning" ? "warning" : "success",
          status: log.status,
          message: log.message,
          createdAt: log.createdAt,
          details: clone(log.details)
        };
      });

    const diagnosticEntries = [...this.diagnostics.values()]
      .filter((event) => event.organizationId === actor.organization.id)
      .map((event) => ({
        id: `diagnostic:${event.id}`,
        organizationId: event.organizationId,
        provider: event.source === "monitoring_adapter" ? "wialon" : event.source,
        vehicleId: event.vehicleId,
        kind: "diagnostic" as const,
        severity: event.severity,
        status: event.type,
        message: event.message,
        createdAt: event.createdAt,
        details: clone(event.details)
      }));

    return [...connectionEntries, ...trackerEntries, ...diagnosticEntries]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listFleetLocations(actor: Actor, input: { vehicleId?: string } = {}): VehicleFleetLocation[] {
    const vehicles = this.masterData.listVehicles(actor)
      .filter((vehicle) => !input.vehicleId || vehicle.id === input.vehicleId);
    const drivers = this.masterData.listDrivers(actor, true);
    const trailers = this.masterData.listTrailers(actor, true);

    return vehicles.map((vehicle) => {
      const tracker = this.findActiveVehicleTracker(actor, vehicle.id);
      const latestPoint = this.latestVehiclePoint(actor, vehicle.id);
      const assignmentContext = this.findCurrentVehicleAssignment(actor, vehicle.id);
      const assignment = assignmentContext?.assignment;
      const destination = assignmentContext ? this.findOrderDestination(assignmentContext.details) : undefined;
      const fuelPercent = this.extractFuelPercent(latestPoint, tracker?.id);
      const sensors = this.buildFleetSensors(actor, latestPoint, tracker?.id);
      const movement = this.buildFleetMovement(latestPoint, destination, assignmentContext?.details.order.plannedEndAt, fuelPercent);
      const driver = assignment?.driverId ? findById(drivers, assignment.driverId) : undefined;
      const trailer = assignment?.trailerId ? findById(trailers, assignment.trailerId) : undefined;

      return {
        vehicle: {
          id: vehicle.id,
          plateNumber: vehicle.plateNumber,
          brand: vehicle.brand,
          model: vehicle.model,
          vehicleType: vehicle.vehicleType,
          status: vehicle.status
        },
        latestPoint: latestPoint ? clone(latestPoint) : undefined,
        connectionStatus: this.getVehicleConnectionStatus(actor, vehicle.id),
        tracker: tracker ? {
          id: tracker.id,
          provider: tracker.provider,
          externalId: tracker.externalId,
          label: tracker.label
        } : undefined,
        driver: driver ? pickDriver(driver) : undefined,
        trailer: trailer ? pickTrailer(trailer) : undefined,
        activeOrder: assignmentContext ? {
          id: assignmentContext.details.order.id,
          number: assignmentContext.details.order.number,
          status: assignmentContext.details.order.status,
          cargoName: assignmentContext.details.order.cargo?.name,
          customerId: assignmentContext.details.order.customerId,
          plannedEndAt: assignmentContext.details.order.plannedEndAt
        } : undefined,
        destination: destination ? {
          addressText: destination.addressText,
          lat: destination.lat,
          lon: destination.lon
        } : undefined,
        movement,
        sensors
      };
    }).sort((a, b) => {
      const aOnline = a.latestPoint ? 0 : 1;
      const bOnline = b.latestPoint ? 0 : 1;
      if (aOnline !== bOnline) return aOnline - bOnline;
      return a.vehicle.plateNumber.localeCompare(b.vehicle.plateNumber);
    });
  }

  getVehicleConnectionStatus(actor: Actor, vehicleId: string): VehicleConnectionStatus {
    this.requireVehicle(actor, vehicleId);
    const tracker = [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.vehicleId === vehicleId &&
      candidate.status !== "archived"
    );
    const lastMobilePoint = this.latestPointBySource(actor, vehicleId, "mobile");
    if (!tracker) {
      return {
        vehicleId,
        status: lastMobilePoint ? "mobile_fallback" : "not_configured",
        lastMobilePointAt: lastMobilePoint?.capturedAt,
        fallbackSource: lastMobilePoint ? "mobile" : undefined,
        sensorCount: 0,
        diagnosticsCount: this.countVehicleDiagnostics(actor, vehicleId),
        message: lastMobilePoint ? "Vehicle has mobile coordinates but no provider tracker" : "Vehicle has no tracker binding"
      };
    }

    const connection = tracker.providerConnectionId ? this.providerConnections.get(tracker.providerConnectionId) : undefined;
    const lastProviderPoint = this.latestProviderPoint(actor, vehicleId, tracker);
    const sensorCount = [...this.trackerSensors.values()].filter((sensor) =>
      sensor.organizationId === actor.organization.id &&
      sensor.trackerId === tracker.id &&
      sensor.status === "active"
    ).length;
    let status: VehicleConnectionStatus["status"] = "offline";
    let message = "Provider tracker has no coordinates yet";
    if (connection?.status === "error" && lastMobilePoint) {
      status = "mobile_fallback";
      message = "Provider connection failed; latest mobile coordinate is used as fallback";
    } else if (connection?.status === "error") {
      status = "degraded";
      message = "Provider connection has an error";
    } else if (lastProviderPoint) {
      status = "connected";
      message = "Provider coordinates are available";
    } else if (lastMobilePoint) {
      status = "mobile_fallback";
      message = "Provider has no coordinates yet; mobile coordinate is available";
    }

    return {
      vehicleId,
      trackerId: tracker.id,
      provider: tracker.provider,
      providerConnectionId: tracker.providerConnectionId,
      providerConnectionStatus: connection?.status,
      status,
      lastSeenAt: tracker.lastSeenAt,
      lastProviderPointAt: lastProviderPoint?.capturedAt,
      lastMobilePointAt: lastMobilePoint?.capturedAt,
      fallbackSource: status === "mobile_fallback" ? "mobile" : undefined,
      sensorCount,
      diagnosticsCount: this.countVehicleDiagnostics(actor, vehicleId),
      message
    };
  }

  async pullMockMonitoring(actor: Actor, input: { vehicleId?: string; trackerId?: string; from?: string; to?: string; empty?: boolean }) {
    const tracker = input.trackerId ? this.requireTracker(actor, input.trackerId) : this.findTrackerByVehicle(actor, input.vehicleId ?? "");
    if (!tracker.vehicleId && !input.vehicleId) {
      throw new TrackingError("TRACKER_NOT_BOUND", "Tracker must be bound to a vehicle before pull", 409);
    }
    const vehicleId = input.vehicleId ?? tracker.vehicleId;
    if (!vehicleId) throw new TrackingError("VEHICLE_REQUIRED", "vehicleId is required");
    this.requireVehicle(actor, vehicleId);
    const pulled = await this.monitoringAdapter.fetchTrack({
      tracker,
      vehicleId,
      from: input.from,
      to: input.to,
      empty: input.empty
    });
    if (pulled.length === 0) {
      this.addDiagnostic(actor, {
        type: "adapter_error",
        severity: "warning",
        source: "monitoring_adapter",
        vehicleId,
        message: "Monitoring adapter returned no data",
        details: { provider: this.monitoringAdapter.provider, from: input.from, to: input.to }
      });
      return { pulled: 0, accepted: 0, duplicates: 0, results: [] as IngestResult[] };
    }
    const results = pulled.map((point) => this.ingest(actor, point));
    return {
      pulled: pulled.length,
      accepted: results.filter((result) => result.status === "accepted").length,
      duplicates: results.filter((result) => result.status === "duplicate").length,
      results
    };
  }

  receiveEgtsRelay(actor: Actor, payload: Record<string, unknown>) {
    const frame: EgtsRelayFrame = {
      id: createId("egts"),
      organizationId: actor.organization.id,
      status: "queued_stub",
      payload,
      receivedAt: nowIso()
    };
    this.relayFrames.set(frame.id, frame);
    const parsed = this.parseEgtsPayload(payload);
    if (parsed) {
      const result = this.ingest(actor, {
        ...parsed,
        source: "egts",
        provider: parsed.provider ?? "egts",
        payload
      });
      frame.status = "parsed";
      frame.telemetryPointId = result.point?.id;
      this.addTrackerLog(actor, {
        trackerId: result.point?.trackerId,
        vehicleId: result.point?.vehicleId,
        type: "egts_relay",
        status: "success",
        message: "EGTS relay frame parsed into telemetry",
        details: { frameId: frame.id, pointId: result.point?.id }
      });
      return clone(frame);
    }
    this.addDiagnostic(actor, {
      type: "relay_stub",
      severity: "info",
      source: "egts",
      message: "EGTS relay frame accepted without enough data for normalization",
      details: { frameId: frame.id }
    });
    this.addTrackerLog(actor, {
      type: "egts_relay",
      status: "warning",
      message: "EGTS relay frame queued without normalized position",
      details: { frameId: frame.id }
    });
    return clone(frame);
  }

  private findActiveVehicleTracker(actor: Actor, vehicleId: string) {
    return [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.vehicleId === vehicleId &&
      candidate.status !== "archived"
    );
  }

  private latestVehiclePoint(actor: Actor, vehicleId: string) {
    return this.filterPoints(actor, {})
      .filter((point) => point.vehicleId === vehicleId)
      .at(-1);
  }

  private findCurrentVehicleAssignment(actor: Actor, vehicleId: string): { details: OrderDetails; assignment: OrderAssignment } | undefined {
    const candidates: Array<{ details: OrderDetails; assignment: OrderAssignment; statusRank: number; sortAt: number }> = [];
    for (const order of this.tms.listOrders(actor)) {
      if (order.status === "completed" || order.status === "cancelled") continue;
      const details = this.tms.getOrder(actor, order.id);
      const assignment = details?.assignments.find((candidate) =>
        candidate.vehicleId === vehicleId &&
        candidate.status !== "completed"
      );
      if (!details || !assignment) continue;
      candidates.push({
        details,
        assignment,
        statusRank: orderStatusRank(details.order.status),
        sortAt: Date.parse(assignment.validFrom ?? details.order.plannedStartAt ?? details.order.createdAt)
      });
    }
    return candidates
      .sort((a, b) => a.statusRank - b.statusRank || b.sortAt - a.sortAt)
      .map((candidate) => ({ details: candidate.details, assignment: candidate.assignment }))
      .at(0);
  }

  private findOrderDestination(details: OrderDetails): OrderPoint | undefined {
    const points = [...details.points].sort((a, b) => a.sequence - b.sequence);
    return points.find((point) => point.status !== "finished" && point.status !== "skipped") ?? points.at(-1);
  }

  private buildFleetSensors(actor: Actor, latestPoint: TelemetryPoint | undefined, trackerId: string | undefined) {
    const sensors = new Map<string, { key: string; label: string; value: SensorPayload[string] }>();
    for (const [key, value] of Object.entries(latestPoint?.sensors ?? {})) {
      sensors.set(key, { key, label: sensorLabel(key), value });
    }
    if (trackerId) {
      for (const sensor of this.trackerSensors.values()) {
        if (
          sensor.organizationId !== actor.organization.id ||
          sensor.trackerId !== trackerId ||
          sensor.status !== "active" ||
          sensor.lastValue === undefined
        ) {
          continue;
        }
        if (!sensors.has(sensor.externalId)) {
          sensors.set(sensor.externalId, {
            key: sensor.externalId,
            label: sensor.name,
            value: sensor.lastValue
          });
        }
      }
    }
    return [...sensors.values()].slice(0, 8);
  }

  private extractFuelPercent(latestPoint: TelemetryPoint | undefined, trackerId: string | undefined) {
    const fuelFromPoint = numericFuelPercent(latestPoint?.sensors);
    if (fuelFromPoint !== undefined) return fuelFromPoint;
    if (!trackerId) return undefined;
    for (const sensor of this.trackerSensors.values()) {
      if (
        sensor.trackerId === trackerId &&
        sensor.status === "active" &&
        sensor.lastValue !== undefined &&
        sensor.type === "fuel"
      ) {
        const value = typeof sensor.lastValue === "number" ? sensor.lastValue : numberFromUnknown(sensor.lastValue);
        if (value !== undefined) return clampPercent(value);
      }
    }
    return undefined;
  }

  private buildFleetMovement(
    latestPoint: TelemetryPoint | undefined,
    destination: OrderPoint | undefined,
    plannedEndAt: string | undefined,
    fuelPercent: number | undefined
  ): VehicleFleetLocation["movement"] {
    if (latestPoint && destination?.lat !== undefined && destination.lon !== undefined) {
      const remainingKm = roundOne(haversineKm(latestPoint.lat, latestPoint.lon, destination.lat, destination.lon) * 1.22);
      const speed = latestPoint.speedKmh && latestPoint.speedKmh > 12 ? latestPoint.speedKmh : 62;
      const remainingMin = Math.max(1, Math.round((remainingKm / speed) * 60));
      return {
        remainingKm,
        remainingMin,
        etaAt: new Date(Date.now() + remainingMin * 60_000).toISOString(),
        speedKmh: latestPoint.speedKmh,
        fuelPercent,
        fuelEnough: estimateFuelEnough(fuelPercent, remainingKm),
        source: "telemetry_projection"
      };
    }
    if (plannedEndAt) {
      const remainingMin = Math.max(0, Math.round((Date.parse(plannedEndAt) - Date.now()) / 60_000));
      return {
        remainingMin,
        etaAt: plannedEndAt,
        speedKmh: latestPoint?.speedKmh,
        fuelPercent,
        fuelEnough: undefined,
        source: "schedule"
      };
    }
    return {
      speedKmh: latestPoint?.speedKmh,
      fuelPercent,
      fuelEnough: undefined,
      source: "unknown"
    };
  }

  private requireProviderConnection(actor: Actor, connectionId: string) {
    const connection = this.providerConnections.get(connectionId);
    if (!connection || connection.organizationId !== actor.organization.id) {
      throw new TrackingError("PROVIDER_CONNECTION_NOT_FOUND", "Provider connection not found", 404);
    }
    if (connection.status === "disabled") {
      throw new TrackingError("PROVIDER_CONNECTION_DISABLED", "Provider connection is disabled", 409);
    }
    return connection;
  }

  private requireIndustrialAdapter(provider: string) {
    const adapter = this.industrialAdapters.get(provider);
    if (!adapter) throw new TrackingError("PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`, 400);
    return adapter;
  }

  private resolveProviderTrackers(
    actor: Actor,
    connection: MonitoringProviderConnection,
    input: { trackerId?: string; vehicleId?: string; externalTrackerId?: string }
  ) {
    if (input.trackerId) {
      const tracker = this.requireTracker(actor, input.trackerId);
      this.assertTrackerMatchesConnection(tracker, connection);
      return [tracker];
    }
    if (input.vehicleId) {
      this.requireVehicle(actor, input.vehicleId);
      const tracker = [...this.trackers.values()].find((candidate) =>
        candidate.organizationId === actor.organization.id &&
        candidate.vehicleId === input.vehicleId &&
        candidate.provider === connection.provider &&
        (candidate.providerConnectionId === connection.id || !candidate.providerConnectionId) &&
        candidate.status !== "archived"
      );
      if (!tracker) throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found for provider vehicle", 404);
      if (!tracker.providerConnectionId) {
        tracker.providerConnectionId = connection.id;
        tracker.updatedAt = nowIso();
      }
      return [tracker];
    }
    if (input.externalTrackerId) {
      const tracker = [...this.trackers.values()].find((candidate) =>
        candidate.organizationId === actor.organization.id &&
        candidate.externalId === input.externalTrackerId &&
        candidate.provider === connection.provider &&
        candidate.status !== "archived"
      );
      if (!tracker) throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found for provider external id", 404);
      if (!tracker.providerConnectionId) {
        tracker.providerConnectionId = connection.id;
        tracker.updatedAt = nowIso();
      }
      return [tracker];
    }
    const trackers = [...this.trackers.values()].filter((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.providerConnectionId === connection.id &&
      candidate.provider === connection.provider &&
      candidate.status !== "archived"
    );
    if (trackers.length === 0) throw new TrackingError("TRACKER_NOT_FOUND", "No trackers are connected to this provider connection", 404);
    return trackers;
  }

  private assertTrackerMatchesConnection(tracker: Tracker, connection: MonitoringProviderConnection) {
    if (tracker.provider !== connection.provider) {
      throw new TrackingError("TRACKER_PROVIDER_MISMATCH", "Tracker provider does not match provider connection", 409);
    }
    if (tracker.providerConnectionId && tracker.providerConnectionId !== connection.id) {
      throw new TrackingError("TRACKER_CONNECTION_MISMATCH", "Tracker belongs to another provider connection", 409);
    }
    if (!tracker.providerConnectionId) {
      tracker.providerConnectionId = connection.id;
      tracker.updatedAt = nowIso();
    }
  }

  private upsertTrackerSensor(actor: Actor, trackerId: string, provider: string, input: ProviderSensorInput) {
    const externalId = input.externalId.trim();
    if (!externalId) throw new TrackingError("SENSOR_EXTERNAL_ID_REQUIRED", "Sensor externalId is required");
    const existing = [...this.trackerSensors.values()].find((sensor) =>
      sensor.organizationId === actor.organization.id &&
      sensor.trackerId === trackerId &&
      sensor.provider === provider &&
      sensor.externalId === externalId
    );
    const at = nowIso();
    if (existing) {
      existing.name = input.name.trim() || existing.name;
      existing.type = input.type ?? existing.type;
      existing.unit = input.unit ?? existing.unit;
      existing.lastValue = input.value;
      existing.lastCapturedAt = input.capturedAt ?? existing.lastCapturedAt;
      existing.updatedAt = at;
      return clone(existing);
    }
    const sensor: TrackerSensor = {
      id: createId("sns"),
      organizationId: actor.organization.id,
      trackerId,
      provider,
      externalId,
      name: input.name.trim() || externalId,
      type: input.type ?? "custom",
      unit: input.unit,
      status: "active",
      lastValue: input.value,
      lastCapturedAt: input.capturedAt,
      createdAt: at,
      updatedAt: at
    };
    this.trackerSensors.set(sensor.id, sensor);
    return clone(sensor);
  }

  private applySensorPayload(actor: Actor, trackerId: string, provider: string, sensors: SensorPayload, capturedAt: string) {
    for (const [externalId, value] of Object.entries(sensors)) {
      this.upsertTrackerSensor(actor, trackerId, provider, {
        externalId,
        name: externalId.replaceAll("_", " "),
        type: "custom",
        value,
        capturedAt
      });
    }
  }

  private normalizeSensorPayload(sensors: SensorPayload | undefined) {
    if (!sensors) return undefined;
    const normalized: SensorPayload = {};
    for (const [key, value] of Object.entries(sensors)) {
      if (!key.trim()) continue;
      if (value === null || typeof value === "string" || typeof value === "boolean") {
        normalized[key] = value;
      } else if (typeof value === "number" && Number.isFinite(value)) {
        normalized[key] = value;
      }
    }
    return Object.keys(normalized).length > 0 ? normalized : undefined;
  }

  private latestPointBySource(actor: Actor, vehicleId: string, source: TrackingSource) {
    return this.filterPoints(actor, {})
      .filter((point) => point.vehicleId === vehicleId && point.source === source)
      .at(-1);
  }

  private latestProviderPoint(actor: Actor, vehicleId: string, tracker: Tracker) {
    return this.filterPoints(actor, {})
      .filter((point) => point.vehicleId === vehicleId)
      .filter((point) => point.trackerId === tracker.id || point.provider === tracker.provider)
      .filter((point) => point.source === "monitoring_adapter" || point.source === "egts" || point.source === "tracker")
      .at(-1);
  }

  private countVehicleDiagnostics(actor: Actor, vehicleId: string) {
    return [...this.diagnostics.values()].filter((event) =>
      event.organizationId === actor.organization.id &&
      event.vehicleId === vehicleId
    ).length;
  }

  private parseEgtsPayload(payload: Record<string, unknown>): TelemetryIngestInput | null {
    const body = isRecord(payload.position) ? payload.position : payload;
    const lat = numberFromUnknown(body.lat ?? body.latitude);
    const lon = numberFromUnknown(body.lon ?? body.lng ?? body.longitude);
    if (lat === undefined || lon === undefined) return null;
    const trackerId = stringFromUnknown(body.internalTrackerId);
    const externalTrackerId = stringFromUnknown(body.externalTrackerId ?? body.terminalId ?? body.imei ?? body.deviceId ?? body.trackerId);
    const vehicleId = stringFromUnknown(body.vehicleId);
    if (!trackerId && !externalTrackerId && !vehicleId) return null;
    const sensors = isRecord(body.sensors) ? this.normalizeSensorPayload(body.sensors as SensorPayload) : undefined;
    return {
      trackerId,
      externalTrackerId,
      vehicleId,
      lat,
      lon,
      speedKmh: numberFromUnknown(body.speedKmh ?? body.speed),
      heading: numberFromUnknown(body.heading ?? body.course),
      accuracyM: numberFromUnknown(body.accuracyM),
      capturedAt: stringFromUnknown(body.capturedAt ?? body.time ?? body.timestamp),
      dedupeKey: stringFromUnknown(body.dedupeKey),
      sensors
    };
  }

  private normalize(actor: Actor, input: TelemetryIngestInput, source: TrackingSource, rawId: string, receivedAt: string) {
    const lat = numberInRange(input.lat, -90, 90, "lat");
    const lon = numberInRange(input.lon, -180, 180, "lon");
    const capturedAt = input.capturedAt ?? receivedAt;
    if (Number.isNaN(Date.parse(capturedAt))) throw new TrackingError("CAPTURED_AT_INVALID", "capturedAt must be an ISO date");

    const tracker = this.resolveTracker(actor, input);
    let vehicleId = input.vehicleId ?? tracker?.vehicleId;
    if (!vehicleId && input.orderId) vehicleId = this.findVehicleForOrder(actor, input.orderId);
    if (!vehicleId) throw new TrackingError("VEHICLE_REQUIRED", "vehicleId, tracker binding or order assignment is required");
    this.requireVehicle(actor, vehicleId);
    if (input.orderId && !this.tms.getOrder(actor, input.orderId)) throw new TrackingError("ORDER_NOT_FOUND", "Order not found", 404);
    const dedupeKey = input.dedupeKey ?? `${source}:${tracker?.id ?? input.deviceId ?? vehicleId}:${capturedAt}:${lat}:${lon}`;
    return {
      rawId,
      source,
      trackerId: tracker?.id ?? input.trackerId,
      vehicleId,
      orderId: input.orderId,
      driverUserId: input.driverUserId,
      lat,
      lon,
      capturedAt,
      dedupeKey
    };
  }

  private createRaw(actor: Actor, source: TrackingSource, input: TelemetryIngestInput, receivedAt: string, status: TelemetryRawRecord["status"]) {
    const raw: TelemetryRawRecord = {
      id: createId("raw"),
      organizationId: actor.organization.id,
      source,
      provider: input.provider,
      trackerId: input.trackerId,
      externalTrackerId: input.externalTrackerId,
      vehicleId: input.vehicleId,
      orderId: input.orderId,
      deviceId: input.deviceId,
      dedupeKey: input.dedupeKey ?? createId("ddp"),
      payload: input.payload ?? { ...input },
      status,
      receivedAt
    };
    this.rawTelemetry.set(raw.id, raw);
    return raw;
  }

  private resolveTracker(actor: Actor, input: TelemetryIngestInput) {
    if (input.trackerId) return this.requireTracker(actor, input.trackerId);
    if (!input.externalTrackerId) return undefined;
    const tracker = [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.externalId === input.externalTrackerId &&
      (!input.provider || candidate.provider === input.provider) &&
      candidate.status !== "archived"
    );
    if (!tracker) throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found", 404);
    return tracker;
  }

  private findTrackerByVehicle(actor: Actor, vehicleId: string) {
    const tracker = [...this.trackers.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.vehicleId === vehicleId &&
      candidate.status !== "archived"
    );
    if (!tracker) throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found", 404);
    return tracker;
  }

  private requireTracker(actor: Actor, trackerId: string) {
    const tracker = this.trackers.get(trackerId);
    if (!tracker || tracker.organizationId !== actor.organization.id || tracker.status === "archived") {
      throw new TrackingError("TRACKER_NOT_FOUND", "Tracker not found", 404);
    }
    if (tracker.status !== "active") throw new TrackingError("TRACKER_NOT_ACTIVE", `Tracker status is ${tracker.status}`, 409);
    return tracker;
  }

  private requireVehicle(actor: Actor, vehicleId: string) {
    const vehicle = this.masterData.listVehicles(actor, true).find((candidate) => candidate.id === vehicleId);
    if (!vehicle) throw new TrackingError("VEHICLE_NOT_FOUND", "Vehicle not found", 404);
    if (vehicle.status === "archived") throw new TrackingError("VEHICLE_ARCHIVED", "Archived vehicle cannot receive telemetry", 409);
    return vehicle;
  }

  private findVehicleForOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new TrackingError("ORDER_NOT_FOUND", "Order not found", 404);
    const assignment = this.tms.listAssignments(actor, orderId).find((candidate) => candidate.vehicleId);
    return assignment?.vehicleId;
  }

  private filterPoints(actor: Actor, query: TrackQuery) {
    const from = query.from ? Date.parse(query.from) : undefined;
    const to = query.to ? Date.parse(query.to) : undefined;
    return [...this.telemetryPoints.values()]
      .filter((point) => point.organizationId === actor.organization.id)
      .filter((point) => from === undefined || Date.parse(point.capturedAt) >= from)
      .filter((point) => to === undefined || Date.parse(point.capturedAt) <= to)
      .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }

  private touchTracker(actor: Actor, trackerId: string | undefined, capturedAt: string) {
    if (!trackerId) return;
    const tracker = this.trackers.get(trackerId);
    if (!tracker || tracker.organizationId !== actor.organization.id) return;
    tracker.lastSeenAt = capturedAt;
    tracker.updatedAt = nowIso();
  }

  private addDiagnostic(actor: Actor, input: Omit<TrackingDiagnosticEvent, "id" | "organizationId" | "createdAt">) {
    const event: TrackingDiagnosticEvent = {
      id: createId("tdg"),
      organizationId: actor.organization.id,
      createdAt: nowIso(),
      ...input
    };
    this.diagnostics.set(event.id, event);
    return event;
  }

  private addTrackerLog(actor: Actor, input: {
    trackerId?: string;
    providerConnectionId?: string;
    vehicleId?: string;
    type: TrackerLogType;
    status: TrackerLogStatus;
    message: string;
    details?: Record<string, unknown>;
  }) {
    const log: TrackerLog = {
      id: createId("tlg"),
      organizationId: actor.organization.id,
      trackerId: input.trackerId,
      providerConnectionId: input.providerConnectionId,
      vehicleId: input.vehicleId,
      type: input.type,
      status: input.status,
      message: input.message,
      details: input.details ?? {},
      createdAt: nowIso()
    };
    this.trackerLogs.set(log.id, log);
    return log;
  }

  private orgDedupeKey(actor: Actor, dedupeKey: string) {
    return `${actor.organization.id}:${dedupeKey}`;
  }
}

function numberInRange(value: unknown, min: number, max: number, field: string) {
  if (typeof value !== "number" || Number.isNaN(value) || value < min || value > max) {
    throw new TrackingError("TELEMETRY_COORDINATE_INVALID", `${field} must be a number between ${min} and ${max}`);
  }
  return value;
}

function numberFromUnknown(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function stringFromUnknown(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeProviderAuthType(input: MonitoringProviderConnectionInput) {
  if (input.authType === "api_token" || input.authType === "login_password" || input.authType === "oauth") return input.authType;
  if (input.token?.trim()) return "api_token";
  return "login_password";
}

function defaultProviderBaseUrl(provider: string) {
  if (provider === "wialon") return "https://hst-api.wialon.com";
  return undefined;
}

function findById<T extends { id: string }>(items: T[], id: string) {
  return items.find((item) => item.id === id);
}

function pickDriver(driver: Driver) {
  return {
    id: driver.id,
    fullName: driver.fullName,
    phone: driver.phone
  };
}

function pickTrailer(trailer: Trailer) {
  return {
    id: trailer.id,
    plateNumber: trailer.plateNumber,
    trailerType: trailer.trailerType
  };
}

function orderStatusRank(status: string) {
  const ranks: Record<string, number> = {
    in_transit: 0,
    loaded: 1,
    at_loading: 2,
    at_unloading: 3,
    ready: 4,
    draft: 5,
    unloaded: 6
  };
  return ranks[status] ?? 10;
}

function numericFuelPercent(sensors: SensorPayload | undefined) {
  if (!sensors) return undefined;
  for (const [key, value] of Object.entries(sensors)) {
    if (!/fuel|топлив/i.test(key)) continue;
    const numeric = typeof value === "number" ? value : numberFromUnknown(value);
    if (numeric === undefined) continue;
    if (/percent|pct|%/i.test(key) || numeric <= 100) return clampPercent(numeric);
  }
  return undefined;
}

function sensorLabel(key: string) {
  const labels: Record<string, string> = {
    fuel_percent: "Топливо",
    ignition: "Зажигание",
    battery_voltage: "Аккумулятор",
    mock_fuel_percent: "Топливо",
    mock_ignition: "Зажигание"
  };
  return labels[key] ?? key.replaceAll("_", " ");
}

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function estimateFuelEnough(fuelPercent: number | undefined, remainingKm: number | undefined) {
  if (fuelPercent === undefined || remainingKm === undefined) return undefined;
  const requiredPercent = Math.min(100, remainingKm / 8 + 8);
  return fuelPercent >= requiredPercent;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * radiusKm * Math.asin(Math.sqrt(a));
}

function toRad(value: number) {
  return value * Math.PI / 180;
}

function roundOne(value: number) {
  return Math.round(value * 10) / 10;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const trackingStore = new TrackingStore();
