import type { RoleCode } from "../../../../packages/shared/src/contracts.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { createId, nowIso } from "../core/security.ts";
import type { Actor, PublicUser } from "../core/types.ts";
import {
  executionControlStore,
  type ExecutionAutomationSink,
  type ExecutionControlStore
} from "../execution-control/store.ts";
import type { ExecutionIncident, EtaSnapshot } from "../execution-control/types.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import { reportsStore, type ReportsStore } from "../reports/store.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { OrderDetails } from "../tms/types.ts";
import { integrationsStore } from "../integrations/store.ts";
import type {
  AssistantDigestRun,
  AssistantDigestSchedule,
  AssistantDigestType,
  AssistantScheduleInput,
  CommunicationChannel,
  CommunicationDelivery,
  CommunicationMessage,
  CommunicationMessageAttachment,
  CommunicationMessageInput,
  CommunicationRuleCode,
  CommunicationRuleConfig,
  CommunicationRuleConfigInput,
  CommunicationScopeType,
  CommunicationSettingsInput,
  CommunicationSettingsRecord,
  CommunicationTask,
  CommunicationThread,
  EnsureCommunicationThreadInput
} from "./types.ts";

const chatTopicByScope: Record<CommunicationScopeType, CommunicationThread["topic"]> = {
  order: "order_chat",
  driver: "driver_chat",
  vehicle: "vehicle_chat"
};

const defaultRuleRoleCodes: RoleCode[] = ["organization_admin", "logistician", "senior_logistician"];

type DeliveryOptions = {
  channels?: CommunicationChannel[];
  sourceType?: string;
  sourceId?: string;
  taskId?: string;
  metadata?: Record<string, unknown>;
  title: string;
  body: string;
};

type RuleTaskDraft = {
  code: CommunicationRuleCode;
  orderId?: string;
  vehicleId?: string;
  sourceType: string;
  sourceId: string;
  title: string;
  body: string;
  priority: CommunicationTask["priority"];
};

export class CommunicationsError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class CommunicationsStore implements ExecutionAutomationSink {
  settings = new Map<string, CommunicationSettingsRecord>();
  threads = new Map<string, CommunicationThread>();
  messages = new Map<string, CommunicationMessage>();
  deliveries = new Map<string, CommunicationDelivery>();
  ruleConfigs = new Map<string, CommunicationRuleConfig>();
  ruleTasks = new Map<string, CommunicationTask>();
  schedules = new Map<string, AssistantDigestSchedule>();
  digestRuns = new Map<string, AssistantDigestRun>();
  private core: CoreStore;
  private tms: TmsStore;
  private masterData: MasterDataStore;
  private reports: ReportsStore;

  constructor(
    core: CoreStore = coreStore,
    tms: TmsStore = tmsStore,
    masterData: MasterDataStore = masterDataStore,
    reports: ReportsStore = reportsStore,
    execution: ExecutionControlStore = executionControlStore
  ) {
    this.core = core;
    this.tms = tms;
    this.masterData = masterData;
    this.reports = reports;
    execution.bindAutomationSink(this);
  }

