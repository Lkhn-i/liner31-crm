import type { AuditLog } from "../core/types.ts";
import type { DeliveryProvider, IntegrationDeadLetter, IntegrationMonitoringOverview, SyncLogEntry, SyncTask } from "../integrations/types.ts";
import type { RequestLogEntry, SecurityEvent } from "../telemetry.ts";

export type SupportAlert = {
  id: string;
  source: "integrations" | "security" | "backup";
  severity: "info" | "warning" | "error";
  message: string;
  createdAt: string;
  details: Record<string, unknown>;
};

export type SupportBackupCheck = {
  key: string;
  label: string;
  mode: "memory" | "file" | "postgres";
  path?: string;
  exists: boolean;
  status: "memory" | "ready" | "missing" | "postgres";
  byteSize?: number;
  updatedAt?: string;
};

export type SupportAuditQuery = {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  limit?: number;
};

export type SupportAuditExplorer = {
  query: Required<SupportAuditQuery>;
  total: number;
  availableActions: string[];
  availableEntityTypes: string[];
  availableActors: string[];
  data: AuditLog[];
};

export type SupportSecuritySummary = {
  sessions: {
    total: number;
    active: number;
    revoked: number;
    expired: number;
    byClientType: Record<string, number>;
  };
  passwordResets: {
    pending: number;
    consumed: number;
    expired: number;
    cancelled: number;
  };
  rateLimits: {
    hits: number;
    byScope: Record<string, number>;
  };
  recentEvents: SecurityEvent[];
  impersonationPolicy: {
    mode: "disabled";
    requiresReason: true;
    note: string;
  };
};

export type SupportIntegrationDiagnostics = {
  monitoring: IntegrationMonitoringOverview;
  failedTasks: SyncTask[];
  failedLogs: SyncLogEntry[];
  openDeadLetters: IntegrationDeadLetter[];
  failingProviders: DeliveryProvider[];
};

export type SupportWorkspace = {
  summary: {
    openAlerts: number;
    recentAuditEntries: number;
    recentRequestLogs: number;
    activeSessions: number;
    pendingPasswordResets: number;
    failedIntegrations: number;
  };
  audit: SupportAuditExplorer;
  backups: SupportBackupCheck[];
  security: SupportSecuritySummary;
  integrations: SupportIntegrationDiagnostics;
  requestLogs: RequestLogEntry[];
  alerts: SupportAlert[];
};
