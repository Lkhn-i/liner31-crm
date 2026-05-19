export type WorkerConfig = {
  env: string;
  serviceName: string;
  apiBase: string;
  internalToken?: string;
  reportsPollPath: string;
  reportRunPathTemplate: string;
  pollIntervalMs: number;
  requestTimeoutMs: number;
};

export function loadConfig(env = process.env): WorkerConfig {
  return {
    env: env.CARGORUN_ENV ?? "local",
    serviceName: env.CARGORUN_SERVICE_NAME ?? "worker",
    apiBase: normalizeBaseUrl(env.CARGORUN_API_BASE ?? "http://localhost:4100"),
    internalToken: optional(env.CARGORUN_INTERNAL_API_TOKEN ?? env.CARGORUN_WORKER_INTERNAL_TOKEN),
    reportsPollPath: normalizePath(env.CARGORUN_WORKER_REPORTS_POLL_PATH ?? "/internal/report-jobs/claim"),
    reportRunPathTemplate: normalizeRunTemplate(env.CARGORUN_WORKER_REPORTS_RUN_PATH_TEMPLATE ?? "/internal/report-jobs/{jobId}/execute"),
    pollIntervalMs: numberFromEnv(env.CARGORUN_WORKER_POLL_INTERVAL_MS, 3000, "CARGORUN_WORKER_POLL_INTERVAL_MS"),
    requestTimeoutMs: numberFromEnv(env.CARGORUN_WORKER_REQUEST_TIMEOUT_MS, 10000, "CARGORUN_WORKER_REQUEST_TIMEOUT_MS")
  };
}

export function resolveReportRunPath(template: string, jobId: string) {
  return template.replace("{jobId}", encodeURIComponent(jobId));
}

function numberFromEnv(value: string | undefined, fallback: number, name: string) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return parsed;
}

function normalizeBaseUrl(value: string) {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function normalizePath(value: string) {
  return value.startsWith("/") ? value : `/${value}`;
}

function normalizeRunTemplate(value: string) {
  const normalized = normalizePath(value);
  if (!normalized.includes("{jobId}")) {
    throw new Error("CARGORUN_WORKER_REPORTS_RUN_PATH_TEMPLATE must include {jobId}");
  }
  return normalized;
}

function optional(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
