import { spawn } from "node:child_process";

const services = [
  ["api", "apps/api/src/index.ts"],
  ["worker", "apps/worker/src/index.ts"],
  ["web", "apps/web/server.ts"],
  ["mobile", "apps/mobile/server.ts"]
] as const;

const children = services.map(([name, entry]) => {
  const sharedInternalToken = process.env.CARGORUN_INTERNAL_API_TOKEN ?? "local-internal-token";
  const sharedDataDir = process.env.CARGORUN_DATA_DIR ?? ".liner31-crm-data";
  const child = spawn(process.execPath, [entry], {
    stdio: "inherit",
    env: {
      ...process.env,
      CARGORUN_SERVICE_NAME: name,
      CARGORUN_INTERNAL_API_TOKEN: sharedInternalToken,
      ...(name === "api"
        ? {
            CARGORUN_CORE_STORE_MODE: process.env.CARGORUN_CORE_STORE_MODE ?? "file",
            CARGORUN_MASTER_DATA_STORE_MODE: process.env.CARGORUN_MASTER_DATA_STORE_MODE ?? "file",
            CARGORUN_TMS_STORE_MODE: process.env.CARGORUN_TMS_STORE_MODE ?? "file",
            CARGORUN_RUNTIME_SNAPSHOT_MODE: process.env.CARGORUN_RUNTIME_SNAPSHOT_MODE ?? "file",
            CARGORUN_OBJECT_STORAGE_MODE: process.env.CARGORUN_OBJECT_STORAGE_MODE ?? "file",
            CARGORUN_REPORT_JOBS_MODE: process.env.CARGORUN_REPORT_JOBS_MODE ?? "worker",
            CARGORUN_REPORT_JOBS_STORE: process.env.CARGORUN_REPORT_JOBS_STORE ?? "file",
            CARGORUN_DATA_DIR: sharedDataDir
          }
        : {}),
      ...(name === "worker"
        ? {
            CARGORUN_API_BASE: process.env.CARGORUN_API_BASE ?? "http://localhost:4100"
          }
        : {})
    }
  });

  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`[dev] ${name} exited with code ${code}`);
      shutdown();
    }
  });

  return child;
});

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
