import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { documentsStore, type DocumentsStore } from "../documents/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Counterparty, Driver, Trailer, Vehicle } from "../master-data/types.ts";
import { trackingStore, type TrackingStore } from "../tracking/store.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { CreateAssignmentInput, CreateOrderInput, Order, OrderDetails } from "../tms/types.ts";
import { ApiDeliveryAdapter, type DeliveryProviderAdapter } from "./adapters.ts";
import type {
  DeliveryAttempt,
  DeliveryProvider,
  DeliveryProviderInput,
  DeliveryProviderTestInput,
  DeliveryProviderTestResult,
  DeliverySendInput,
  ExportEntityType,
  ExportRowsInput,
  ExternalMapping,
  ImportEntityType,
  ImportRowsInput,
  IntegrationActivity,
  IntegrationDeadLetter,
  IntegrationMonitoringOverview,
  IntegrationAdapter,
  MappingEntityType,
  ReplayDeadLetterInput,
  RetryTaskInput,
  SyncDirection,
  SyncEntityType,
  SyncLogEntry,
  SyncObjectError,
  SyncSystem,
  SyncSystemInput,
  SyncTask,
  SyncTaskResult
} from "./types.ts";

type ImportOutcome = {
  internalId: string;
  created: boolean;
};

export class IntegrationsError extends Error {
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

export class IntegrationsStore {
  systems = new Map<string, SyncSystem>();
  mappings = new Map<string, ExternalMapping>();
  tasks = new Map<string, SyncTask>();
  logs = new Map<string, SyncLogEntry>();
  deliveryProviders = new Map<string, DeliveryProvider>();
  deliveryAttempts = new Map<string, DeliveryAttempt>();
  deadLetters = new Map<string, IntegrationDeadLetter>();
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private tracking: TrackingStore;
  private documents: DocumentsStore;
  private deliveryAdapter: DeliveryProviderAdapter;

  constructor(
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    tracking: TrackingStore = trackingStore,
    documents: DocumentsStore = documentsStore,
    deliveryAdapter: DeliveryProviderAdapter = new ApiDeliveryAdapter()
  ) {
    this.masterData = masterData;
    this.tms = tms;
    this.tracking = tracking;
    this.documents = documents;
    this.deliveryAdapter = deliveryAdapter;
  }

  listSystems(actor: Actor) {
    return clone([...this.systems.values()]
      .filter((system) => system.organizationId === actor.organization.id)
      .sort((a, b) => a.code.localeCompare(b.code)));
  }

  createSystem(actor: Actor, input: SyncSystemInput) {
    const code = requiredString(input, "code");
    if (this.listSystems(actor).some((system) => system.code === code)) {
      throw new IntegrationsError("SYNC_SYSTEM_CODE_DUPLICATE", `Duplicate sync system code: ${code}`, 409);
    }
    const at = nowIso();
    const system: SyncSystem = {
      id: createId("sys"),
      organizationId: actor.organization.id,
      code,
      name: requiredString(input, "name"),
      type: input.type ?? "1c",
      transport: input.transport ?? "api",
      baseUrl: input.baseUrl,
      folderPath: input.folderPath,
      authType: input.authType ?? "none",
      secretRefs: createSecretRefs(input.secrets),
      settings: input.settings ?? {},
      status: input.status ?? "active",
      createdAt: at,
      updatedAt: at
    };
    this.systems.set(system.id, system);
    return clone(system);
  }

  updateSystem(actor: Actor, systemId: string, patch: Partial<SyncSystemInput>) {
    const system = this.requireSystem(actor, systemId);
    if (patch.code && patch.code !== system.code && this.listSystems(actor).some((item) => item.code === patch.code)) {
      throw new IntegrationsError("SYNC_SYSTEM_CODE_DUPLICATE", `Duplicate sync system code: ${patch.code}`, 409);
    }
    if (patch.code) system.code = requiredString(patch, "code");
    if (patch.name) system.name = requiredString(patch, "name");
    if (patch.type) system.type = patch.type;
    if (patch.transport) system.transport = patch.transport;
    if (patch.baseUrl !== undefined) system.baseUrl = optionalString(patch, "baseUrl");
    if (patch.folderPath !== undefined) system.folderPath = optionalString(patch, "folderPath");
    if (patch.authType) system.authType = patch.authType;
    if (patch.secrets) system.secretRefs = createSecretRefs(patch.secrets);
    if (patch.settings) system.settings = clone(patch.settings);
    if (patch.status) system.status = patch.status;
    system.updatedAt = nowIso();
    return clone(system);
  }

  listMappings(actor: Actor, filter: { systemId?: string; entityType?: MappingEntityType } = {}) {
    return clone([...this.mappings.values()]
      .filter((mapping) => mapping.organizationId === actor.organization.id)
      .filter((mapping) => !filter.systemId || mapping.systemId === filter.systemId)
      .filter((mapping) => !filter.entityType || mapping.entityType === filter.entityType)
      .sort((a, b) => a.entityType.localeCompare(b.entityType) || a.externalId.localeCompare(b.externalId)));
  }

