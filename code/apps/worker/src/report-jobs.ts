import type { WorkerConfig } from "./config.ts";
import { resolveReportRunPath } from "./config.ts";

export type ReportJobRef = {
  id: string;
};

export class WorkerHttpError extends Error {
  statusCode: number;
  url: string;
  body?: string;

  constructor(message: string, input: { statusCode: number; url: string; body?: string }) {
    super(message);
    this.statusCode = input.statusCode;
    this.url = input.url;
    this.body = input.body;
  }
}

export async function pollNextQueuedReportJob(config: WorkerConfig, signal?: AbortSignal): Promise<ReportJobRef | null> {
  const url = new URL(config.reportsPollPath, config.apiBase);
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(config),
    signal: requestSignal(config, signal)
  });

  if (response.status === 204) return null;
  if (!response.ok) throw await toWorkerHttpError(response, url);

  const payload = await readResponseBody(response);
  if (!payload) return null;

  const jobId = extractReportJobId(payload);
  if (!jobId) {
    throw new Error("Report poll endpoint returned success without a job id");
  }

  return { id: jobId };
}

export async function requestReportJobRun(config: WorkerConfig, jobId: string, signal?: AbortSignal) {
  const path = resolveReportRunPath(config.reportRunPathTemplate, jobId);
  const url = new URL(path, config.apiBase);
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(config),
    signal: requestSignal(config, signal)
  });

  if (!response.ok) throw await toWorkerHttpError(response, url);
}

export function extractReportJobId(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) return payload.trim();
  if (!isRecord(payload)) return null;

  if (typeof payload.jobId === "string" && payload.jobId.trim()) return payload.jobId.trim();
  if (typeof payload.id === "string" && payload.id.trim()) return payload.id.trim();

  if (isRecord(payload.job)) {
    if (typeof payload.job.id === "string" && payload.job.id.trim()) return payload.job.id.trim();
    if (typeof payload.job.jobId === "string" && payload.job.jobId.trim()) return payload.job.jobId.trim();
  }

  if (isRecord(payload.data)) {
    if (typeof payload.data.id === "string" && payload.data.id.trim()) return payload.data.id.trim();
    if (typeof payload.data.jobId === "string" && payload.data.jobId.trim()) return payload.data.jobId.trim();
    if (isRecord(payload.data.job)) {
      if (typeof payload.data.job.id === "string" && payload.data.job.id.trim()) return payload.data.job.id.trim();
      if (typeof payload.data.job.jobId === "string" && payload.data.job.jobId.trim()) return payload.data.job.jobId.trim();
    }
  }

  return null;
}

function buildHeaders(config: WorkerConfig) {
  return {
    accept: "application/json",
    ...(config.internalToken ? { "x-liner31-internal-token": config.internalToken } : {})
  };
}

function requestSignal(config: WorkerConfig, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(config.requestTimeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function toWorkerHttpError(response: Response, url: URL) {
  const body = await safeReadText(response);
  return new WorkerHttpError(`Worker request failed with ${response.status} ${response.statusText}`, {
    statusCode: response.status,
    url: url.toString(),
    body: body || undefined
  });
}

async function readResponseBody(response: Response): Promise<unknown | null> {
  const text = await safeReadText(response);
  if (!text) return null;

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return text;

  return JSON.parse(text) as unknown;
}

async function safeReadText(response: Response) {
  try {
    return (await response.text()).trim();
  } catch {
    return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
