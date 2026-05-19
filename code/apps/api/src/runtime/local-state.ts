import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { adminPlatformStore } from "../admin-platform/store.ts";
import { communicationsStore } from "../communications/store.ts";
import { documentsStore } from "../documents/store.ts";
import { executionControlStore } from "../execution-control/store.ts";
import { financeStore } from "../finance/store.ts";
import { fmsStore } from "../fms/store.ts";
import { fuelStore } from "../fuel/store.ts";
import { integrationsStore } from "../integrations/store.ts";
import { loadsStore } from "../loads/store.ts";
import { mobileDriverStore } from "../mobile-driver/store.ts";
import { planningStore } from "../planning/store.ts";
import { routingStore } from "../routing/store.ts";
import { startStore } from "../start/store.ts";
import { trackingStore } from "../tracking/store.ts";
import {
  PostgresSnapshotPersistence,
  assertPostgresReady,
  resolveSnapshotMode
} from "./postgres-snapshot.ts";

type StoreRecord = Record<string, unknown>;
type MapSnapshot = Record<string, unknown[]>;
type SetMapSnapshot = Record<string, string[]>;

type RuntimeSnapshot = {
  adminPlatform?: MapSnapshot & { billingDocumentSequence?: number };
  communications?: MapSnapshot;
  documents?: MapSnapshot;
  executionControl?: MapSnapshot & { insideGeofences?: string[] };
  fms?: MapSnapshot;
  finance?: MapSnapshot & { invoiceSequence?: number; actSequence?: number };
  fuel?: MapSnapshot;
  integrations?: MapSnapshot;
  loads?: MapSnapshot & { orderSequence?: number };
  mobileDriver?: MapSnapshot;
  planning?: MapSnapshot & { revision?: number };
  routing?: MapSnapshot;
  start?: MapSnapshot & { orderIdsByOrg?: SetMapSnapshot; documentIdsByOrg?: SetMapSnapshot };
  tracking?: MapSnapshot & { acceptedByDedupeKey?: Array<[string, unknown]> };
};

const domainMaps = {
  adminPlatform: ["modules", "fieldSchemas", "serviceUsers", "billingAccounts", "billingDocuments", "billingPayments", "billingWriteOffs"],
  communications: ["settings", "threads", "messages", "deliveries", "ruleConfigs", "ruleTasks", "schedules", "digestRuns"],
  documents: ["templates", "documents", "statusEvents", "emailLogs", "edoConnections", "edoSends", "edoStatusEvents", "originalDeliveries", "originalDeliveryEvents", "certificates", "etrns", "etrnTitles", "legalSignatures", "signedLocks", "etrnOperatorSends", "etrnEvents"],
  executionControl: ["events", "incidents", "etaHistory"],
  fms: ["maintenancePlans", "serviceWorks", "inspectionRecords", "resourceDocuments", "driverRequests", "readinessEvidence", "releaseReadinessRecords", "shiftHandovers", "servicePointEvents"],
  finance: ["priceChanges", "items", "invoices", "acts", "payments"],
  fuel: ["stations", "prices", "cards", "policies", "plans", "actualRefuels", "events", "sensorSnapshots"],
  integrations: ["systems", "mappings", "tasks", "logs", "deliveryProviders", "deliveryAttempts", "deadLetters"],
  loads: ["orders", "points", "partnerOrganizations", "transportOffers", "responses", "watches", "selectionPlans"],
  mobileDriver: ["statusEvents", "documentPhotos", "chatMessages", "pushSubscriptions", "pushNotifications", "mutationReceipts"],
  planning: ["vehicleComments", "recommendations", "boardEvents"],
  routing: ["routeVersions", "routeTemplates", "pointGeofences"],
  start: ["workspaces", "savedAddresses"],
  tracking: ["trackers", "rawTelemetry", "telemetryPoints", "diagnostics", "relayFrames", "providerConnections", "trackerSensors", "trackerLogs"]
} as const;

