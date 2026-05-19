import { setTimeout as delay } from "node:timers/promises";
import type { WorkerConfig } from "./config.ts";
import { log } from "./logger.ts";
import { WorkerHttpError, pollNextQueuedReportJob, requestReportJobRun } from "./report-jobs.ts";

export async function runWorker(config: WorkerConfig, signal: AbortSignal) {
  let lastErrorKey = "";
  let lastErrorAt = 0;

  log("info", "worker started", {
    env: config.env,
    apiBase: config.apiBase,
    reportsPollPath: config.reportsPollPath,
    reportRunPathTemplate: config.reportRunPathTemplate,
    pollIntervalMs: config.pollIntervalMs,
    requestTimeoutMs: config.requestTimeoutMs,
    internalAuthEnabled: Boolean(config.internalToken)
  });

  if (!config.internalToken) {
    log("warn", "worker started without internal bearer token");
  }

  while (!signal.aborted) {
    try {
      const processed = await runWorkerCycle(config, signal);
      if (signal.aborted) break;
      if (!processed) {
        await wait(config.pollIntervalMs, signal);
      }
      lastErrorKey = "";
      lastErrorAt = 0;
    } catch (error) {
      if (signal.aborted && isAbortError(error)) break;
      const errorKey = errorSignature(error);
      if (errorKey !== lastErrorKey || Date.now() - lastErrorAt >= 60_000) {
        logWorkerError(error);
        lastErrorKey = errorKey;
        lastErrorAt = Date.now();
      }
      await wait(config.pollIntervalMs, signal);
    }
  }
}

export async function runWorkerCycle(config: WorkerConfig, signal: AbortSignal) {
  const job = await pollNextQueuedReportJob(config, signal);
  if (!job) return false;

  log("info", "queued report job received", {
    jobId: job.id
  });

  await requestReportJobRun(config, job.id, signal);

  log("info", "report job execution requested", {
    jobId: job.id
  });

  return true;
}

async function wait(ms: number, signal: AbortSignal) {
  try {
    await delay(ms, undefined, { signal });
  } catch (error) {
    if (!isAbortError(error)) throw error;
  }
}

function logWorkerError(error: unknown) {
  if (error instanceof WorkerHttpError) {
    log("warn", "worker request failed", {
      statusCode: error.statusCode,
      url: error.url,
      responseBody: error.body
    });
    return;
  }

  log("error", "worker cycle failed", {
    error: error instanceof Error ? error.message : String(error)
  });
}

function errorSignature(error: unknown) {
  if (error instanceof WorkerHttpError) {
    return `${error.statusCode}:${error.url}:${error.body ?? ""}`;
  }
  if (error instanceof Error) return `${error.name}:${error.message}`;
  return String(error);
}

function isAbortError(error: unknown) {
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}