  listTasks(actor: Actor, filter: { systemId?: string; status?: SyncTask["status"] } = {}) {
    return clone([...this.tasks.values()]
      .filter((task) => task.organizationId === actor.organization.id)
      .filter((task) => !filter.systemId || task.systemId === filter.systemId)
      .filter((task) => !filter.status || task.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  getTask(actor: Actor, taskId: string) {
    return clone(this.requireTask(actor, taskId));
  }

  listLogs(actor: Actor, filter: { systemId?: string; taskId?: string; status?: SyncLogEntry["status"] } = {}) {
    return clone([...this.logs.values()]
      .filter((log) => log.organizationId === actor.organization.id)
      .filter((log) => !filter.systemId || log.systemId === filter.systemId)
      .filter((log) => !filter.taskId || log.taskId === filter.taskId)
      .filter((log) => !filter.status || log.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  listDeliveryProviders(actor: Actor) {
    return clone([...this.deliveryProviders.values()]
      .filter((provider) => provider.organizationId === actor.organization.id)
      .sort((a, b) => a.code.localeCompare(b.code)));
  }

  createDeliveryProvider(actor: Actor, input: DeliveryProviderInput) {
    const code = requiredString(input, "code");
    if (this.listDeliveryProviders(actor).some((provider) => provider.code === code)) {
      throw new IntegrationsError("DELIVERY_PROVIDER_CODE_DUPLICATE", `Duplicate delivery provider code: ${code}`, 409);
    }
    const at = nowIso();
    const provider: DeliveryProvider = {
      id: createId("dprov"),
      organizationId: actor.organization.id,
      code,
      name: requiredString(input, "name"),
      channel: requiredDeliveryChannel(input.channel),
      transport: input.transport ?? "api",
      baseUrl: optionalString(input, "baseUrl"),
      authType: input.authType ?? "none",
      secretRef: typeof input.secret === "string" && input.secret.trim().length > 0 ? createId("secret") : undefined,
      settings: input.settings ?? {},
      status: input.status ?? "draft",
      createdAt: at,
      updatedAt: at
    };
    this.deliveryProviders.set(provider.id, provider);
    return clone(provider);
  }

  updateDeliveryProvider(actor: Actor, providerId: string, patch: Partial<DeliveryProviderInput>) {
    const provider = this.requireDeliveryProvider(actor, providerId);
    if (patch.code && patch.code !== provider.code && this.listDeliveryProviders(actor).some((item) => item.code === patch.code)) {
      throw new IntegrationsError("DELIVERY_PROVIDER_CODE_DUPLICATE", `Duplicate delivery provider code: ${patch.code}`, 409);
    }
    if (patch.code) provider.code = requiredString(patch, "code");
    if (patch.name) provider.name = requiredString(patch, "name");
    if (patch.channel) provider.channel = requiredDeliveryChannel(patch.channel);
    if (patch.transport) provider.transport = patch.transport;
    if (patch.baseUrl !== undefined) provider.baseUrl = optionalString(patch, "baseUrl");
    if (patch.authType) provider.authType = patch.authType;
    if (patch.secret !== undefined) {
      provider.secretRef = typeof patch.secret === "string" && patch.secret.trim().length > 0 ? createId("secret") : undefined;
    }
    if (patch.settings) provider.settings = clone(patch.settings);
    if (patch.status) provider.status = patch.status;
    provider.updatedAt = nowIso();
    return clone(provider);
  }

  listDeliveryAttempts(actor: Actor, filter: { providerId?: string; status?: DeliveryAttempt["status"] } = {}) {
    return clone([...this.deliveryAttempts.values()]
      .filter((attempt) => attempt.organizationId === actor.organization.id)
      .filter((attempt) => !filter.providerId || attempt.providerId === filter.providerId)
      .filter((attempt) => !filter.status || attempt.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  listDeadLetters(actor: Actor, filter: { sourceType?: IntegrationDeadLetter["sourceType"]; status?: IntegrationDeadLetter["status"] } = {}) {
    return clone([...this.deadLetters.values()]
      .filter((deadLetter) => deadLetter.organizationId === actor.organization.id)
      .filter((deadLetter) => !filter.sourceType || deadLetter.sourceType === filter.sourceType)
      .filter((deadLetter) => !filter.status || deadLetter.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  createImportTask(actor: Actor, systemId: string, entityType: ImportEntityType, input: ImportRowsInput) {
    assertImportEntity(entityType);
    this.requireSystem(actor, systemId);
    if (!Array.isArray(input.rows)) throw new IntegrationsError("SYNC_ROWS_REQUIRED", "rows array is required");
    return this.createTask(actor, systemId, "import", entityType, { rows: input.rows }, input.maxAttempts, input.idempotencyKey, input.externalObjectId);
  }

  createExportTask(actor: Actor, systemId: string, entityType: ExportEntityType, input: ExportRowsInput = {}) {
    assertExportEntity(entityType);
    this.requireSystem(actor, systemId);
    return this.createTask(actor, systemId, "export", entityType, { orderIds: input.orderIds ?? [] }, input.maxAttempts, input.idempotencyKey, input.externalObjectId);
  }

  runTask(actor: Actor, taskId: string) {
    const task = this.requireTask(actor, taskId);
    const system = this.requireSystem(actor, task.systemId);
    if (task.status === "running") return clone(task);
    if (task.status === "success") return clone(task);
    task.status = "running";
    task.startedAt = nowIso();
    task.updatedAt = task.startedAt;
    task.attempts += 1;
    try {
      const result = task.direction === "import"
        ? this.runImportTask(actor, system, task, task.entityType as ImportEntityType)
        : this.runExportTask(actor, system, task, task.entityType as ExportEntityType);
      task.result = result;
      task.errors = result.rowsFailed > 0 ? task.errors : [];
      task.status = statusFromResult(result);
      task.completedAt = nowIso();
      task.updatedAt = task.completedAt;
    } catch (error) {
      const taskError = objectError(error);
      task.errors = [taskError];
      task.result = emptyResult(1, 1);
      task.status = "failed";
      task.completedAt = nowIso();
      task.updatedAt = task.completedAt;
      this.addLog(actor, system, task, "failed", task.entityType, undefined, undefined, taskError.message, taskError);
    }
    if (task.status === "failed" && task.attempts >= task.maxAttempts && task.errors[0]) {
      task.deadLetterId = this.upsertDeadLetter(actor, {
        sourceType: "sync_task",
        sourceId: task.id,
        systemId: system.id,
        reasonCode: task.errors[0].code,
        message: task.errors[0].message,
        payload: {
          systemId: task.systemId,
          direction: task.direction,
          entityType: task.entityType,
          payload: clone(task.payload),
          maxAttempts: task.maxAttempts,
          idempotencyKey: task.idempotencyKey
        }
      }).id;
      task.updatedAt = nowIso();
    }
    return clone(task);
  }

  retryTask(actor: Actor, taskId: string, input: RetryTaskInput = {}) {
    const task = this.requireTask(actor, taskId);
    if (task.status === "running") {
      throw new IntegrationsError("SYNC_TASK_RUNNING", "Running task cannot be retried", 409);
    }
    if (task.attempts >= task.maxAttempts && !input.payload) {
      throw new IntegrationsError("SYNC_TASK_ATTEMPTS_EXCEEDED", "Task maxAttempts exceeded", 409);
    }
    task.payload = input.payload ? clone(input.payload) : task.payload;
    task.status = "queued";
    task.errors = [];
    task.result = undefined;
    task.startedAt = undefined;
    task.completedAt = undefined;
    task.updatedAt = nowIso();
    return clone(task);
  }

  async testDeliveryProvider(actor: Actor, providerId: string, input: DeliveryProviderTestInput = {}): Promise<DeliveryProviderTestResult> {
    const provider = this.requireDeliveryProvider(actor, providerId);
    const recipient = input.recipient?.trim() || defaultDeliveryRecipient(provider.channel);
    const body = input.body?.trim() || defaultDeliveryBody(provider.channel);
    const at = nowIso();
    try {
      const result = await this.deliveryAdapter.test(clone(provider), {
        ...input,
        recipient,
        body
      });
      provider.status = result.status;
      provider.lastCheckedAt = result.checkedAt;
      provider.lastError = result.ok ? undefined : result.message;
      provider.updatedAt = at;
      this.addDeliveryAttempt(actor, provider, {
        action: "test",
        recipient,
        subject: input.subject?.trim(),
        title: input.title?.trim(),
        body,
        maxAttempts: 1,
        status: result.ok ? "success" : "failed",
        metadata: { checkedAt: result.checkedAt }
      });
      return clone(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      provider.status = "error";
      provider.lastCheckedAt = at;
      provider.lastError = message;
      provider.updatedAt = at;
      this.addDeliveryAttempt(actor, provider, {
        action: "test",
        recipient,
        subject: input.subject?.trim(),
        title: input.title?.trim(),
        body,
        maxAttempts: 1,
        status: "failed",
        errorMessage: message
      });
      return {
        ok: false,
        status: "error",
        message,
        checkedAt: at
      };
    }
  }

  async sendDelivery(actor: Actor, providerId: string, input: DeliverySendInput) {
    const provider = this.requireDeliveryProvider(actor, providerId);
    return this.sendDeliveryInternal(actor, provider, input, "send");
  }

  async replayDeadLetter(actor: Actor, deadLetterId: string, input: ReplayDeadLetterInput = {}) {
    const deadLetter = this.requireDeadLetter(actor, deadLetterId);
    const replayCount = deadLetter.replayCount + 1;
    const replayedAt = nowIso();
    if (deadLetter.sourceType === "sync_task") {
      const systemId = requiredPayloadString(deadLetter.payload, "systemId");
      this.requireSystem(actor, systemId);
      const direction = requiredPayloadString(deadLetter.payload, "direction") as SyncDirection;
      const entityType = requiredPayloadString(deadLetter.payload, "entityType") as SyncEntityType;
      const payload = input.payload ? clone(input.payload) : clone(objectPayload(deadLetter.payload, "payload"));
      const maxAttempts = input.maxAttempts ?? optionalPayloadNumber(deadLetter.payload, "maxAttempts") ?? 3;
      const idempotencyKey = input.idempotencyKey?.trim() || `replay:${deadLetter.id}:${replayCount}`;
      const task = this.createTask(actor, systemId, direction, entityType, payload, maxAttempts, idempotencyKey);
      deadLetter.status = "replayed";
      deadLetter.replayCount = replayCount;
      deadLetter.lastReplayedAt = replayedAt;
      deadLetter.replayedTaskId = task.id;
      deadLetter.updatedAt = replayedAt;
      return {
        deadLetter: clone(deadLetter),
        task
      };
    }

    const providerId = requiredPayloadString(deadLetter.payload, "providerId");
    const provider = this.requireDeliveryProvider(actor, providerId);
    const attempt = await this.sendDeliveryInternal(actor, provider, {
      recipient: input.recipient?.trim() || optionalPayloadString(deadLetter.payload, "recipient"),
      subject: input.subject?.trim() || optionalPayloadString(deadLetter.payload, "subject"),
      title: input.title?.trim() || optionalPayloadString(deadLetter.payload, "title"),
      body: input.body?.trim() || optionalPayloadString(deadLetter.payload, "body") || defaultDeliveryBody(provider.channel),
      idempotencyKey: input.idempotencyKey?.trim() || `replay:${deadLetter.id}:${replayCount}`,
      maxAttempts: input.maxAttempts ?? optionalPayloadNumber(deadLetter.payload, "maxAttempts") ?? 1,
      simulateError: input.simulateError,
      metadata: {
        ...objectPayload(deadLetter.payload, "metadata"),
        ...(input.metadata ?? {})
      }
    }, "replay");
    deadLetter.status = "replayed";
    deadLetter.replayCount = replayCount;
    deadLetter.lastReplayedAt = replayedAt;
    deadLetter.replayedAttemptId = attempt.id;
    deadLetter.updatedAt = replayedAt;
    return {
      deadLetter: clone(deadLetter),
      attempt
    };
  }

  listOperatorFeed(actor: Actor, limit?: number): IntegrationActivity[] {
    const feed = [
      ...this.integrationActivities(actor),
      ...this.tracking.listMonitoringActivity(actor).map((entry) => ({
        id: entry.id,
        organizationId: entry.organizationId,
        source: "tracking" as const,
        category: entry.kind,
        provider: entry.provider,
        providerId: entry.connectionId,
        vehicleId: entry.vehicleId,
        severity: entry.severity,
        status: entry.status,
        message: entry.message,
        createdAt: entry.createdAt,
        details: clone(entry.details)
      })),
      ...this.documents.listOperatorActivity(actor).map((entry) => ({
        id: entry.id,
        organizationId: entry.organizationId,
        source: "documents" as const,
        category: entry.kind,
        provider: entry.provider,
        documentId: entry.documentId,
        orderId: entry.orderId,
        severity: entry.severity,
        status: entry.status,
        message: entry.message,
        createdAt: entry.createdAt,
        details: clone(entry.details)
      }))
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return clone(typeof limit === "number" && Number.isFinite(limit) ? feed.slice(0, Math.max(0, limit)) : feed);
  }

  listAlerts(actor: Actor, limit?: number) {
    const alerts = this.listOperatorFeed(actor)
      .filter((entry) => entry.severity === "warning" || entry.severity === "error");
    return clone(typeof limit === "number" && Number.isFinite(limit) ? alerts.slice(0, Math.max(0, limit)) : alerts);
  }

  getMonitoringOverview(actor: Actor, limit = 10): IntegrationMonitoringOverview {
    const allAlerts = this.listAlerts(actor);
    return {
      totals: {
        activeSystems: this.listSystems(actor).filter((system) => system.status === "active").length,
        queuedTasks: this.listTasks(actor, { status: "queued" }).length,
        failedTasks: this.listTasks(actor, { status: "failed" }).length,
        openDeadLetters: this.listDeadLetters(actor, { status: "open" }).length,
        activeDeliveryProviders: this.listDeliveryProviders(actor).filter((provider) => provider.status === "active").length,
        failingDeliveryProviders: this.listDeliveryProviders(actor).filter((provider) => provider.status === "error").length,
        alerts: allAlerts.length
      },
      alerts: clone(allAlerts.slice(0, Math.max(0, limit))),
      latest: this.listOperatorFeed(actor, limit)
    };
  }

  async importFromAdapter(actor: Actor, systemId: string, entityType: ImportEntityType, adapter: IntegrationAdapter) {
    const system = this.requireSystem(actor, systemId);
    const pulled = await adapter.pull(clone(system), entityType);
    const task = this.createImportTask(actor, systemId, entityType, { rows: pulled.rows });
    return this.runTask(actor, task.id);
  }

  async exportToAdapter(actor: Actor, systemId: string, entityType: ExportEntityType, adapter: IntegrationAdapter, input: ExportRowsInput = {}) {
    const system = this.requireSystem(actor, systemId);
    const task = this.createExportTask(actor, systemId, entityType, input);
    const completed = this.runTask(actor, task.id);
    const rows = completed.result?.rows ?? [];
    const pushed = await adapter.push(clone(system), entityType, rows);
    const stored = this.requireTask(actor, completed.id);
    stored.result = {
      ...(stored.result ?? emptyResult(0, 0)),
      pushed: pushed.accepted === rows.length
    };
    stored.updatedAt = nowIso();
    return clone(stored);
  }

  private createTask(
    actor: Actor,
    systemId: string,
    direction: SyncDirection,
    entityType: SyncEntityType,
    payload: Record<string, unknown>,
    maxAttempts = 3,
    idempotencyKey?: string,
    externalObjectId?: string
  ) {
    const normalizedIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);
    const existing = this.findTaskByIdempotency(actor, systemId, direction, entityType, normalizedIdempotencyKey);
    if (existing) return clone(existing);
    const at = nowIso();
    const task: SyncTask = {
      id: createId("stask"),
      organizationId: actor.organization.id,
      systemId,
      direction,
      entityType,
      status: "queued",
      attempts: 0,
      maxAttempts,
      idempotencyKey: normalizedIdempotencyKey,
      externalObjectId: externalObjectId?.trim() || undefined,
      payload: clone(payload),
      errors: [],
      createdAt: at,
      updatedAt: at
    };
    this.tasks.set(task.id, task);
    return clone(task);
  }

  private runImportTask(actor: Actor, system: SyncSystem, task: SyncTask, entityType: ImportEntityType): SyncTaskResult {
    const rows = rowsFromPayload(task.payload);
    const result = emptyResult(rows.length, 0);
    task.errors = [];
    rows.forEach((row, index) => {
      const rowNumber = index + 1;
      const externalId = typeof row.externalId === "string" ? row.externalId : undefined;
      try {
        const outcome = this.importOne(actor, system, entityType, row, rowNumber);
        result.rowsSuccess += 1;
        result.created += outcome.created ? 1 : 0;
        result.updated += outcome.created ? 0 : 1;
        this.addLog(actor, system, task, "success", entityType, externalId, outcome.internalId, outcome.created ? "Object imported" : "Object updated", undefined, row);
      } catch (error) {
        const syncError = objectError(error, rowNumber, externalId);
        result.rowsFailed += 1;
        task.errors.push(syncError);
        this.addLog(actor, system, task, "failed", entityType, externalId, undefined, syncError.message, syncError, row);
      }
    });
    return result;
  }

  private runExportTask(actor: Actor, system: SyncSystem, task: SyncTask, entityType: ExportEntityType): SyncTaskResult {
    const rows = this.buildExportRows(actor, system, entityType, orderIdsFromPayload(task.payload));
    const result = emptyResult(rows.length, 0);
    task.errors = [];
    const exportedRows: Record<string, unknown>[] = [];
    rows.forEach((row) => {
      const externalId = typeof row.externalId === "string" ? row.externalId : undefined;
      try {
        if (!externalId) throw new IntegrationsError("SYNC_MAPPING_MISSING", "Order external mapping is required for export");
        result.rowsSuccess += 1;
        result.exported += 1;
        exportedRows.push(row);
        this.addLog(actor, system, task, "success", entityType, externalId, String(row.orderId), "Object exported", undefined, row);
      } catch (error) {
        const syncError = objectError(error, undefined, externalId);
        result.rowsFailed += 1;
        task.errors.push(syncError);
        this.addLog(actor, system, task, "failed", entityType, externalId, String(row.orderId ?? ""), syncError.message, syncError, row);
      }
    });
    result.rows = exportedRows;
    return result;
  }

  private importOne(actor: Actor, system: SyncSystem, entityType: ImportEntityType, row: Record<string, unknown>, rowNumber: number): ImportOutcome {
    if (entityType === "vehicles") return this.importVehicle(actor, system, row, rowNumber);
    if (entityType === "trailers") return this.importTrailer(actor, system, row, rowNumber);
    if (entityType === "drivers") return this.importDriver(actor, system, row, rowNumber);
    if (entityType === "orders") return this.importOrder(actor, system, row, rowNumber);
    throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported import entity: ${entityType}`);
  }

  private importVehicle(actor: Actor, system: SyncSystem, row: Record<string, unknown>, rowNumber: number): ImportOutcome {
    const externalId = requiredString(row, "externalId", rowNumber);
    const patch = {
      plateNumber: requiredString(row, "plateNumber", rowNumber),
      vin: optionalString(row, "vin"),
      brand: optionalString(row, "brand"),
      model: optionalString(row, "model"),
      vehicleType: optionalString(row, "vehicleType"),
      capacityKg: optionalNumber(row, "capacityKg"),
      volumeM3: optionalNumber(row, "volumeM3")
    };
    const existing = this.findMasterByExternal(actor, system, "vehicle", externalId, this.masterData.listVehicles(actor, true));
    if (existing) {
      const updated = this.masterData.updateVehicle(actor, existing.id, { ...patch, externalIds: mergeExternalIds(existing.externalIds, system.code, externalId) });
      if (!updated) throw new IntegrationsError("SYNC_INTERNAL_NOT_FOUND", "Vehicle not found", 404);
      this.upsertMapping(actor, system, "vehicle", externalId, updated.id);
      return { internalId: updated.id, created: false };
    }
    const created = this.masterData.createVehicle(actor, { ...patch, externalIds: { [system.code]: externalId } });
    this.upsertMapping(actor, system, "vehicle", externalId, created.id);
    return { internalId: created.id, created: true };
  }

  private importTrailer(actor: Actor, system: SyncSystem, row: Record<string, unknown>, rowNumber: number): ImportOutcome {
    const externalId = requiredString(row, "externalId", rowNumber);
    const patch = {
      plateNumber: requiredString(row, "plateNumber", rowNumber),
      trailerType: optionalString(row, "trailerType"),
      capacityKg: optionalNumber(row, "capacityKg"),
      volumeM3: optionalNumber(row, "volumeM3")
    };
    const existing = this.findMasterByExternal(actor, system, "trailer", externalId, this.masterData.listTrailers(actor, true));
    if (existing) {
      const updated = this.masterData.updateTrailer(actor, existing.id, { ...patch, externalIds: mergeExternalIds(existing.externalIds, system.code, externalId) });
      if (!updated) throw new IntegrationsError("SYNC_INTERNAL_NOT_FOUND", "Trailer not found", 404);
      this.upsertMapping(actor, system, "trailer", externalId, updated.id);
      return { internalId: updated.id, created: false };
    }
    const created = this.masterData.createTrailer(actor, { ...patch, externalIds: { [system.code]: externalId } });
    this.upsertMapping(actor, system, "trailer", externalId, created.id);
    return { internalId: created.id, created: true };
  }

  private importDriver(actor: Actor, system: SyncSystem, row: Record<string, unknown>, rowNumber: number): ImportOutcome {
    const externalId = requiredString(row, "externalId", rowNumber);
    const patch = {
      fullName: requiredString(row, "fullName", rowNumber),
      phone: optionalString(row, "phone"),
      licenseNumber: optionalString(row, "licenseNumber")
    };
    const existing = this.findMasterByExternal(actor, system, "driver", externalId, this.masterData.listDrivers(actor, true));
    if (existing) {
      const updated = this.masterData.updateDriver(actor, existing.id, { ...patch, externalIds: mergeExternalIds(existing.externalIds, system.code, externalId) });
      if (!updated) throw new IntegrationsError("SYNC_INTERNAL_NOT_FOUND", "Driver not found", 404);
      this.upsertMapping(actor, system, "driver", externalId, updated.id);
      return { internalId: updated.id, created: false };
    }
    const created = this.masterData.createDriver(actor, { ...patch, externalIds: { [system.code]: externalId } });
    this.upsertMapping(actor, system, "driver", externalId, created.id);
    return { internalId: created.id, created: true };
  }

  private importOrder(actor: Actor, system: SyncSystem, row: Record<string, unknown>, rowNumber: number): ImportOutcome {
    const externalId = requiredString(row, "externalId", rowNumber);
    const customerId = this.resolveCustomer(actor, system, row);
    const input: CreateOrderInput = {
      number: optionalString(row, "number"),
      source: "erp",
      customerId,
      plannedStartAt: optionalString(row, "plannedStartAt"),
      plannedEndAt: optionalString(row, "plannedEndAt"),
      priceAmount: optionalNumber(row, "priceAmount"),
      priceCurrency: optionalString(row, "priceCurrency"),
      cargo: objectField(row, "cargo") as CreateOrderInput["cargo"],
      points: pointsFromRow(row, rowNumber)
    };
    const existingId = this.findMapping(actor, system.id, "order", externalId)?.internalId;
    if (existingId) {
      const updated = this.tms.updateOrder(actor, existingId, input);
      this.ensureAssignment(actor, system, updated, row);
      this.upsertMapping(actor, system, "order", externalId, updated.order.id);
      return { internalId: updated.order.id, created: false };
    }
    const created = this.tms.createOrder(actor, input);
    this.ensureAssignment(actor, system, created, row);
    this.upsertMapping(actor, system, "order", externalId, created.order.id);
    return { internalId: created.order.id, created: true };
  }

  private resolveCustomer(actor: Actor, system: SyncSystem, row: Record<string, unknown>) {
    const externalId = optionalString(row, "customerExternalId");
    if (!externalId) return undefined;
    const mapped = this.findMapping(actor, system.id, "counterparty", externalId);
    if (mapped) return mapped.internalId;
    const existing = this.masterData.listCounterparties(actor, true)
      .find((counterparty) => counterparty.externalIds[system.code] === externalId);
    if (existing) {
      this.upsertMapping(actor, system, "counterparty", externalId, existing.id);
      return existing.id;
    }
    const customerName = optionalString(row, "customerName");
    if (!customerName) throw new IntegrationsError("SYNC_CUSTOMER_NAME_REQUIRED", "customerName is required for unknown customerExternalId", 400, { externalId });
    const created = this.masterData.createCounterparty(actor, {
      name: customerName,
      type: "customer",
      externalIds: { [system.code]: externalId }
    });
    this.upsertMapping(actor, system, "counterparty", externalId, created.id);
    return created.id;
  }

  private ensureAssignment(actor: Actor, system: SyncSystem, order: OrderDetails, row: Record<string, unknown>) {
    const assignment: CreateAssignmentInput = {
      vehicleId: this.resolveMappedId(actor, system, "vehicle", optionalString(row, "vehicleExternalId")),
      trailerId: this.resolveMappedId(actor, system, "trailer", optionalString(row, "trailerExternalId")),
      driverId: this.resolveMappedId(actor, system, "driver", optionalString(row, "driverExternalId")),
      validFrom: order.order.plannedStartAt,
      validTo: order.order.plannedEndAt
    };
    if (!assignment.vehicleId && !assignment.trailerId && !assignment.driverId) return;
    const exists = this.tms.listAssignments(actor, order.order.id).some((item) =>
      item.vehicleId === assignment.vehicleId &&
      item.trailerId === assignment.trailerId &&
      item.driverId === assignment.driverId
    );
    if (!exists) this.tms.createAssignment(actor, order.order.id, assignment);
  }

  private buildExportRows(actor: Actor, system: SyncSystem, entityType: ExportEntityType, orderIds: string[]) {
    const selected = this.tms.listOrders(actor)
      .filter((order) => orderIds.length === 0 || orderIds.includes(order.id));
    if (entityType === "order_statuses") {
      return selected.map((order) => ({
        externalId: this.findExternalId(actor, system.id, "order", order.id),
        orderId: order.id,
        number: order.number,
        status: order.status,
        updatedAt: order.updatedAt
      }));
    }
    if (entityType === "execution_facts") {
      return selected.map((order) => {
        const details = this.tms.getOrder(actor, order.id);
        return {
          externalId: this.findExternalId(actor, system.id, "order", order.id),
          orderId: order.id,
          number: order.number,
          status: order.status,
          completedAt: order.completedAt,
          points: details?.points.map((point) => ({
            type: point.type,
            addressText: point.addressText,
            status: point.status,
            actualArrivalAt: point.actualArrivalAt,
            actualDepartureAt: point.actualDepartureAt
          })) ?? []
        };
      });
    }
    throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported export entity: ${entityType}`);
  }

  private findMasterByExternal<T extends Vehicle | Trailer | Driver | Counterparty>(actor: Actor, system: SyncSystem, entityType: MappingEntityType, externalId: string, values: T[]) {
    const mapped = this.findMapping(actor, system.id, entityType, externalId);
    if (mapped) return values.find((item) => item.id === mapped.internalId);
    return values.find((item) => item.externalIds[system.code] === externalId);
  }

  private resolveMappedId(actor: Actor, system: SyncSystem, entityType: MappingEntityType, externalId?: string) {
    if (!externalId) return undefined;
    const mapped = this.findMapping(actor, system.id, entityType, externalId);
    if (mapped) return mapped.internalId;
    const values = entityType === "vehicle" ? this.masterData.listVehicles(actor, true)
      : entityType === "trailer" ? this.masterData.listTrailers(actor, true)
        : entityType === "driver" ? this.masterData.listDrivers(actor, true)
          : [];
    const entity = values.find((item) => item.externalIds[system.code] === externalId);
    if (!entity) throw new IntegrationsError("SYNC_MAPPING_MISSING", `External ${entityType} mapping not found: ${externalId}`, 404);
    this.upsertMapping(actor, system, entityType, externalId, entity.id);
    return entity.id;
  }

  private findMapping(actor: Actor, systemId: string, entityType: MappingEntityType, externalId: string) {
    return [...this.mappings.values()].find((mapping) =>
      mapping.organizationId === actor.organization.id &&
      mapping.systemId === systemId &&
      mapping.entityType === entityType &&
      mapping.externalId === externalId
    );
  }

  private findExternalId(actor: Actor, systemId: string, entityType: MappingEntityType, internalId: string) {
    return [...this.mappings.values()].find((mapping) =>
      mapping.organizationId === actor.organization.id &&
      mapping.systemId === systemId &&
      mapping.entityType === entityType &&
      mapping.internalId === internalId
    )?.externalId;
  }

  private findTaskByIdempotency(
    actor: Actor,
    systemId: string,
    direction: SyncDirection,
    entityType: SyncEntityType,
    idempotencyKey?: string
  ) {
    if (!idempotencyKey) return undefined;
    return [...this.tasks.values()].find((task) =>
      task.organizationId === actor.organization.id &&
      task.systemId === systemId &&
      task.direction === direction &&
      task.entityType === entityType &&
      task.idempotencyKey === idempotencyKey
    );
  }

  private upsertMapping(actor: Actor, system: SyncSystem, entityType: MappingEntityType, externalId: string, internalId: string) {
    const existing = this.findMapping(actor, system.id, entityType, externalId);
    const at = nowIso();
    if (existing) {
      existing.internalId = internalId;
      existing.updatedAt = at;
      existing.lastSyncedAt = at;
      return existing;
    }
    const mapping: ExternalMapping = {
      id: createId("map"),
      organizationId: actor.organization.id,
      systemId: system.id,
      entityType,
      externalId,
      internalId,
      createdAt: at,
      updatedAt: at,
      lastSyncedAt: at
    };
    this.mappings.set(mapping.id, mapping);
    return mapping;
  }

  private addLog(
    actor: Actor,
    system: SyncSystem,
    task: SyncTask,
    status: SyncLogEntry["status"],
    entityType: SyncEntityType,
    externalId: string | undefined,
    internalId: string | undefined,
    message: string,
    error?: SyncObjectError,
    payload?: Record<string, unknown>
  ) {
    const log: SyncLogEntry = {
      id: createId("slog"),
      organizationId: actor.organization.id,
      systemId: system.id,
      taskId: task.id,
      direction: task.direction,
      entityType,
      status,
      externalId,
      internalId,
      message,
      error,
      payload,
      createdAt: nowIso()
    };
    this.logs.set(log.id, log);
    return log;
  }

  private async sendDeliveryInternal(
    actor: Actor,
    provider: DeliveryProvider,
    input: DeliverySendInput,
    action: DeliveryAttempt["action"]
  ) {
    const recipient = input.recipient?.trim();
    if (!recipient) throw new IntegrationsError("DELIVERY_RECIPIENT_REQUIRED", "recipient is required");
    const body = input.body?.trim();
    if (!body) throw new IntegrationsError("DELIVERY_BODY_REQUIRED", "body is required");
    const idempotencyKey = normalizeIdempotencyKey(input.idempotencyKey);
    if (idempotencyKey) {
      const existing = [...this.deliveryAttempts.values()].find((attempt) =>
        attempt.organizationId === actor.organization.id &&
        attempt.providerId === provider.id &&
        attempt.idempotencyKey === idempotencyKey
      );
      if (existing) return clone(existing);
    }

    try {
      const result = await this.deliveryAdapter.send(clone(provider), {
        ...input,
        recipient,
        body,
        idempotencyKey
      });
      const attempt = this.addDeliveryAttempt(actor, provider, {
        action,
        recipient,
        subject: input.subject?.trim(),
        title: input.title?.trim(),
        body,
        idempotencyKey,
        maxAttempts: input.maxAttempts ?? 1,
        status: "success",
        providerMessageId: result.providerMessageId,
        metadata: input.metadata ?? {}
      });
      provider.status = "active";
      provider.lastError = undefined;
      provider.updatedAt = nowIso();
      return clone(attempt);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempt = this.addDeliveryAttempt(actor, provider, {
        action,
        recipient,
        subject: input.subject?.trim(),
        title: input.title?.trim(),
        body,
        idempotencyKey,
        maxAttempts: input.maxAttempts ?? 1,
        status: "failed",
        errorMessage: message,
        metadata: input.metadata ?? {}
      });
      provider.status = "error";
      provider.lastError = message;
      provider.updatedAt = nowIso();
      if (attempt.attempts >= attempt.maxAttempts) {
        const deadLetter = this.upsertDeadLetter(actor, {
          sourceType: "delivery_attempt",
          sourceId: attempt.id,
          providerId: provider.id,
          reasonCode: "DELIVERY_SEND_FAILED",
          message,
          payload: {
            providerId: provider.id,
            recipient,
            subject: input.subject?.trim(),
            title: input.title?.trim(),
            body,
            idempotencyKey,
            maxAttempts: attempt.maxAttempts,
            metadata: clone(input.metadata ?? {})
          }
        });
        const stored = this.deliveryAttempts.get(attempt.id);
        if (stored) {
          stored.deadLetterId = deadLetter.id;
          stored.updatedAt = nowIso();
        }
        return clone(stored ?? attempt);
      }
      return clone(attempt);
    }
  }

  private addDeliveryAttempt(
    actor: Actor,
    provider: DeliveryProvider,
    input: {
      action: DeliveryAttempt["action"];
      recipient: string;
      subject?: string;
      title?: string;
      body: string;
      idempotencyKey?: string;
      maxAttempts: number;
      status: DeliveryAttempt["status"];
      providerMessageId?: string;
      errorMessage?: string;
      metadata?: Record<string, unknown>;
    }
  ) {
    const at = nowIso();
    const attempt: DeliveryAttempt = {
      id: createId("datt"),
      organizationId: actor.organization.id,
      providerId: provider.id,
      channel: provider.channel,
      action: input.action,
      recipient: input.recipient,
      subject: input.subject,
      title: input.title,
      body: input.body,
      idempotencyKey: input.idempotencyKey,
      attempts: 1,
      maxAttempts: input.maxAttempts,
      status: input.status,
      providerMessageId: input.providerMessageId,
      errorMessage: input.errorMessage,
      metadata: clone(input.metadata ?? {}),
      createdAt: at,
      updatedAt: at
    };
    this.deliveryAttempts.set(attempt.id, attempt);
    return attempt;
  }

  private integrationActivities(actor: Actor): IntegrationActivity[] {
    const taskEntries = this.listLogs(actor).map((log) => ({
      id: `sync-log:${log.id}`,
      organizationId: log.organizationId,
      source: "integrations" as const,
      category: "sync_log",
      provider: this.systems.get(log.systemId)?.code,
      systemId: log.systemId,
      taskId: log.taskId,
      severity: log.status === "failed" ? "error" as const : "success" as const,
      status: log.status,
      message: log.message,
      createdAt: log.createdAt,
      details: {
        entityType: log.entityType,
        direction: log.direction,
        externalId: log.externalId,
        internalId: log.internalId,
        error: clone(log.error ?? {})
      }
    }));

    const deliveryEntries = this.listDeliveryAttempts(actor).map((attempt) => ({
      id: `delivery:${attempt.id}`,
      organizationId: attempt.organizationId,
      source: "integrations" as const,
      category: "delivery_attempt",
      provider: this.deliveryProviders.get(attempt.providerId)?.code,
      providerId: attempt.providerId,
      severity: attempt.status === "failed" ? "error" as const : "success" as const,
      status: attempt.status,
      message: attempt.status === "failed"
        ? attempt.errorMessage ?? "Delivery attempt failed"
        : `Delivery ${attempt.action} accepted for ${attempt.recipient}`,
      createdAt: attempt.createdAt,
      details: {
        action: attempt.action,
        channel: attempt.channel,
        recipient: attempt.recipient,
        providerMessageId: attempt.providerMessageId,
        deadLetterId: attempt.deadLetterId,
        metadata: clone(attempt.metadata)
      }
    }));

    const deadLetterEntries = this.listDeadLetters(actor, { status: "open" }).map((deadLetter) => ({
      id: `dead-letter:${deadLetter.id}`,
      organizationId: deadLetter.organizationId,
      source: "integrations" as const,
      category: "dead_letter",
      provider: deadLetter.systemId
        ? this.systems.get(deadLetter.systemId)?.code
        : this.deliveryProviders.get(deadLetter.providerId ?? "")?.code,
      systemId: deadLetter.systemId,
      providerId: deadLetter.providerId,
      taskId: deadLetter.sourceType === "sync_task" ? deadLetter.sourceId : undefined,
      severity: "error" as const,
      status: deadLetter.status,
      message: deadLetter.message,
      createdAt: deadLetter.createdAt,
      details: {
        sourceType: deadLetter.sourceType,
        sourceId: deadLetter.sourceId,
        reasonCode: deadLetter.reasonCode,
        replayCount: deadLetter.replayCount
      }
    }));

    return [...taskEntries, ...deliveryEntries, ...deadLetterEntries];
  }

  private upsertDeadLetter(
    actor: Actor,
    input: {
      sourceType: IntegrationDeadLetter["sourceType"];
      sourceId: string;
      systemId?: string;
      providerId?: string;
      reasonCode: string;
      message: string;
      payload: Record<string, unknown>;
    }
  ) {
    const existing = [...this.deadLetters.values()].find((deadLetter) =>
      deadLetter.organizationId === actor.organization.id &&
      deadLetter.sourceType === input.sourceType &&
      deadLetter.sourceId === input.sourceId
    );
    const at = nowIso();
    if (existing) {
      existing.systemId = input.systemId;
      existing.providerId = input.providerId;
      existing.reasonCode = input.reasonCode;
      existing.message = input.message;
      existing.payload = clone(input.payload);
      existing.status = "open";
      existing.updatedAt = at;
      return existing;
    }
    const deadLetter: IntegrationDeadLetter = {
      id: createId("dlq"),
      organizationId: actor.organization.id,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      systemId: input.systemId,
      providerId: input.providerId,
      reasonCode: input.reasonCode,
      message: input.message,
      payload: clone(input.payload),
      status: "open",
      replayCount: 0,
      createdAt: at,
      updatedAt: at
    };
    this.deadLetters.set(deadLetter.id, deadLetter);
    return deadLetter;
  }

  private requireSystem(actor: Actor, systemId: string) {
    const system = this.systems.get(systemId);
    if (!system || system.organizationId !== actor.organization.id) {
      throw new IntegrationsError("SYNC_SYSTEM_NOT_FOUND", "Sync system not found", 404);
    }
    if (system.status === "disabled") {
      throw new IntegrationsError("SYNC_SYSTEM_DISABLED", "Sync system is disabled", 409);
    }
    return system;
  }

  private requireTask(actor: Actor, taskId: string) {
    const task = this.tasks.get(taskId);
    if (!task || task.organizationId !== actor.organization.id) {
      throw new IntegrationsError("SYNC_TASK_NOT_FOUND", "Sync task not found", 404);
    }
    return task;
  }

  private requireDeliveryProvider(actor: Actor, providerId: string) {
    const provider = this.resolveDeliveryProvider(actor, providerId);
    if (!provider || provider.organizationId !== actor.organization.id) {
      throw new IntegrationsError("DELIVERY_PROVIDER_NOT_FOUND", "Delivery provider not found", 404);
    }
    if (provider.status === "disabled") {
      throw new IntegrationsError("DELIVERY_PROVIDER_DISABLED", "Delivery provider is disabled", 409);
    }
    return provider;
  }

  private requireDeadLetter(actor: Actor, deadLetterId: string) {
    const deadLetter = this.deadLetters.get(deadLetterId);
    if (!deadLetter || deadLetter.organizationId !== actor.organization.id) {
      throw new IntegrationsError("DEAD_LETTER_NOT_FOUND", "Dead letter not found", 404);
    }
    return deadLetter;
  }

  private resolveDeliveryProvider(actor: Actor, providerId: string) {
    const direct = this.deliveryProviders.get(providerId);
    if (direct && direct.organizationId === actor.organization.id) return direct;

    const byCode = [...this.deliveryProviders.values()].find((provider) =>
      provider.organizationId === actor.organization.id &&
      provider.code === providerId
    );
    if (byCode) return byCode;

    if (providerId !== "email" && providerId !== "push") return undefined;
    return [...this.deliveryProviders.values()]
      .filter((provider) => provider.organizationId === actor.organization.id)
      .filter((provider) => provider.channel === providerId)
      .filter((provider) => provider.status !== "disabled")
      .sort((a, b) => deliveryProviderRank(b) - deliveryProviderRank(a) || b.updatedAt.localeCompare(a.updatedAt))[0];
  }
}

function requiredString(row: Record<string, unknown>, field: string, rowNumber?: number) {
  const value = row[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new IntegrationsError("SYNC_FIELD_REQUIRED", `${field} is required`, 400, { field, rowNumber });
  }
  return value.trim();
}

function optionalString(row: Record<string, unknown>, field: string) {
  const value = row[field];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function optionalNumber(row: Record<string, unknown>, field: string) {
  const value = row[field];
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new IntegrationsError("SYNC_FIELD_INVALID", `${field} must be a number`, 400, { field });
  return number;
}

function objectField(row: Record<string, unknown>, field: string) {
  const value = row[field];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function pointsFromRow(row: Record<string, unknown>, rowNumber: number) {
  const value = row.points;
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new IntegrationsError("SYNC_POINTS_INVALID", "points must be an array", 400, { rowNumber });
  }
  return value.map((point, index) => {
    if (!point || typeof point !== "object" || Array.isArray(point)) {
      throw new IntegrationsError("SYNC_POINT_INVALID", "point must be an object", 400, { rowNumber, pointNumber: index + 1 });
    }
    const item = point as Record<string, unknown>;
    return {
      type: requiredString(item, "type", rowNumber) as never,
      addressText: requiredString(item, "addressText", rowNumber),
      plannedArrivalFrom: optionalString(item, "plannedArrivalFrom"),
      plannedArrivalTo: optionalString(item, "plannedArrivalTo"),
      lat: optionalNumber(item, "lat"),
      lon: optionalNumber(item, "lon"),
      contactName: optionalString(item, "contactName"),
      contactPhone: optionalString(item, "contactPhone")
    };
  });
}

function rowsFromPayload(payload: Record<string, unknown>) {
  const rows = payload.rows;
  if (!Array.isArray(rows)) throw new IntegrationsError("SYNC_ROWS_REQUIRED", "rows array is required");
  return rows.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new IntegrationsError("SYNC_ROW_INVALID", "row must be an object");
    }
    return row as Record<string, unknown>;
  });
}

function orderIdsFromPayload(payload: Record<string, unknown>) {
  const orderIds = payload.orderIds;
  if (!Array.isArray(orderIds)) return [];
  return orderIds.filter((value): value is string => typeof value === "string");
}

function mergeExternalIds(existing: Record<string, string> | undefined, systemCode: string, externalId: string) {
  return {
    ...(existing ?? {}),
    [systemCode]: externalId
  };
}

function objectError(error: unknown, rowNumber?: number, externalId?: string): SyncObjectError {
  if (error instanceof IntegrationsError) {
    return {
      rowNumber,
      externalId,
      code: error.code,
      message: error.message,
      field: typeof error.details?.field === "string" ? error.details.field : undefined
    };
  }
  return {
    rowNumber,
    externalId,
    code: "SYNC_OBJECT_FAILED",
    message: error instanceof Error ? error.message : String(error)
  };
}

function emptyResult(rowsTotal: number, rowsFailed: number): SyncTaskResult {
  return {
    rowsTotal,
    rowsSuccess: 0,
    rowsFailed,
    created: 0,
    updated: 0,
    exported: 0
  };
}

function statusFromResult(result: SyncTaskResult): SyncTask["status"] {
  if (result.rowsFailed === 0) return "success";
  if (result.rowsSuccess > 0) return "partial_success";
  return "failed";
}

function assertImportEntity(entityType: ImportEntityType) {
  const allowed: ImportEntityType[] = ["vehicles", "trailers", "drivers", "orders"];
  if (!allowed.includes(entityType)) throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported import entity: ${entityType}`);
}

function assertExportEntity(entityType: ExportEntityType) {
  const allowed: ExportEntityType[] = ["order_statuses", "execution_facts"];
  if (!allowed.includes(entityType)) throw new IntegrationsError("SYNC_ENTITY_UNSUPPORTED", `Unsupported export entity: ${entityType}`);
}

function requiredDeliveryChannel(value?: DeliveryProvider["channel"]) {
  if (value === "email" || value === "push") return value;
  throw new IntegrationsError("DELIVERY_CHANNEL_REQUIRED", "channel must be email or push");
}

function defaultDeliveryRecipient(channel: DeliveryProvider["channel"]) {
  return channel === "email" ? "ops@demo.local" : "push-token-demo";
}

function defaultDeliveryBody(channel: DeliveryProvider["channel"]) {
  return channel === "email" ? "Liner31 CRM delivery provider test message." : "Liner31 CRM push provider test message.";
}

function normalizeIdempotencyKey(value?: string) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function createSecretRefs(secrets?: Record<string, string>) {
  if (!secrets) return {};
  return Object.fromEntries(
    Object.entries(secrets)
      .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
      .map(([key]) => [key, createId("secret")])
  );
}

function deliveryProviderRank(provider: DeliveryProvider) {
  if (provider.status === "active") return 2;
  if (provider.status === "draft") return 1;
  return 0;
}

function objectPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return value && typeof value === "object" && !Array.isArray(value) ? clone(value as Record<string, unknown>) : {};
}

function requiredPayloadString(payload: Record<string, unknown>, key: string) {
  const value = optionalPayloadString(payload, key);
  if (!value) throw new IntegrationsError("DEAD_LETTER_PAYLOAD_INVALID", `${key} is required in dead-letter payload`, 409);
  return value;
}

function optionalPayloadString(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function optionalPayloadNumber(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const integrationsStore = new IntegrationsStore();
