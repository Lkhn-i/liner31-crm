import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  PostgresSnapshotPersistence,
  assertPostgresReady,
  resolveSnapshotMode
} from "../runtime/postgres-snapshot.ts";
import type {
  Address,
  Counterparty,
  CounterpartyChangeEvent,
  CounterpartyPoint,
  Coupling,
  Driver,
  Geofence,
  ImportJob,
  Trailer,
  TransportColumn,
  Vehicle,
  VehicleGroup
} from "./types.ts";

export type MasterDataStoreMode = "memory" | "file" | "postgres";

export type MasterDataStoreSnapshot = {
  vehicles: Vehicle[];
  trailers: Trailer[];
  drivers: Driver[];
  vehicleGroups: VehicleGroup[];
  transportColumns: TransportColumn[];
  couplings: Coupling[];
  counterparties: Counterparty[];
  counterpartyChangeEvents: CounterpartyChangeEvent[];
  addresses: Address[];
  counterpartyPoints: CounterpartyPoint[];
  geofences: Geofence[];
  importJobs: ImportJob[];
};

export interface MasterDataStorePersistence {
  load(): MasterDataStoreSnapshot | null;
  save(snapshot: MasterDataStoreSnapshot): void;
}

export class MemoryMasterDataStorePersistence implements MasterDataStorePersistence {
  private snapshot: MasterDataStoreSnapshot | null = null;

  load() {
    return this.snapshot ? clone(this.snapshot) : null;
  }

  save(snapshot: MasterDataStoreSnapshot) {
    this.snapshot = clone(snapshot);
  }
}

export class FileMasterDataStorePersistence implements MasterDataStorePersistence {
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  load() {
    if (!existsSync(this.filePath)) return null;
    const raw = readFileSync(this.filePath, "utf8").trim();
    if (!raw) return null;
    return clone(JSON.parse(raw) as MasterDataStoreSnapshot);
  }

  save(snapshot: MasterDataStoreSnapshot) {
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const tempFile = `${this.filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(snapshot, null, 2)}\n`);
    renameSync(tempFile, this.filePath);
  }
}

export class PostgresMasterDataStorePersistence extends PostgresSnapshotPersistence<MasterDataStoreSnapshot> implements MasterDataStorePersistence {
  constructor(databaseUrl = process.env.DATABASE_URL) {
    super({ key: "master-data", databaseUrl });
  }
}

export function resolveMasterDataStoreMode(env = process.env): MasterDataStoreMode {
  return resolveSnapshotMode(env.CARGORUN_MASTER_DATA_STORE_MODE);
}

export function createDefaultMasterDataStorePersistence(env = process.env): MasterDataStorePersistence {
  const mode = resolveMasterDataStoreMode(env);
  assertPostgresReady(env, mode, "CARGORUN_MASTER_DATA_STORE_MODE");
  if (mode === "postgres") {
    return new PostgresMasterDataStorePersistence(env.DATABASE_URL);
  }
  if (mode === "file") {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    return new FileMasterDataStorePersistence(join(dataDir, "master-data-store.json"));
  }
  return new MemoryMasterDataStorePersistence();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
