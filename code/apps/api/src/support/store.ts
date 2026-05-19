import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Actor } from "../core/types.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { nowIso } from "../core/security.ts";
import { integrationsStore, type IntegrationsStore } from "../integrations/store.ts";
import { getSecurityCounters, listRecentRequestLogs, listRecentSecurityEvents } from "../telemetry.ts";
import type {
  SupportAlert,
  SupportAuditExplorer,
  SupportAuditQuery,
  SupportBackupCheck,
  SupportIntegrationDiagnostics,
  SupportSecuritySummary,
  SupportWorkspace
} from "./types.ts";

export class SupportStore {
  private core: CoreStore;
  private integrations: IntegrationsStore;

  constructor(core: CoreStore = coreStore, integrations: IntegrationsStore = integrationsStore) {
    this.core = core;
    this.integrations = integrations;
  }

  getWorkspace(actor: Actor, query: SupportAuditQuery = {}): SupportWorkspace {
    const audit = this.searchAuditLogs(actor, query);
    const backups = this.listBackupChecks();
    const security = this.getSecuritySummary(actor);
    const integrations = this.getIntegrationDiagnostics(actor, query.limit ?? 12);
    const requestLogs = listRecentRequestLogs(query.limit ?? 20, actor.organization.id);
    const alerts = this.listAlerts(backups, security, integrations, query.limit ?? 12);

    return {
      summary: {
        openAlerts: alerts.length,
        recentAuditEntries: audit.total,
        recentRequestLogs: requestLogs.length,
        activeSessions: security.sessions.active,
        pendingPasswordResets: security.passwordResets.pending,
        failedIntegrations: integrations.monitoring.totals.failedTasks + integrations.monitoring.totals.openDeadLetters
      },
      audit,
      backups,
      security,
      integrations,
      requestLogs,
      alerts
    };
  }

  searchAuditLogs(actor: Actor, query: SupportAuditQuery = {}): SupportAuditExplorer {
    const normalizedQuery = {
      action: query.action?.trim() ?? "",
      entityType: query.entityType?.trim() ?? "",
      entityId: query.entityId?.trim() ?? "",
      actorUserId: query.actorUserId?.trim() ?? "",
      limit: clampLimit(query.limit)
    };
    const auditLogs = this.core.listAuditLogs(actor);
    const filtered = auditLogs
      .filter((entry) => !normalizedQuery.action || entry.action === normalizedQuery.action)
      .filter((entry) => !normalizedQuery.entityType || entry.entityType === normalizedQuery.entityType)
      .filter((entry) => !normalizedQuery.entityId || entry.entityId === normalizedQuery.entityId)
      .filter((entry) => !normalizedQuery.actorUserId || entry.actorUserId === normalizedQuery.actorUserId);

    return {
      query: normalizedQuery,
      total: filtered.length,
      availableActions: uniqueValues(auditLogs.map((entry) => entry.action)),
      availableEntityTypes: uniqueValues(auditLogs.map((entry) => entry.entityType)),
      availableActors: uniqueValues(auditLogs.map((entry) => entry.actorUserId).filter(Boolean) as string[]),
      data: structuredClone(filtered.slice(0, normalizedQuery.limit))
    };
  }

  getSecuritySummary(actor: Actor): SupportSecuritySummary {
    const sessions = [...this.core.sessions.values()].filter((session) => session.organizationId === actor.organization.id);
    const passwordResets = this.core.listPasswordResetRequests(actor);
    const rateLimitCounters = getSecurityCounters().filter((entry) => entry.category === "rate_limit");
    const rateLimitByScope = Object.fromEntries(rateLimitCounters.map((entry) => [entry.label, entry.value]));

    return {
      sessions: {
        total: sessions.length,
        active: sessions.filter((session) => !session.revokedAt && Date.parse(session.expiresAt) > Date.now()).length,
        revoked: sessions.filter((session) => Boolean(session.revokedAt)).length,
        expired: sessions.filter((session) => !session.revokedAt && Date.parse(session.expiresAt) <= Date.now()).length,
        byClientType: countBy(sessions.map((session) => session.clientType ?? "unknown"))
      },
      passwordResets: {
        pending: passwordResets.filter((entry) => entry.status === "pending").length,
        consumed: passwordResets.filter((entry) => entry.status === "consumed").length,
        expired: passwordResets.filter((entry) => entry.status === "expired").length,
        cancelled: passwordResets.filter((entry) => entry.status === "cancelled").length
      },
      rateLimits: {
        hits: rateLimitCounters.reduce((sum, entry) => sum + entry.value, 0),
        byScope: rateLimitByScope
      },
      recentEvents: listRecentSecurityEvents(20, actor.organization.id),
      impersonationPolicy: {
        mode: "disabled",
        requiresReason: true,
        note: "Support impersonation is disabled by default in the school runtime. Diagnostics stay read-only."
      }
    };
  }

