import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { nowIso } from "../core/security.ts";
import {
  PostgresSnapshotPersistence,
  assertPostgresReady,
  resolveSnapshotMode
} from "../runtime/postgres-snapshot.ts";
import type { ReportJob } from "./types.ts";

export type ReportJobExecutionMode = "in_process" | "worker";
export type ReportJobRepositoryMode = "memory" | "file" | "postgres";

export interface ReportJobRepository {
  get(jobId: string): ReportJob | null;
  save(job: ReportJob): ReportJob;
  claim(jobId: string): ReportJob | null;
  claimNextQueued(): ReportJob | null;
}

export class MemoryReportJobRepository implements ReportJobRepository {
  private jobs = new Map<string, ReportJob>();

  get(jobId: string) {
    const job = this.jobs.get(jobId);
    return job ? clone(job) : null;
  }

  save(job: ReportJob) {
    this.jobs.set(job.id, clone(job));
    return clone(job);
  }

  claim(jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "queued") return null;
    job.status = "running";
    job.updatedAt = nowIso();
    this.jobs.set(job.id, job);
    return clone(job);
  }

  claimNextQueued() {
    const job = [...this.jobs.values()]
      .filter((item) => item.status === "queued")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!job) return null;
    return this.claim(job.id);
  }
}

export class FileReportJobRepository implements ReportJobRepository {
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  get(jobId: string) {
    return this.readJobs().find((job) => job.id === jobId) ?? null;
  }

  save(job: ReportJob) {
    const jobs = this.readJobs();
    const index = jobs.findIndex((item) => item.id === job.id);
    if (index >= 0) jobs[index] = clone(job);
    else jobs.push(clone(job));
    this.writeJobs(jobs);
    return clone(job);
  }

  claim(jobId: string) {
    const jobs = this.readJobs();
    const index = jobs.findIndex((item) => item.id === jobId);
    if (index < 0 || jobs[index].status !== "queued") return null;
    jobs[index] = {
      ...jobs[index],
      status: "running",
      updatedAt: nowIso()
    };
    this.writeJobs(jobs);
    return clone(jobs[index]);
  }

  claimNextQueued() {
    const jobs = this.readJobs();
    const next = jobs
      .filter((job) => job.status === "queued")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!next) return null;
    return this.claim(next.id);
  }

  private readJobs() {
    if (!existsSync(this.filePath)) return [] as ReportJob[];
    const raw = readFileSync(this.filePath, "utf8").trim();
    if (!raw) return [] as ReportJob[];
    const parsed = JSON.parse(raw) as { jobs?: ReportJob[] } | ReportJob[];
    if (Array.isArray(parsed)) return parsed.map(clone);
    return (parsed.jobs ?? []).map(clone);
  }

  private writeJobs(jobs: ReportJob[]) {
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const tempFile = `${this.filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify({ jobs }, null, 2)}\n`);
    renameSync(tempFile, this.filePath);
  }
}

export class PostgresReportJobRepository implements ReportJobRepository {
  private persistence: PostgresSnapshotPersistence<{ jobs: ReportJob[] }>;

  constructor(databaseUrl = process.env.DATABASE_URL) {
    this.persistence = new PostgresSnapshotPersistence({ key: "report-jobs", databaseUrl });
  }

  get(jobId: string) {
    return this.readJobs().find((job) => job.id === jobId) ?? null;
  }

  save(job: ReportJob) {
    const jobs = this.readJobs();
    const index = jobs.findIndex((item) => item.id === job.id);
    if (index >= 0) jobs[index] = clone(job);
    else jobs.push(clone(job));
    this.writeJobs(jobs);
    return clone(job);
  }

  claim(jobId: string) {
    const jobs = this.readJobs();
    const index = jobs.findIndex((item) => item.id === jobId);
    if (index < 0 || jobs[index].status !== "queued") return null;
    jobs[index] = {
      ...jobs[index],
      status: "running",
      updatedAt: nowIso()
    };
    this.writeJobs(jobs);
    return clone(jobs[index]);
  }

  claimNextQueued() {
    const next = this.readJobs()
      .filter((job) => job.status === "queued")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!next) return null;
    return this.claim(next.id);
  }

  private readJobs() {
    return this.persistence.load()?.jobs?.map(clone) ?? [];
  }

  private writeJobs(jobs: ReportJob[]) {
    this.persistence.save({ jobs });
  }
}

export function resolveReportJobExecutionMode(env = process.env): ReportJobExecutionMode {
  return env.CARGORUN_REPORT_JOBS_MODE === "worker" ? "worker" : "in_process";
}

export function resolveReportJobRepositoryMode(env = process.env): ReportJobRepositoryMode {
  return resolveSnapshotMode(env.CARGORUN_REPORT_JOBS_STORE);
}

export function createDefaultReportJobRepository(env = process.env): ReportJobRepository {
  const mode = resolveReportJobRepositoryMode(env);
  assertPostgresReady(env, mode, "CARGORUN_REPORT_JOBS_STORE");
  if (mode === "postgres") {
    return new PostgresReportJobRepository(env.DATABASE_URL);
  }
  if (mode === "file") {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    return new FileReportJobRepository(join(dataDir, "report-jobs.json"));
  }
  return new MemoryReportJobRepository();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