  listInbox(actor: Actor) {
    return [...this.deliveries.values()]
      .filter((delivery) => delivery.organizationId === actor.organization.id && delivery.userId === actor.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  markDeliveryRead(actor: Actor, deliveryId: string) {
    const delivery = this.deliveries.get(deliveryId);
    if (!delivery || delivery.organizationId !== actor.organization.id || delivery.userId !== actor.user.id) {
      throw new CommunicationsError("COMMUNICATION_DELIVERY_NOT_FOUND", "Delivery not found", 404);
    }
    delivery.readAt = nowIso();
    delivery.status = "read";
    return clone(delivery);
  }

  listSettings(actor: Actor) {
    return communicationTopics.map((topic) => clone(this.ensureSettings(actor.organization.id, actor.user.id, topic)));
  }

  updateSettings(actor: Actor, topic: CommunicationSettingsRecord["topic"], input: CommunicationSettingsInput) {
    const settings = this.ensureSettings(actor.organization.id, actor.user.id, topic);
    if (input.browserEnabled !== undefined) settings.browserEnabled = Boolean(input.browserEnabled);
    if (input.mobileEnabled !== undefined) settings.mobileEnabled = Boolean(input.mobileEnabled);
    if (input.emailEnabled !== undefined) settings.emailEnabled = Boolean(input.emailEnabled);
    if (input.pushEnabled !== undefined) settings.pushEnabled = Boolean(input.pushEnabled);
    if (input.quietHoursEnabled !== undefined) settings.quietHoursEnabled = Boolean(input.quietHoursEnabled);
    if (input.quietHoursFrom !== undefined) {
      assertTime(input.quietHoursFrom, "quietHoursFrom");
      settings.quietHoursFrom = input.quietHoursFrom;
    }
    if (input.quietHoursTo !== undefined) {
      assertTime(input.quietHoursTo, "quietHoursTo");
      settings.quietHoursTo = input.quietHoursTo;
    }
    settings.updatedAt = nowIso();
    return clone(settings);
  }

  listRules(actor: Actor) {
    return communicationRuleCodes.map((code) => clone(this.ensureRuleConfig(actor.organization.id, code)));
  }

  updateRule(actor: Actor, code: CommunicationRuleCode, input: CommunicationRuleConfigInput) {
    const config = this.ensureRuleConfig(actor.organization.id, code);
    if (input.enabled !== undefined) config.enabled = Boolean(input.enabled);
    if (input.channels) config.channels = uniqueChannels(input.channels);
    if (input.assignRoleCodes) config.assignRoleCodes = uniqueRoleCodes(input.assignRoleCodes);
    if (input.assignUserIds) config.assignUserIds = [...new Set(input.assignUserIds.filter(Boolean))];
    if (input.delayThresholdMin !== undefined) config.delayThresholdMin = positiveNumber(input.delayThresholdMin, "delayThresholdMin");
    if (input.overdueGraceMin !== undefined) config.overdueGraceMin = positiveNumber(input.overdueGraceMin, "overdueGraceMin");
    config.updatedAt = nowIso();
    return clone(config);
  }

  listTasks(actor: Actor, filter: { status?: CommunicationTask["status"] } = {}) {
    return [...this.ruleTasks.values()]
      .filter((task) => task.organizationId === actor.organization.id)
      .filter((task) => !filter.status || task.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  closeTask(actor: Actor, taskId: string, reason = "") {
    const task = this.ruleTasks.get(taskId);
    if (!task || task.organizationId !== actor.organization.id) {
      throw new CommunicationsError("COMMUNICATION_TASK_NOT_FOUND", "Task not found", 404);
    }
    task.status = "closed";
    task.closedAt = nowIso();
    task.closedByUserId = actor.user.id;
    task.closeReason = reason.trim() || undefined;
    return clone(task);
  }

  listThreads(actor: Actor, filter: { scopeType?: CommunicationScopeType; scopeId?: string; topic?: CommunicationThread["topic"] } = {}) {
    return [...this.threads.values()]
      .filter((thread) => thread.organizationId === actor.organization.id)
      .filter((thread) => !filter.scopeType || thread.scopeType === filter.scopeType)
      .filter((thread) => !filter.scopeId || thread.scopeId === filter.scopeId)
      .filter((thread) => !filter.topic || thread.topic === filter.topic)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  ensureThread(actor: Actor, input: EnsureCommunicationThreadInput) {
    const scopeType = input.scopeType;
    const scopeId = input.scopeId?.trim();
    if (!scopeType || !scopeId) {
      throw new CommunicationsError("COMMUNICATION_SCOPE_REQUIRED", "scopeType and scopeId are required");
    }
    const topic = input.topic ?? chatTopicByScope[scopeType];
    const existing = [...this.threads.values()].find((thread) =>
      thread.organizationId === actor.organization.id &&
      thread.scopeType === scopeType &&
      thread.scopeId === scopeId &&
      thread.topic === topic
    );
    if (existing) return clone(existing);
    const at = nowIso();
    const thread: CommunicationThread = {
      id: createId("cth"),
      organizationId: actor.organization.id,
      topic,
      scopeType,
      scopeId,
      title: input.title?.trim() || this.defaultThreadTitle(actor, scopeType, scopeId, topic),
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.threads.set(thread.id, thread);
    return clone(thread);
  }

  listMessages(actor: Actor, threadId: string) {
    const thread = this.requireThread(actor, threadId);
    const messages = [...this.messages.values()]
      .filter((message) => message.organizationId === actor.organization.id && message.threadId === thread.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const message of messages) {
      if (!message.readByUserIds.includes(actor.user.id)) message.readByUserIds.push(actor.user.id);
    }
    return messages.map(clone);
  }

  postMessage(
    actor: Actor,
    threadId: string,
    input: CommunicationMessageInput,
    options: { authorRole?: CommunicationMessage["authorRole"]; authorUserId?: string } = {}
  ) {
    const thread = this.requireThread(actor, threadId);
    const body = input.body?.trim();
    if (!body) throw new CommunicationsError("COMMUNICATION_MESSAGE_BODY_REQUIRED", "body is required");
    const at = nowIso();
    const authorUserId = options.authorUserId ?? actor.user.id;
    const message: CommunicationMessage = {
      id: createId("cmsg"),
      organizationId: actor.organization.id,
      threadId: thread.id,
      topic: thread.topic,
      scopeType: thread.scopeType,
      scopeId: thread.scopeId,
      authorUserId,
      authorRole: options.authorRole ?? inferAuthorRole(actor),
      body,
      attachments: this.createAttachments(actor, input.attachments ?? []),
      readByUserIds: [authorUserId],
      createdAt: at
    };
    this.messages.set(message.id, message);
    thread.updatedAt = at;
    const recipients = this.resolveThreadRecipients(actor, thread, authorUserId);
    const deliveries = this.deliverToUsers(actor, recipients, thread.topic, {
      title: deliveryTitleForThread(thread),
      body,
      sourceType: "communication_message",
      sourceId: message.id,
      metadata: { threadId: thread.id, scopeType: thread.scopeType, scopeId: thread.scopeId }
    });
    return {
      thread: clone(thread),
      message: clone(message),
      deliveries
    };
  }

  sendScopedMessage(
    actor: Actor,
    threadInput: EnsureCommunicationThreadInput,
    input: CommunicationMessageInput,
    options: { authorRole?: CommunicationMessage["authorRole"]; authorUserId?: string } = {}
  ) {
    const thread = this.ensureThread(actor, threadInput);
    return this.postMessage(actor, thread.id, input, options);
  }

  listSchedules(actor: Actor) {
    return [...this.schedules.values()]
      .filter((schedule) => schedule.organizationId === actor.organization.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  listDigestRuns(actor: Actor, filter: { scheduleId?: string } = {}) {
    return [...this.digestRuns.values()]
      .filter((run) => run.organizationId === actor.organization.id)
      .filter((run) => !filter.scheduleId || run.scheduleId === filter.scheduleId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createSchedule(actor: Actor, input: AssistantScheduleInput) {
    if (!input.type) throw new CommunicationsError("ASSISTANT_SCHEDULE_TYPE_REQUIRED", "type is required");
    if (input.weekday === undefined) throw new CommunicationsError("ASSISTANT_SCHEDULE_WEEKDAY_REQUIRED", "weekday is required");
    if (input.hour === undefined) throw new CommunicationsError("ASSISTANT_SCHEDULE_HOUR_REQUIRED", "hour is required");
    if (input.minute === undefined) throw new CommunicationsError("ASSISTANT_SCHEDULE_MINUTE_REQUIRED", "minute is required");
    const recipientUserIds = [...new Set((input.recipientUserIds ?? []).filter(Boolean))];
    if (recipientUserIds.length === 0) {
      throw new CommunicationsError("ASSISTANT_SCHEDULE_RECIPIENT_REQUIRED", "recipientUserIds are required");
    }
    const at = nowIso();
    const schedule: AssistantDigestSchedule = {
      id: createId("asched"),
      organizationId: actor.organization.id,
      type: input.type,
      title: input.title?.trim() || defaultDigestTitle(input.type),
      enabled: input.enabled ?? true,
      weekday: normalizeWeekday(input.weekday),
      hour: normalizeHour(input.hour),
      minute: normalizeMinute(input.minute),
      timezone: input.timezone?.trim() || actor.organization.timezone,
      recipientUserIds,
      channels: uniqueChannels(input.channels?.length ? input.channels : ["browser", "email"]),
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at,
      nextRunAt: computeNextRunAt(normalizeWeekday(input.weekday), normalizeHour(input.hour), normalizeMinute(input.minute))
    };
    this.schedules.set(schedule.id, schedule);
    return clone(schedule);
  }

  runSchedule(actor: Actor, scheduleId: string) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule || schedule.organizationId !== actor.organization.id) {
      throw new CommunicationsError("ASSISTANT_SCHEDULE_NOT_FOUND", "Schedule not found", 404);
    }
    const digest = this.buildDigest(actor, schedule);
    const run: AssistantDigestRun = {
      id: createId("adig"),
      organizationId: actor.organization.id,
      scheduleId: schedule.id,
      type: schedule.type,
      title: schedule.title,
      summary: digest.summary,
      periodFrom: digest.periodFrom,
      periodTo: digest.periodTo,
      createdAt: nowIso()
    };
    this.digestRuns.set(run.id, run);
    schedule.lastRunAt = run.createdAt;
    schedule.updatedAt = run.createdAt;
    schedule.nextRunAt = computeNextRunAt(schedule.weekday, schedule.hour, schedule.minute);
    const users = schedule.recipientUserIds
      .map((userId) => this.core.listUsers(actor).find((user) => user.id === userId))
      .filter(Boolean) as PublicUser[];
    const deliveries = this.deliverToUsers(actor, users, "assistant_digest", {
      channels: schedule.channels,
      title: schedule.title,
      body: digest.summary,
      sourceType: "assistant_digest_run",
      sourceId: run.id,
      metadata: { scheduleId: schedule.id, periodFrom: run.periodFrom, periodTo: run.periodTo }
    });
    return {
      schedule: clone(schedule),
      run: clone(run),
      deliveries
    };
  }

  onIncidentOpened(actor: Actor, incident: ExecutionIncident) {
    const code = incidentToRuleCode(incident);
    if (!code) return;
    const config = this.ensureRuleConfig(actor.organization.id, code);
    if (!config.enabled) return;
    const order = this.tms.getOrder(actor, incident.orderId);
    const draft: RuleTaskDraft = {
      code,
      orderId: incident.orderId,
      vehicleId: incident.vehicleId,
      sourceType: "execution_incident",
      sourceId: incident.id,
      title: ruleTitle(code),
      body: `${incident.description}. Заявка: ${order?.order.number ?? incident.orderId}`,
      priority: incident.severity === "high" ? "high" : "medium"
    };
    this.createRuleTasks(actor, config, order ?? undefined, draft, {
      channels: config.channels,
      title: draft.title,
      body: draft.body,
      sourceType: draft.sourceType,
      sourceId: draft.sourceId,
      metadata: { orderId: draft.orderId, vehicleId: draft.vehicleId, incidentId: incident.id }
    });
  }

  onEtaCalculated(actor: Actor, eta: EtaSnapshot) {
    if (!["late", "at_risk"].includes(eta.riskLevel)) return;
    const config = this.ensureRuleConfig(actor.organization.id, "forecast_delay");
    if (!config.enabled) return;
    const order = this.tms.getOrder(actor, eta.orderId);
    const sourceId = `${eta.orderId}:${eta.targetOrderPointId ?? "eta"}`;
    const body = `Прогноз прибытия ${eta.etaAt ?? "не рассчитан"}${eta.delayMin !== undefined ? `, отклонение ${eta.delayMin} мин` : ""}.`;
    this.createRuleTasks(actor, config, order ?? undefined, {
      code: "forecast_delay",
      orderId: eta.orderId,
      vehicleId: eta.vehicleId,
      sourceType: "eta_target",
      sourceId,
      title: ruleTitle("forecast_delay"),
      body,
      priority: eta.riskLevel === "late" ? "high" : "medium"
    }, {
      channels: config.channels,
      title: ruleTitle("forecast_delay"),
      body,
      sourceType: "eta_target",
      sourceId,
      metadata: { orderId: eta.orderId, etaId: eta.id, targetOrderPointId: eta.targetOrderPointId, riskLevel: eta.riskLevel }
    });
  }

  afterOrderEvaluated(actor: Actor, orderId: string, evaluationAt?: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) return;
    const config = this.ensureRuleConfig(actor.organization.id, "overdue_point");
    if (!config.enabled) return;
    const at = evaluationAt ? Date.parse(evaluationAt) : Date.now();
    for (const point of order.points) {
      if (point.actualArrivalAt || !point.plannedArrivalTo) continue;
      const overdueMinutes = Math.round((at - Date.parse(point.plannedArrivalTo)) / 60000);
      if (overdueMinutes < (config.overdueGraceMin ?? 15)) continue;
      const body = `${order.order.number}: точка ${point.addressText} просрочена на ${overdueMinutes} мин.`;
      this.createRuleTasks(actor, config, order, {
        code: "overdue_point",
        orderId,
        sourceType: "order_point",
        sourceId: point.id,
        title: ruleTitle("overdue_point"),
        body,
        priority: overdueMinutes >= 60 ? "high" : "medium"
      }, {
        channels: config.channels,
        title: ruleTitle("overdue_point"),
        body,
        sourceType: "order_point",
        sourceId: point.id,
        metadata: { orderId, orderPointId: point.id, overdueMinutes }
      });
    }
  }

  private createRuleTasks(actor: Actor, config: CommunicationRuleConfig, order: OrderDetails | undefined, draft: RuleTaskDraft, delivery: DeliveryOptions) {
    const recipients = this.resolveRuleRecipients(actor, order, config);
    const tasks = recipients.length
      ? recipients.map((recipient) => this.upsertRuleTask(actor, draft, recipient.id, pickAssignedRole(recipient, config.assignRoleCodes)))
      : [this.upsertRuleTask(actor, draft, undefined, config.assignRoleCodes[0])];
    const uniqueUsers = recipients.length ? recipients : [];
    const deliveries = this.deliverToUsers(actor, uniqueUsers, "operations_incident", {
      ...delivery,
      channels: config.channels,
      taskId: tasks[0]?.id
    });
    return { tasks, deliveries };
  }

  private upsertRuleTask(actor: Actor, draft: RuleTaskDraft, assignedUserId?: string, assignedRoleCode?: RoleCode) {
    const existing = [...this.ruleTasks.values()].find((task) =>
      task.organizationId === actor.organization.id &&
      task.code === draft.code &&
      task.sourceType === draft.sourceType &&
      task.sourceId === draft.sourceId &&
      task.status === "open" &&
      task.assignedUserId === assignedUserId
    );
    if (existing) return clone(existing);
    const task: CommunicationTask = {
      id: createId("ctask"),
      organizationId: actor.organization.id,
      code: draft.code,
      status: "open",
      orderId: draft.orderId,
      vehicleId: draft.vehicleId,
      sourceType: draft.sourceType,
      sourceId: draft.sourceId,
      title: draft.title,
      body: draft.body,
      priority: draft.priority,
      assignedUserId,
      assignedRoleCode,
      createdAt: nowIso()
    };
    this.ruleTasks.set(task.id, task);
    return clone(task);
  }

  private deliverToUsers(actor: Actor, users: PublicUser[], topic: CommunicationSettingsRecord["topic"], options: DeliveryOptions) {
    const created: CommunicationDelivery[] = [];
    for (const user of users) {
      const settings = this.ensureSettings(actor.organization.id, user.id, topic);
      const channels = filterEnabledChannels(settings, options.channels);
      for (const channel of channels) {
        const suppressed = channel !== "browser" && settings.quietHoursEnabled && isWithinQuietHours(settings.quietHoursFrom, settings.quietHoursTo);
        const isOutboundChannel = channel === "email" || channel === "push";
        const idempotencyKey = buildDeliveryKey(topic, channel, user.id, options.sourceType, options.sourceId, options.taskId);
        const delivery: CommunicationDelivery = {
          id: createId("cdel"),
          organizationId: actor.organization.id,
          userId: user.id,
          topic,
          channel,
          title: options.title,
          body: options.body,
          status: suppressed
            ? "suppressed_quiet_hours"
            : channel === "browser" || channel === "mobile"
              ? "delivered"
              : "sent_stub",
          createdAt: nowIso(),
          sourceType: options.sourceType,
          sourceId: options.sourceId,
          taskId: options.taskId,
          metadata: {
            ...clone(options.metadata ?? {}),
            ...(isOutboundChannel ? { idempotencyKey } : {})
          }
        };
        this.deliveries.set(delivery.id, delivery);
        if (!suppressed && isOutboundChannel) {
          void integrationsStore.sendDelivery(actor, channel, {
            recipient: user.email,
            title: options.title,
            subject: options.title,
            body: options.body,
            idempotencyKey,
            metadata: clone(options.metadata ?? {}),
            topic,
            sourceType: options.sourceType,
            sourceId: options.sourceId,
            taskId: options.taskId
          }).then((outbound) => {
            delivery.status = outbound.status === "failed" ? "failed" : "delivered";
            delivery.metadata = {
              ...delivery.metadata,
              deliveryAttemptId: outbound.id,
              deliveryProviderId: outbound.providerId,
              idempotencyKey: outbound.idempotencyKey,
              errorMessage: outbound.errorMessage
            };
          }).catch((error) => {
            delivery.status = "failed";
            delivery.metadata = {
              ...delivery.metadata,
              errorMessage: error instanceof Error ? error.message : String(error)
            };
          });
        }
        if (!suppressed && channel === "browser") {
          this.core.createNotification(actor.organization.id, user.id, `communication.${topic}`, options.title, options.body);
        }
        created.push(clone(delivery));
      }
    }
    return created;
  }

  private resolveThreadRecipients(actor: Actor, thread: CommunicationThread, authorUserId: string) {
    const users = this.core.listUsers(actor);
    const recipients = new Map<string, PublicUser>();
    const addUser = (userId?: string) => {
      if (!userId || userId === authorUserId) return;
      const user = users.find((candidate) => candidate.id === userId);
      if (user) recipients.set(user.id, user);
    };
    for (const user of users) {
      if (user.id === authorUserId) continue;
      if (user.roleCodes.some((role) => defaultRuleRoleCodes.includes(role))) recipients.set(user.id, user);
    }
    if (thread.scopeType === "order") {
      const details = this.tms.getOrder(actor, thread.scopeId);
      addUser(details?.order.responsibleUserId);
      for (const assignment of details?.assignments ?? []) {
        if (!assignment.driverId) continue;
        const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.id === assignment.driverId);
        addUser(driver?.userId);
      }
    }
    if (thread.scopeType === "driver") {
      const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.id === thread.scopeId);
      addUser(driver?.userId);
    }
    return [...recipients.values()];
  }

  private resolveRuleRecipients(actor: Actor, order: OrderDetails | undefined, config: CommunicationRuleConfig) {
    const users = this.core.listUsers(actor);
    const recipients = new Map<string, PublicUser>();
    const targetRoles = config.assignRoleCodes.length ? config.assignRoleCodes : defaultRuleRoleCodes;
    for (const user of users) {
      if (config.assignUserIds.includes(user.id) || user.roleCodes.some((role) => targetRoles.includes(role))) {
        recipients.set(user.id, user);
      }
    }
    if (order?.order.responsibleUserId) {
      const responsible = users.find((user) => user.id === order.order.responsibleUserId);
      if (responsible) recipients.set(responsible.id, responsible);
    }
    return [...recipients.values()];
  }

  private createAttachments(actor: Actor, attachments: CommunicationMessageInput["attachments"] = []): CommunicationMessageAttachment[] {
    return attachments.map((attachment) => {
      if (!attachment?.filename?.trim()) throw new CommunicationsError("COMMUNICATION_ATTACHMENT_FILENAME_REQUIRED", "attachment filename is required");
      if (!attachment.contentType?.trim()) throw new CommunicationsError("COMMUNICATION_ATTACHMENT_CONTENT_TYPE_REQUIRED", "attachment contentType is required");
      if (typeof attachment.byteSize !== "number" || attachment.byteSize <= 0) {
        throw new CommunicationsError("COMMUNICATION_ATTACHMENT_SIZE_REQUIRED", "attachment byteSize must be positive");
      }
      const file = this.core.createFile(actor, {
        filename: attachment.filename.trim(),
        contentType: attachment.contentType.trim(),
        byteSize: attachment.byteSize,
        entityType: "communication_message"
      });
      return {
        id: createId("catt"),
        fileId: file.id,
        filename: file.filename,
        contentType: file.contentType,
        byteSize: file.byteSize,
        createdAt: nowIso()
      };
    });
  }

  private requireThread(actor: Actor, threadId: string) {
    const thread = this.threads.get(threadId);
    if (!thread || thread.organizationId !== actor.organization.id) {
      throw new CommunicationsError("COMMUNICATION_THREAD_NOT_FOUND", "Thread not found", 404);
    }
    return thread;
  }

  private ensureSettings(organizationId: string, userId: string, topic: CommunicationSettingsRecord["topic"]) {
    const existing = [...this.settings.values()].find((candidate) =>
      candidate.organizationId === organizationId &&
      candidate.userId === userId &&
      candidate.topic === topic
    );
    if (existing) return existing;
    const defaults = defaultSettings(topic);
    const settings: CommunicationSettingsRecord = {
      id: createId("cset"),
      organizationId,
      userId,
      topic,
      updatedAt: nowIso(),
      ...defaults
    };
    this.settings.set(settings.id, settings);
    return settings;
  }

  private ensureRuleConfig(organizationId: string, code: CommunicationRuleCode) {
    const existing = [...this.ruleConfigs.values()].find((candidate) => candidate.organizationId === organizationId && candidate.code === code);
    if (existing) return existing;
    const config: CommunicationRuleConfig = {
      id: createId("crule"),
      organizationId,
      code,
      enabled: true,
      channels: code === "forecast_delay" ? ["browser", "email"] : ["browser", "push"],
      assignRoleCodes: [...defaultRuleRoleCodes],
      assignUserIds: [],
      delayThresholdMin: code === "forecast_delay" ? 15 : undefined,
      overdueGraceMin: code === "overdue_point" ? 15 : undefined,
      updatedAt: nowIso()
    };
    this.ruleConfigs.set(config.id, config);
    return config;
  }

  private defaultThreadTitle(actor: Actor, scopeType: CommunicationScopeType, scopeId: string, topic: CommunicationThread["topic"]) {
    if (scopeType === "order") {
      const order = this.tms.getOrder(actor, scopeId);
      return order ? `Чат по заявке ${order.order.number}` : "Чат по заявке";
    }
    if (scopeType === "driver") {
      const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.id === scopeId);
      return driver ? `Чат по водителю ${driver.fullName}` : "Чат по водителю";
    }
    if (scopeType === "vehicle") {
      const vehicle = this.masterData.listVehicles(actor, true).find((candidate) => candidate.id === scopeId);
      return vehicle ? `Чат по машине ${vehicle.plateNumber}` : "Чат по машине";
    }
    return topic;
  }

  private buildDigest(actor: Actor, schedule: AssistantDigestSchedule) {
    const periodTo = nowIso();
    const periodFrom = new Date(Date.parse(periodTo) - 7 * 24 * 60 * 60 * 1000).toISOString();
    if (schedule.type === "weekly_summary") {
      const orders = this.reports.buildReport(actor, "orders", { from: periodFrom, to: periodTo });
      const planFact = this.reports.buildReport(actor, "plan_fact", { from: periodFrom, to: periodTo });
      return {
        periodFrom,
        periodTo,
        summary: [
          `Weekly summary ${periodFrom.slice(0, 10)} - ${periodTo.slice(0, 10)}.`,
          `Orders: ${orders.totals.ordersCount ?? orders.rows.length}.`,
          `Completed: ${orders.totals.completedCount ?? 0}.`,
          `Delayed starts: ${planFact.totals.delayedStartCount ?? 0}.`,
          `Open incidents: ${planFact.totals.openIncidentsCount ?? 0}.`
        ].join(" ")
      };
    }
    const receivables = this.reports.buildReport(actor, "receivables", { from: periodFrom, to: periodTo });
    const logisticians = this.reports.buildReport(actor, "logisticians", { from: periodFrom, to: periodTo });
    return {
      periodFrom,
      periodTo,
      summary: [
        `KPI digest ${periodFrom.slice(0, 10)} - ${periodTo.slice(0, 10)}.`,
        `Receivables: ${receivables.totals.receivablesCount ?? receivables.rows.length}.`,
        `Overdue amount: ${receivables.totals.overdueAmount ?? 0}.`,
        `Logisticians in report: ${logisticians.rows.length}.`
      ].join(" ")
    };
  }
}

function defaultSettings(topic: CommunicationSettingsRecord["topic"]) {
  return {
    browserEnabled: true,
    mobileEnabled: topic === "driver_chat" || topic === "operations_incident",
    emailEnabled: topic === "assistant_digest",
    pushEnabled: topic === "driver_chat" || topic === "operations_incident",
    quietHoursEnabled: false,
    quietHoursFrom: "22:00",
    quietHoursTo: "07:00"
  };
}

function defaultDigestTitle(type: AssistantDigestType) {
  return type === "weekly_summary" ? "Weekly summary" : "KPI digest";
}

function deliveryTitleForThread(thread: CommunicationThread) {
  if (thread.topic === "driver_chat") return "Сообщение в чате с водителем";
  if (thread.topic === "vehicle_chat") return "Сообщение в чате по машине";
  return "Сообщение по заявке";
}

function incidentToRuleCode(incident: ExecutionIncident): CommunicationRuleCode | null {
  if (incident.type === "route_deviation") return "route_deviation";
  if (incident.type === "missing_coordinates") return "missing_coordinates";
  if (incident.type === "long_stop") return "long_stop";
  if (incident.type === "late_risk") return "forecast_delay";
  return null;
}

function ruleTitle(code: CommunicationRuleCode) {
  if (code === "route_deviation") return "Отклонение от маршрута";
  if (code === "missing_coordinates") return "Нет координат";
  if (code === "long_stop") return "Долгая остановка";
  if (code === "forecast_delay") return "Риск опоздания";
  return "Просроченная точка";
}

function filterEnabledChannels(settings: CommunicationSettingsRecord, channels?: CommunicationChannel[]) {
  const requested = channels?.length ? channels : ["browser"];
  return requested.filter((channel) => {
    if (channel === "browser") return settings.browserEnabled;
    if (channel === "mobile") return settings.mobileEnabled;
    if (channel === "email") return settings.emailEnabled;
    return settings.pushEnabled;
  });
}

function pickAssignedRole(user: PublicUser, preferred: RoleCode[]) {
  return preferred.find((role) => user.roleCodes.includes(role));
}

function buildDeliveryKey(topic: string, channel: string, userId: string, sourceType?: string, sourceId?: string, taskId?: string) {
  return [topic, channel, userId, sourceType ?? "source", sourceId ?? "id", taskId ?? "task"].join(":");
}

function assertTime(value: string, field: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) throw new CommunicationsError("COMMUNICATION_TIME_INVALID", `${field} must use HH:MM`);
}

function positiveNumber(value: number, field: string) {
  if (!Number.isFinite(value) || value < 0) throw new CommunicationsError("COMMUNICATION_NUMBER_INVALID", `${field} must be non-negative`);
  return Math.round(value);
}

function normalizeWeekday(value: number) {
  if (!Number.isInteger(value) || value < 0 || value > 6) throw new CommunicationsError("ASSISTANT_SCHEDULE_WEEKDAY_INVALID", "weekday must be between 0 and 6");
  return value as AssistantDigestSchedule["weekday"];
}

function normalizeHour(value: number) {
  if (!Number.isInteger(value) || value < 0 || value > 23) throw new CommunicationsError("ASSISTANT_SCHEDULE_HOUR_INVALID", "hour must be between 0 and 23");
  return value;
}

function normalizeMinute(value: number) {
  if (!Number.isInteger(value) || value < 0 || value > 59) throw new CommunicationsError("ASSISTANT_SCHEDULE_MINUTE_INVALID", "minute must be between 0 and 59");
  return value;
}

function uniqueChannels(channels: CommunicationChannel[]) {
  return [...new Set(channels)];
}

function uniqueRoleCodes(codes: RoleCode[]) {
  return [...new Set(codes)];
}

function inferAuthorRole(actor: Actor): CommunicationMessage["authorRole"] {
  if (actor.user.roleCodes.includes("driver")) return "driver";
  if (actor.user.roleCodes.includes("manager")) return "manager";
  if (actor.user.roleCodes.includes("support")) return "support";
  return "logistician";
}

function isWithinQuietHours(from?: string, to?: string) {
  if (!from || !to) return false;
  const minutes = currentMinutesUtc();
  const fromMinutes = parseTimeMinutes(from);
  const toMinutes = parseTimeMinutes(to);
  if (fromMinutes === toMinutes) return false;
  if (fromMinutes < toMinutes) return minutes >= fromMinutes && minutes < toMinutes;
  return minutes >= fromMinutes || minutes < toMinutes;
}

function computeNextRunAt(weekday: number, hour: number, minute: number) {
  const now = new Date();
  const next = new Date(now);
  next.setUTCSeconds(0, 0);
  next.setUTCHours(hour, minute, 0, 0);
  const dayDiff = (weekday - next.getUTCDay() + 7) % 7;
  next.setUTCDate(next.getUTCDate() + dayDiff);
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 7);
  return next.toISOString();
}

function parseTimeMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function currentMinutesUtc() {
  const now = new Date();
  return now.getUTCHours() * 60 + now.getUTCMinutes();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

const communicationTopics = [
  "operations_incident",
  "driver_chat",
  "order_chat",
  "vehicle_chat",
  "assistant_digest"
] as const;

const communicationRuleCodes = [
  "route_deviation",
  "missing_coordinates",
  "long_stop",
  "forecast_delay",
  "overdue_point"
] as const;

export const communicationsStore = new CommunicationsStore();
