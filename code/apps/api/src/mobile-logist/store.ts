import { communicationsStore, type CommunicationsStore } from "../communications/store.ts";
import type { CommunicationDelivery, CommunicationMessage, CommunicationTask } from "../communications/types.ts";
import { canUseMobileBundle } from "../core/mobile-access.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import type { Actor, NotificationRecord } from "../core/types.ts";
import { nowIso } from "../core/security.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import type { EtaSnapshot, ExecutionIncident } from "../execution-control/types.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { Order } from "../tms/types.ts";
import type {
  MobileLogistChatInput,
  MobileLogistChatResponse,
  MobileLogistIncidentCard,
  MobileLogistLoginInput,
  MobileLogistLoginResult,
  MobileLogistOrderContext,
  MobileLogistWorkspace
} from "./types.ts";

export class MobileLogistError extends Error {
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

export class MobileLogistStore {
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private execution: ExecutionControlStore;
  private communications: CommunicationsStore;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    execution: ExecutionControlStore = executionControlStore,
    communications: CommunicationsStore = communicationsStore
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.execution = execution;
    this.communications = communications;
  }

  login(input: MobileLogistLoginInput): MobileLogistLoginResult {
    const email = input.email?.trim();
    const password = input.password?.trim();
    if (!email || !password) throw new MobileLogistError("AUTH_REQUIRED", "Укажите логин и пароль.", 400);
    const user = this.core.verifyUserCredentials(email, password);
    if (!user) throw new MobileLogistError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    if (!canUseMobileBundle(user.roleCodes, "logist")) {
      throw new MobileLogistError("MOBILE_LOGIST_ROLE_REQUIRED", "Only logist roles can sign in to mobile logist app", 403);
    }
    const result = this.core.loginScoped(email, password, {
      clientType: "mobile_logist",
      deviceId: input.deviceId?.trim() || `mobile-logist-${email.toLowerCase()}`,
      deviceLabel: input.deviceLabel,
      mobileRoleBundle: "logist"
    });
    if (!result) throw new MobileLogistError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    const actor = this.core.getActor(result.accessToken);
    if (!actor) throw new MobileLogistError("AUTH_FAILED", "Session was not created", 401);
    return {
      ...result,
      clientType: "mobile_logist",
      deviceId: actor.session.deviceId ?? `mobile-logist-${result.user.id}`
    };
  }

  getWorkspace(actor: Actor): MobileLogistWorkspace {
    this.assertAccess(actor);
    const inbox = this.communications.listInbox(actor);
    const notifications = this.sortedNotifications(actor);
    const openTasks = this.communications.listTasks(actor, { status: "open" });
    const incidents = this.execution.listIncidents(actor, { status: "open" }).map((incident) =>
      this.decorateIncident(actor, incident, inbox, openTasks)
    );
    const riskTrips = this.buildRiskTrips(actor, inbox, openTasks);

    return {
      generatedAt: nowIso(),
      unreadInboxCount: inbox.filter((item) => !item.readAt).length,
      unreadNotificationCount: notifications.filter((item) => !item.readAt).length,
      incidents,
      riskTrips,
      openTasks,
      inbox: inbox.slice(0, 20),
      notifications: notifications.slice(0, 20)
    };
  }

  listChat(actor: Actor, input: Pick<MobileLogistChatInput, "orderId" | "driverId">): MobileLogistChatResponse {
    this.assertAccess(actor);
    const scope = this.resolveChatScope(actor, input);
    const thread = this.communications.ensureThread(actor, scope);
    return {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      messages: this.communications.listMessages(actor, thread.id)
    };
  }

  sendChatMessage(actor: Actor, input: MobileLogistChatInput): MobileLogistChatResponse {
    this.assertAccess(actor);
    const scope = this.resolveChatScope(actor, input);
    this.communications.sendScopedMessage(
      actor,
      scope,
      { body: input.body },
      { authorRole: "logistician", authorUserId: actor.user.id }
    );
    return this.listChat(actor, input);
  }

  closeIncident(actor: Actor, incidentId: string, reason: string) {
    this.assertAccess(actor);
    return this.execution.closeIncident(actor, incidentId, reason);
  }

  closeTask(actor: Actor, taskId: string, reason: string) {
    this.assertAccess(actor);
    return this.communications.closeTask(actor, taskId, reason);
  }

