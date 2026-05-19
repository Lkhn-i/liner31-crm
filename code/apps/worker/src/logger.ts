type LogLevel = "debug" | "info" | "warn" | "error";

export function log(level: LogLevel, message: string, meta: Record<string, unknown> = {}) {
  console.log(JSON.stringify({
    level,
    message,
    service: process.env.CARGORUN_SERVICE_NAME ?? "worker",
    at: new Date().toISOString(),
    ...meta
  }));
}
