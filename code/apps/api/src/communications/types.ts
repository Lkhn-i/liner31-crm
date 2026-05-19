import type { RoleCode } from "../../../../packages/shared/src/contracts.ts";

export const communicationChannels = ["browser", "mobile", "email", "push"] as const;
export type CommunicationChannel = typeof communicationChannels[number];

export const communicationTopics = [
  "operations_incident",
  "driver_chat",
  "order_chat",
  "vehicle_chat",
  "assistant_digest"
] as const;
export type CommunicationTopic = typeof communicationTopics[number];

export const communicationScopeTypes = ["order", "driver", "vehicle"] as const;
export type CommunicationScopeType = typeof communicationScopeTypes[number];

export const communicationRuleCodes = [
  "route_deviation",
  "missing_coordinates",
  "long_stop",
  "forecast_delay",
  "overdue_point"
] as const;
export type CommunicationRuleCode = typeof communicationRuleCodes[number];

export const assistantDigestTypes = ["weekly_summary", "kpi_digest"] as const;
export type AssistantDigestType = typeof assistantDigestTypes[number];

export type CommunicationSettingsRecord = {
  id: string;
  organizationId: string;
  userId: string;
  topic: CommunicationTopic;
  browserEnabled: boolean;
  mobileEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursFrom?: string;
  quietHoursTo?: string;
  updatedAt: string;
};

export type CommunicationThread = {
  id: string;
  organizationId: string;
  topic: Extract<CommunicationTopic, "driver_chat" | "order_chat" | "vehicle_chat">;
  scopeType: CommunicationScopeType;
  scopeId: string;
  title: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type CommunicationMessageAttachment = {
  id: string;
  fileId: string;
  filename: string;
  contentType: string;
  byteSize: number;
  createdAt: string;
};

export type CommunicationMessage = {
  id: string;
  organizationId: string;
  threadId: string;
  topic: CommunicationThread["topic"];
  scopeType: CommunicationScopeType;
  scopeId: string;
  authorUserId?: string;
  authorRole: "driver" | "logistician" | "manager" | "support" | "system";
  body: string;
  attachments: CommunicationMessageAttachment[];
  readByUserIds: string[];
  createdAt: string;
};

export type CommunicationDeliveryStatus = "delivered" | "sent_stub" | "failed" | "suppressed_quiet_hours" | "read";

export type CommunicationDelivery = {
  id: string;
  organizationId: string;
  userId: string;
  topic: CommunicationTopic;
  channel: CommunicationChannel;
  title: string;
  body: string;
  status: CommunicationDeliveryStatus;
  createdAt: string;
  readAt?: string;
  sourceType?: string;
  sourceId?: string;
  taskId?: string;
  metadata: Record<string, unknown>;
};

export type CommunicationRuleConfig = {
  id: string;
  organizationId: string;
  code: CommunicationRuleCode;
  enabled: boolean;
  channels: CommunicationChannel[];
  assignRoleCodes: RoleCode[];
  assignUserIds: string[];
  delayThresholdMin?: number;
  overdueGraceMin?: number;
  updatedAt: string;
};

export type CommunicationTask = {
  id: string;
  organizationId: string;
  code: CommunicationRuleCode;
  status: "open" | "closed";
  orderId?: string;
  vehicleId?: string;
  sourceType: string;
  sourceId: string;
  title: string;
  body: string;
  priority: "medium" | "high";
  assignedUserId?: string;
  assignedRoleCode?: RoleCode;
  createdAt: string;
  closedAt?: string;
  closedByUserId?: string;
  closeReason?: string;
};

export type AssistantDigestSchedule = {
  id: string;
  organizationId: string;
  type: AssistantDigestType;
  title: string;
  enabled: boolean;
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  hour: number;
  minute: number;
  timezone: string;
  recipientUserIds: string[];
  channels: CommunicationChannel[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
  nextRunAt?: string;
};

export type AssistantDigestRun = {
  id: string;
  organizationId: string;
  scheduleId: string;
  type: AssistantDigestType;
  title: string;
  summary: string;
  periodFrom: string;
  periodTo: string;
  createdAt: string;
};

export type EnsureCommunicationThreadInput = {
  topic?: CommunicationThread["topic"];
  scopeType?: CommunicationScopeType;
  scopeId?: string;
  title?: string;
};

export type CommunicationMessageAttachmentInput = {
  filename?: string;
  contentType?: string;
  byteSize?: number;
};

export type CommunicationMessageInput = {
  body?: string;
  attachments?: CommunicationMessageAttachmentInput[];
};

export type CommunicationSettingsInput = {
  browserEnabled?: boolean;
  mobileEnabled?: boolean;
  emailEnabled?: boolean;
  pushEnabled?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursFrom?: string;
  quietHoursTo?: string;
};

export type CommunicationRuleConfigInput = {
  enabled?: boolean;
  channels?: CommunicationChannel[];
  assignRoleCodes?: RoleCode[];
  assignUserIds?: string[];
  delayThresholdMin?: number;
  overdueGraceMin?: number;
};

export type AssistantScheduleInput = {
  type?: AssistantDigestType;
  title?: string;
  enabled?: boolean;
  weekday?: number;
  hour?: number;
  minute?: number;
  timezone?: string;
  recipientUserIds?: string[];
  channels?: CommunicationChannel[];
};