  getIntegrationDiagnostics(actor: Actor, limit = 12): SupportIntegrationDiagnostics {
    return {
      monitoring: this.integrations.getMonitoringOverview(actor, limit),
      failedTasks: this.integrations.listTasks(actor, { status: "failed" }).slice(0, limit),
      failedLogs: this.integrations.listLogs(actor, { status: "failed" }).slice(0, limit),
      openDeadLetters: this.integrations.listDeadLetters(actor, { status: "open" }).slice(0, limit),
      failingProviders: this.integrations.listDeliveryProviders(actor)
        .filter((provider) => provider.status === "error")
        .slice(0, limit)
    };
  }

  listBackupChecks(env = process.env): SupportBackupCheck[] {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    const documentMode = env.CARGORUN_DOCUMENT_STORAGE_MODE?.trim().toLowerCase() ?? "";
    const documentStorageEnabled = ["local", "local-storage", "file"].includes(documentMode) || env.CARGORUN_OBJECT_STORAGE_MODE === "file";
    const documentStorageDir = env.CARGORUN_DOCUMENT_STORAGE_DIR || join(dataDir, "documents");
    return [
      snapshotCheck("core-store", "Core store snapshot", env.CARGORUN_CORE_STORE_MODE, join(dataDir, "core-store.json")),
      snapshotCheck("master-data-store", "Master data snapshot", env.CARGORUN_MASTER_DATA_STORE_MODE, join(dataDir, "master-data-store.json")),
      snapshotCheck("tms-store", "TMS snapshot", env.CARGORUN_TMS_STORE_MODE, join(dataDir, "tms-store.json")),
      snapshotCheck("runtime-state", "Runtime state snapshot", env.CARGORUN_RUNTIME_SNAPSHOT_MODE, join(dataDir, "runtime-state.json")),
      snapshotCheck("report-jobs", "Report jobs snapshot", env.CARGORUN_REPORT_JOBS_STORE, join(dataDir, "report-jobs.json")),
      fileCheck("object-storage", "Object storage root", env.CARGORUN_OBJECT_STORAGE_MODE === "file", join(dataDir, "objects")),
      fileCheck("document-storage", "Document storage root", documentStorageEnabled, documentStorageDir)
    ];
  }

  private listAlerts(
    backups: SupportBackupCheck[],
    security: SupportSecuritySummary,
    integrations: SupportIntegrationDiagnostics,
    limit: number
  ): SupportAlert[] {
    const alerts: SupportAlert[] = [
      ...integrations.monitoring.alerts.map((entry) => ({
        id: entry.id,
        source: "integrations" as const,
        severity: entry.severity === "success" ? "info" : entry.severity,
        message: entry.message,
        createdAt: entry.createdAt,
        details: entry.details
      })),
      ...backups
        .filter((entry) => entry.mode === "file" && entry.status !== "ready")
        .map((entry) => ({
          id: `backup:${entry.key}`,
          source: "backup" as const,
          severity: "error" as const,
          message: `${entry.label} is not available`,
          createdAt: nowIso(),
          details: {
            path: entry.path
          }
        })),
      ...security.recentEvents.map((entry) => ({
        id: entry.id,
        source: "security" as const,
        severity: entry.severity,
        message: entry.message,
        createdAt: entry.createdAt,
        details: entry.details
      }))
    ];

    return alerts
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, clampLimit(limit));
  }
}

export const supportStore = new SupportStore();

function snapshotCheck(key: string, label: string, modeValue: string | undefined, path: string): SupportBackupCheck {
  const normalized = modeValue?.trim().toLowerCase();
  if (normalized === "postgres" || normalized === "postgresql" || normalized === "pg") {
    return {
      key,
      label,
      mode: "postgres",
      exists: true,
      status: "postgres"
    };
  }
  return fileCheck(key, label, normalized === "file", path);
}

function fileCheck(key: string, label: string, enabled: boolean, path: string): SupportBackupCheck {
  if (!enabled) {
    return {
      key,
      label,
      mode: "memory",
      path,
      exists: false,
      status: "memory"
    };
  }

  if (!existsSync(path)) {
    return {
      key,
      label,
      mode: "file",
      path,
      exists: false,
      status: "missing"
    };
  }

  const stats = statSync(path);
  return {
    key,
    label,
    mode: "file",
    path,
    exists: true,
    status: "ready",
    byteSize: stats.size,
    updatedAt: stats.mtime.toISOString()
  };
}

function clampLimit(value?: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 20;
  return Math.max(1, Math.min(100, Math.round(value)));
}

function uniqueValues(values: string[]) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function countBy(values: string[]) {
  return values.reduce<Record<string, number>>((result, value) => {
    result[value] = (result[value] ?? 0) + 1;
    return result;
  }, {});
}