  private assertAccess(actor: Actor) {
    if (!canUseMobileBundle(actor.user.roleCodes, "logist")) {
      throw new MobileLogistError("MOBILE_LOGIST_ROLE_REQUIRED", "Mobile logist access is not allowed for this user", 403);
    }
  }

  private buildRiskTrips(actor: Actor, inbox: CommunicationDelivery[], openTasks: CommunicationTask[]) {
    return this.tms.listOrders(actor)
      .filter((order) => !["completed", "cancelled"].includes(order.status))
      .map((order) => this.buildOrderContext(actor, order, inbox, openTasks))
      .filter((context) =>
        context.openIncidents.length > 0 ||
        (context.latestEta && context.latestEta.riskLevel !== "on_time") ||
        context.openTaskCount > 0
      )
      .sort((left, right) => right.openIncidents.length - left.openIncidents.length || left.order.number.localeCompare(right.order.number));
  }

  private buildOrderContext(actor: Actor, order: Order, inbox: CommunicationDelivery[], openTasks: CommunicationTask[]): MobileLogistOrderContext {
    const details = this.tms.getOrder(actor, order.id);
    const assignments = details?.assignments ?? [];
    const assignment = assignments.find((item) => item.driverId || item.vehicleId);
    const drivers = this.masterData.listDrivers(actor, true);
    const vehicles = this.masterData.listVehicles(actor, true);
    const driver = assignment?.driverId ? drivers.find((candidate) => candidate.id === assignment.driverId) : undefined;
    const vehicle = assignment?.vehicleId ? vehicles.find((candidate) => candidate.id === assignment.vehicleId) : undefined;
    const summary = this.execution.getOrderSummary(actor, order.id);
    return {
      order,
      driver: driver ? clone(driver) : undefined,
      vehicle: vehicle ? clone(vehicle) : undefined,
      latestEta: summary.latestEta ? clone(summary.latestEta) : undefined,
      openIncidents: summary.openIncidents.map(clone),
      unreadChatCount: this.countUnreadMessages(inbox, order.id),
      openTaskCount: openTasks.filter((task) => task.orderId === order.id).length
    };
  }

  private decorateIncident(
    actor: Actor,
    incident: ExecutionIncident,
    inbox: CommunicationDelivery[],
    openTasks: CommunicationTask[]
  ): MobileLogistIncidentCard {
    const order = incident.orderId ? this.tms.getOrder(actor, incident.orderId)?.order : undefined;
    const context = order ? this.buildOrderContext(actor, order, inbox, openTasks) : undefined;
    return {
      incident: clone(incident),
      order: context ? clone(context.order) : undefined,
      driver: context?.driver ? clone(context.driver) : undefined,
      vehicle: context?.vehicle ? clone(context.vehicle) : undefined,
      latestEta: context?.latestEta ? clone(context.latestEta) : undefined,
      unreadChatCount: context?.unreadChatCount ?? 0,
      openTaskCount: context?.openTaskCount ?? 0
    };
  }

  private resolveChatScope(actor: Actor, input: Pick<MobileLogistChatInput, "orderId" | "driverId">) {
    if (input.orderId?.trim()) {
      const order = this.tms.getOrder(actor, input.orderId.trim());
      if (!order) throw new MobileLogistError("ORDER_NOT_FOUND", "Order not found", 404);
      return { scopeType: "order" as const, scopeId: order.order.id };
    }
    if (input.driverId?.trim()) {
      const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.id === input.driverId?.trim());
      if (!driver) throw new MobileLogistError("DRIVER_NOT_FOUND", "Driver not found", 404);
      return { scopeType: "driver" as const, scopeId: driver.id };
    }
    throw new MobileLogistError("MOBILE_LOGIST_CHAT_SCOPE_REQUIRED", "orderId or driverId is required");
  }

  private sortedNotifications(actor: Actor): NotificationRecord[] {
    return this.core.listNotifications(actor).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  private countUnreadMessages(inbox: CommunicationDelivery[], orderId: string) {
    return inbox.filter((delivery) =>
      !delivery.readAt &&
      (delivery.metadata.scopeId === orderId || delivery.metadata.orderId === orderId) &&
      (delivery.topic === "order_chat" || delivery.topic === "driver_chat")
    ).length;
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const mobileLogistStore = new MobileLogistStore();