export class LocalRuntimeStateStore {
  private filePath: string;
  private mode: "memory" | "file" | "postgres";
  private postgres?: PostgresSnapshotPersistence<RuntimeSnapshot>;

  constructor(env = process.env, postgres?: PostgresSnapshotPersistence<RuntimeSnapshot>) {
    this.mode = resolveSnapshotMode(env.CARGORUN_RUNTIME_SNAPSHOT_MODE);
    assertPostgresReady(env, this.mode, "CARGORUN_RUNTIME_SNAPSHOT_MODE");
    this.postgres = postgres ?? (this.mode === "postgres"
      ? new PostgresSnapshotPersistence<RuntimeSnapshot>({ key: "runtime-state", databaseUrl: env.DATABASE_URL })
      : undefined);
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    this.filePath = join(dataDir, "runtime-state.json");
  }

  load() {
    if (this.mode === "memory") return;
    if (this.mode === "postgres") {
      const snapshot = this.postgres?.load();
      if (snapshot) this.restore(snapshot);
      return;
    }
    if (!existsSync(this.filePath)) return;
    const raw = readFileSync(this.filePath, "utf8").trim();
    if (!raw) return;
    this.restore(JSON.parse(raw) as RuntimeSnapshot);
  }

  save() {
    if (this.mode === "memory") return;
    if (this.mode === "postgres") {
      this.postgres?.save(this.snapshot());
      return;
    }
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const tempFile = `${this.filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(this.snapshot(), null, 2)}\n`);
    renameSync(tempFile, this.filePath);
  }

  shouldCheckpoint(method?: string) {
    return this.mode !== "memory" && method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  }

  private snapshot(): RuntimeSnapshot {
    const finance = financeStore as unknown as StoreRecord;
    const executionControl = executionControlStore as unknown as StoreRecord;
    const planning = planningStore as unknown as StoreRecord;
    const start = startStore as unknown as StoreRecord;
    const adminPlatform = adminPlatformStore as unknown as StoreRecord;
    const loads = loadsStore as unknown as StoreRecord;

    return {
      adminPlatform: {
        ...snapshotMaps(adminPlatformStore, domainMaps.adminPlatform),
        billingDocumentSequence: adminPlatform.billingDocumentSequence as number | undefined
      },
      communications: snapshotMaps(communicationsStore, domainMaps.communications),
      documents: snapshotMaps(documentsStore, domainMaps.documents),
      executionControl: {
        ...snapshotMaps(executionControlStore, domainMaps.executionControl),
        insideGeofences: [...((executionControl.insideGeofences as Set<string> | undefined) ?? new Set<string>())]
      },
      fms: snapshotMaps(fmsStore, domainMaps.fms),
      finance: {
        ...snapshotMaps(financeStore, domainMaps.finance),
        invoiceSequence: finance.invoiceSequence as number | undefined,
        actSequence: finance.actSequence as number | undefined
      },
      fuel: snapshotMaps(fuelStore, domainMaps.fuel),
      integrations: snapshotMaps(integrationsStore, domainMaps.integrations),
      loads: {
        ...snapshotMaps(loadsStore, domainMaps.loads),
        orderSequence: loads.orderSequence as number | undefined
      },
      mobileDriver: snapshotMaps(mobileDriverStore, domainMaps.mobileDriver),
      planning: {
        ...snapshotMaps(planningStore, domainMaps.planning),
        revision: planning.revision as number | undefined
      },
      routing: snapshotMaps(routingStore, domainMaps.routing),
      start: {
        ...snapshotMaps(startStore, domainMaps.start),
        orderIdsByOrg: snapshotSetMap(start.orderIdsByOrg as Map<string, Set<string>> | undefined),
        documentIdsByOrg: snapshotSetMap(start.documentIdsByOrg as Map<string, Set<string>> | undefined)
      },
      tracking: {
        ...snapshotMaps(trackingStore, domainMaps.tracking),
        acceptedByDedupeKey: snapshotEntries((trackingStore as unknown as StoreRecord).acceptedByDedupeKey as Map<string, unknown> | undefined)
      }
    };
  }

  private restore(snapshot: RuntimeSnapshot) {
    restoreMaps(adminPlatformStore, domainMaps.adminPlatform, snapshot.adminPlatform);
    restoreMaps(communicationsStore, domainMaps.communications, snapshot.communications);
    restoreMaps(documentsStore, domainMaps.documents, snapshot.documents);
    restoreMaps(executionControlStore, domainMaps.executionControl, snapshot.executionControl);
    restoreMaps(fmsStore, domainMaps.fms, snapshot.fms);
    restoreMaps(financeStore, domainMaps.finance, snapshot.finance);
    restoreMaps(fuelStore, domainMaps.fuel, snapshot.fuel);
    restoreMaps(integrationsStore, domainMaps.integrations, snapshot.integrations);
    restoreMaps(loadsStore, domainMaps.loads, snapshot.loads);
    restoreMaps(mobileDriverStore, domainMaps.mobileDriver, snapshot.mobileDriver);
    restoreMaps(planningStore, domainMaps.planning, snapshot.planning);
    restoreMaps(routingStore, domainMaps.routing, snapshot.routing);
    restoreMaps(startStore, domainMaps.start, snapshot.start);
    restoreMaps(trackingStore, domainMaps.tracking, snapshot.tracking);

    assignIfNumber(adminPlatformStore, "billingDocumentSequence", snapshot.adminPlatform?.billingDocumentSequence);
    assignIfNumber(financeStore, "invoiceSequence", snapshot.finance?.invoiceSequence);
    assignIfNumber(financeStore, "actSequence", snapshot.finance?.actSequence);
    assignIfNumber(loadsStore, "orderSequence", snapshot.loads?.orderSequence);
    assignIfNumber(planningStore, "revision", snapshot.planning?.revision);

    const executionControl = executionControlStore as unknown as StoreRecord;
    executionControl.insideGeofences = new Set(snapshot.executionControl?.insideGeofences ?? []);

    const start = startStore as unknown as StoreRecord;
    start.orderIdsByOrg = restoreSetMap(snapshot.start?.orderIdsByOrg);
    start.documentIdsByOrg = restoreSetMap(snapshot.start?.documentIdsByOrg);

    const tracking = trackingStore as unknown as StoreRecord;
    tracking.acceptedByDedupeKey = restoreEntryMap(snapshot.tracking?.acceptedByDedupeKey);
  }
}

