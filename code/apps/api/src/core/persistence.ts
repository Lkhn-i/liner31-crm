import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  PostgresSnapshotPersistence,
  assertPostgresReady,
  resolveSnapshotMode
} from "../runtime/postgres-snapshot.ts";
import type {
  AuditLog,
  FeatureFlag,
  FileRecord,
  InvitationRecord,
  NotificationRecord,
  Organization,
  PasswordResetRequestRecord,
  Role,
  SessionRecord,
  User
} from "./types.ts";

export type CoreStoreMode = "memory" | "file" | "postgres";

export type CoreStoreSnapshot = {
  organizations: Organization[];
  users: User[];
  roles: Role[];
  sessions: SessionRecord[];
  auditLogs: AuditLog[];
  invitations: InvitationRecord[];
  files: FileRecord[];
  notifications: NotificationRecord[];
  featureFlags: FeatureFlag[];
  passwordResetRequests: PasswordResetRequestRecord[];
};

export interface CoreStorePersistence {
  load(): CoreStoreSnapshot | null;
  save(snapshot: CoreStoreSnapshot): void;
}

export class MemoryCoreStorePersistence implements CoreStorePersistence {
  private snapshot: CoreStoreSnapshot | null = null;

  load() {
    return this.snapshot ? clone(this.snapshot) : null;
  }

  save(snapshot: CoreStoreSnapshot) {
    this.snapshot = clone(snapshot);
  }
}

export class FileCoreStorePersistence implements CoreStorePersistence {
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  load() {
    if (!existsSync(this.filePath)) return null;
    const raw = readFileSync(this.filePath, "utf8").trim();
    if (!raw) return null;
    return clone(JSON.parse(raw) as CoreStoreSnapshot);
  }

  save(snapshot: CoreStoreSnapshot) {
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const tempFile = `${this.filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(snapshot, null, 2)}\n`);
    renameSync(tempFile, this.filePath);
  }
}

export class PostgresCoreStorePersistence extends PostgresSnapshotPersistence<CoreStoreSnapshot> implements CoreStorePersistence {
  constructor(databaseUrl = process.env.DATABASE_URL) {
    super({ key: "core", databaseUrl });
  }
}

export function resolveCoreStoreMode(env = process.env): CoreStoreMode {
  return resolveSnapshotMode(env.CARGORUN_CORE_STORE_MODE);
}

export function createDefaultCoreStorePersistence(env = process.env): CoreStorePersistence {
  const mode = resolveCoreStoreMode(env);
  assertPostgresReady(env, mode, "CARGORUN_CORE_STORE_MODE");
  if (mode === "postgres") {
    return new PostgresCoreStorePersistence(env.DATABASE_URL);
  }
  if (mode === "file") {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    return new FileCoreStorePersistence(join(dataDir, "core-store.json"));
  }
  return new MemoryCoreStorePersistence();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
