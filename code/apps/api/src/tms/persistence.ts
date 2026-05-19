import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  PostgresSnapshotPersistence,
  assertPostgresReady,
  resolveSnapshotMode
} from "../runtime/postgres-snapshot.ts";
import type { Order, OrderAssignment, OrderComment, OrderHistoryEvent, OrderPoint } from "./types.ts";

export type TmsStoreMode = "memory" | "file" | "postgres";

export type TmsStoreSnapshot = {
  orders: Order[];
  points: OrderPoint[];
  assignments: OrderAssignment[];
  comments: OrderComment[];
  history: OrderHistoryEvent[];
  orderSequence: number;
};

export interface TmsStorePersistence {
  load(): TmsStoreSnapshot | null;
  save(snapshot: TmsStoreSnapshot): void;
}

export class MemoryTmsStorePersistence implements TmsStorePersistence {
  private snapshot: TmsStoreSnapshot | null = null;

  load() {
    return this.snapshot ? clone(this.snapshot) : null;
  }

  save(snapshot: TmsStoreSnapshot) {
    this.snapshot = clone(snapshot);
  }
}

export class FileTmsStorePersistence implements TmsStorePersistence {
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  load() {
    if (!existsSync(this.filePath)) return null;
    const raw = readFileSync(this.filePath, "utf8").trim();
    if (!raw) return null;
    return clone(JSON.parse(raw) as TmsStoreSnapshot);
  }

  save(snapshot: TmsStoreSnapshot) {
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const tempFile = `${this.filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(snapshot, null, 2)}\n`);
    renameSync(tempFile, this.filePath);
  }
}

export class PostgresTmsStorePersistence extends PostgresSnapshotPersistence<TmsStoreSnapshot> implements TmsStorePersistence {
  constructor(databaseUrl = process.env.DATABASE_URL) {
    super({ key: "tms", databaseUrl });
  }
}

export function resolveTmsStoreMode(env = process.env): TmsStoreMode {
  return resolveSnapshotMode(env.CARGORUN_TMS_STORE_MODE);
}

export function createDefaultTmsStorePersistence(env = process.env): TmsStorePersistence {
  const mode = resolveTmsStoreMode(env);
  assertPostgresReady(env, mode, "CARGORUN_TMS_STORE_MODE");
  if (mode === "postgres") {
    return new PostgresTmsStorePersistence(env.DATABASE_URL);
  }
  if (mode === "file") {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    return new FileTmsStorePersistence(join(dataDir, "tms-store.json"));
  }
  return new MemoryTmsStorePersistence();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
