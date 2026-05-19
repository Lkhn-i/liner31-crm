import type { ApiConfig } from "./config.ts";
import { adminPlatformStore } from "./admin-platform/store.ts";
import { communicationsStore } from "./communications/store.ts";
import { coreStore } from "./core/store.ts";
import { documentsStore } from "./documents/store.ts";
import { executionControlStore } from "./execution-control/store.ts";
import { financeStore } from "./finance/store.ts";
import { fmsStore } from "./fms/store.ts";
import { fuelStore } from "./fuel/store.ts";
import { integrationsStore } from "./integrations/store.ts";
import { loadsStore } from "./loads/store.ts";
import { masterDataStore } from "./master-data/store.ts";
import { mobileDriverStore } from "./mobile-driver/store.ts";
import { planningStore } from "./planning/store.ts";
import { supportStore } from "./support/store.ts";
import { buildTelemetryMetricsLines } from "./telemetry.ts";
import { routingStore } from "./routing/store.ts";
import { startStore } from "./start/store.ts";
import { trackingStore } from "./tracking/store.ts";
import { tmsStore } from "./tms/store.ts";
import { resolveFileStorageMode } from "./core/file-storage.ts";

export function buildHealthPayload(config: ApiConfig) {
  return {
    status: "ok",
    service: "liner31-crm-api",
    env: config.env,
    runtimeProfile: config.runtimeProfile ?? "local-dev",
    publicBaseUrl: config.publicBaseUrl,
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  };
}

export function buildReadinessPayload(config: ApiConfig) {
  const backupChecks = supportStore.listBackupChecks();
  return {
    status: "ready",
    service: "liner31-crm-api",
    dependencies: {
      database: config.databaseUrl ? "configured" : "not_configured",
      redis: config.redisUrl ? "configured" : "not_configured",
      objectStorage: process.env.CARGORUN_OBJECT_STORAGE_MODE === "file" || process.env.OBJECT_STORAGE_ENDPOINT ? "configured" : "not_configured",
      documentStorage: resolveFileStorageMode() === "memory" ? "memory" : "configured",
      runtimeSnapshot: ["file", "postgres", "postgresql", "pg"].includes(process.env.CARGORUN_RUNTIME_SNAPSHOT_MODE?.trim().toLowerCase() ?? "")
        ? "configured"
        : "memory"
    },
    backups: backupChecks
  };
}

export function buildMetricsPayload() {
  return [
    "# HELP liner31_crm_api_info Static API service info.",
    "# TYPE liner31_crm_api_info gauge",
    "liner31_crm_api_info{service=\"liner31-crm-api\"} 1",
    "# HELP liner31_crm_api_uptime_seconds Process uptime.",
    "# TYPE liner31_crm_api_uptime_seconds gauge",
    `liner31_crm_api_uptime_seconds ${Math.round(process.uptime())}`,
    "# HELP liner31_crm_domain_entities Current in-memory entity counts by domain and metric.",
    "# TYPE liner31_crm_domain_entities gauge",
    ...domainGauges(),
    buildTelemetryMetricsLines()
  ].join("\n") + "\n";
}

function domainGauges() {
  const gauges: Array<[string, string, number]> = [
    ["core", "organizations", coreStore.organizations.size],
    ["core", "users", coreStore.users.size],
    ["core", "sessions", coreStore.sessions.size],
    ["core", "audit_logs", coreStore.auditLogs.length],
    ["core", "files", coreStore.files.size],
    ["admin_platform", "modules", adminPlatformStore.modules.size],
    ["admin_platform", "service_users", adminPlatformStore.serviceUsers.size],
    ["communications", "threads", communicationsStore.threads.size],
    ["communications", "deliveries", communicationsStore.deliveries.size],
    ["documents", "documents", documentsStore.documents.size],
    ["documents", "certificates", documentsStore.certificates.size],
    ["execution", "incidents", executionControlStore.incidents.size],
    ["finance", "invoices", financeStore.invoices.size],
    ["finance", "payments", financeStore.payments.size],
    ["fms", "maintenance_plans", fmsStore.maintenancePlans.size],
    ["fms", "service_works", fmsStore.serviceWorks.size],
    ["fuel", "plans", fuelStore.plans.size],
    ["fuel", "events", fuelStore.events.size],
    ["integrations", "systems", integrationsStore.systems.size],
    ["integrations", "tasks", integrationsStore.tasks.size],
    ["integrations", "dead_letters", integrationsStore.deadLetters.size],
    ["loads", "orders", loadsStore.orders.size],
    ["loads", "responses", loadsStore.responses.size],
    ["master_data", "vehicles", masterDataStore.vehicles.size],
    ["master_data", "drivers", masterDataStore.drivers.size],
    ["mobile_driver", "status_events", mobileDriverStore.statusEvents.size],
    ["planning", "recommendations", planningStore.recommendations.size],
    ["reports", "jobs", 0],
    ["routing", "route_versions", routingStore.routeVersions.size],
    ["start", "workspaces", startStore.workspaces.size],
    ["tracking", "telemetry_points", trackingStore.telemetryPoints.size],
    ["tms", "orders", tmsStore.orders.size],
    ["tms", "assignments", tmsStore.assignments.size]
  ];

  return gauges.map(([domain, metric, value]) => `liner31_crm_domain_entities{domain="${domain}",metric="${metric}"} ${value}`);
}
