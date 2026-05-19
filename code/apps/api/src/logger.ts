import { sanitizeSensitivePayload } from "./core/security.ts";

type LogLevel = "debug" | "info" | "warn" | "error";

export function log(level: LogLevel, message: string, meta: Record<string, unknown> = {}) {
  const entry = {
    level,
    message,
    service: "liner31-crm-api",
    at: new Date().toISOString(),
    ...sanitizeSensitivePayload(meta)
  };
  console.log(JSON.stringify(entry));
}
