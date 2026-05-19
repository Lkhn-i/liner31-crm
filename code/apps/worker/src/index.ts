import { loadConfig } from "./config.ts";
import { log } from "./logger.ts";
import { runWorker } from "./worker.ts";

const config = loadConfig();
const shutdown = new AbortController();

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

try {
  await runWorker(config, shutdown.signal);
  log("info", "worker stopped");
} catch (error) {
  log("error", "worker stopped with error", {
    error: error instanceof Error ? error.message : String(error)
  });
  process.exitCode = 1;
}

function stop(reason: string) {
  if (shutdown.signal.aborted) return;
  log("info", "worker stopping", { reason });
  shutdown.abort();
}