export const localRuntimeStateStore = new LocalRuntimeStateStore();

function snapshotMaps(store: unknown, names: readonly string[]): MapSnapshot {
  const record = store as StoreRecord;
  return Object.fromEntries(names.map((name) => {
    const value = record[name];
    const rows = value instanceof Map ? [...value.values()].map(clone) : [];
    return [name, rows];
  }));
}

function restoreMaps(store: unknown, names: readonly string[], snapshot?: MapSnapshot) {
  if (!snapshot) return;
  const record = store as StoreRecord;
  for (const name of names) {
    const rows = snapshot[name];
    if (!Array.isArray(rows)) continue;
    record[name] = new Map(rows.map((row) => [(row as { id: string }).id, clone(row)]));
  }
}

function snapshotSetMap(value?: Map<string, Set<string>>): SetMapSnapshot {
  if (!value) return {};
  return Object.fromEntries([...value.entries()].map(([key, set]) => [key, [...set]]));
}

function snapshotEntries(value?: Map<string, unknown>): Array<[string, unknown]> {
  if (!value) return [];
  return [...value.entries()].map(([key, entry]) => [key, clone(entry)]);
}

function restoreEntryMap(snapshot?: Array<[string, unknown]>) {
  return new Map((snapshot ?? []).map(([key, value]) => [key, clone(value)]));
}

function restoreSetMap(snapshot?: SetMapSnapshot) {
  return new Map(Object.entries(snapshot ?? {}).map(([key, values]) => [key, new Set(values)]));
}

function assignIfNumber(store: unknown, key: string, value?: number) {
  if (typeof value === "number") (store as StoreRecord)[key] = value;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
