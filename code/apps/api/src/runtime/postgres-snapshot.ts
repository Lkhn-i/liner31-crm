import { spawnSync } from "node:child_process";

export type SnapshotKey =
  | "core"
  | "master-data"
  | "tms"
  | "runtime-state"
  | "report-jobs";

export interface SnapshotPersistence<T> {
  load(): T | null;
  save(snapshot: T): void;
}

export interface SyncSqlRunner {
  run(sql: string): string;
}

export class PsqlCliRunner implements SyncSqlRunner {
  private databaseUrl: string;
  private binary: string;

  constructor(databaseUrl: string, binary = process.env.PSQL_BINARY || "psql") {
    this.databaseUrl = databaseUrl;
    this.binary = binary;
  }

  run(sql: string) {
    const result = spawnSync(this.binary, [
      "--dbname",
      this.databaseUrl,
      "-X",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql
    ], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024
    });

    if (result.error) {
      throw new Error(`PostgreSQL snapshot runner failed to start ${this.binary}: ${result.error.message}`);
    }
    if (result.status !== 0) {
      const stderr = result.stderr.trim();
      throw new Error(`PostgreSQL snapshot query failed: ${stderr || `exit ${result.status}`}`);
    }
    return result.stdout;
  }
}

export class PostgresSnapshotPersistence<T> implements SnapshotPersistence<T> {
  private key: SnapshotKey;
  private runner: SyncSqlRunner;
  private ensured = false;

  constructor(input: {
    key: SnapshotKey;
    databaseUrl?: string;
    runner?: SyncSqlRunner;
  }) {
    this.key = input.key;
    const databaseUrl = input.databaseUrl ?? process.env.DATABASE_URL;
    if (!databaseUrl && !input.runner) {
      throw new Error("DATABASE_URL is required for PostgreSQL snapshot persistence");
    }
    this.runner = input.runner ?? new PsqlCliRunner(databaseUrl as string);
  }

  load() {
    this.ensureTable();
    const raw = this.runner.run(
      `select snapshot::text from cargorun.runtime_snapshots where key = ${sqlString(this.key)};`
    ).trim();
    if (!raw) return null;
    return JSON.parse(raw) as T;
  }

  save(snapshot: T) {
    this.ensureTable();
    const json = JSON.stringify(snapshot);
    this.runner.run(`
      insert into cargorun.runtime_snapshots (key, snapshot, updated_at)
      values (${sqlString(this.key)}, ${jsonbLiteral(json)}, now())
      on conflict (key)
      do update set snapshot = excluded.snapshot, updated_at = now();
    `);
  }

  private ensureTable() {
    if (this.ensured) return;
    this.runner.run(`
      create schema if not exists cargorun;
      create table if not exists cargorun.runtime_snapshots (
        key text primary key,
        snapshot jsonb not null,
        updated_at timestamptz not null default now()
      );
    `);
    this.ensured = true;
  }
}

export function resolveSnapshotMode(value?: string): "memory" | "file" | "postgres" {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "postgres" || normalized === "postgresql" || normalized === "pg") return "postgres";
  if (normalized === "file") return "file";
  return "memory";
}

export function assertPostgresReady(env: NodeJS.ProcessEnv, mode: "memory" | "file" | "postgres", label: string) {
  if (mode === "postgres" && !env.DATABASE_URL) {
    throw new Error(`${label} is configured for PostgreSQL but DATABASE_URL is not set`);
  }
}

export function sqlString(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

export function jsonbLiteral(json: string) {
  const tag = chooseDollarQuoteTag(json);
  return `$${tag}$${json}$${tag}$::jsonb`;
}

function chooseDollarQuoteTag(value: string) {
  let index = 0;
  while (value.includes(`$cr_json_${index}$`)) index += 1;
  return `cr_json_${index}`;
}
