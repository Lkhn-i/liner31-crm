import type { OrderStatus } from "../../../../packages/shared/src/contracts.ts";
import { communicationsStore, type CommunicationsStore } from "../communications/store.ts";
import { canUseMobileBundle } from "../core/mobile-access.ts";
import type { Actor, FileRecord, NotificationRecord } from "../core/types.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { createId, nowIso } from "../core/security.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Driver } from "../master-data/types.ts";
import { tmsStore, TmsError, type TmsStore } from "../tms/store.ts";
import type { Order, OrderPoint } from "../tms/types.ts";
import { trackingStore, type TrackingStore } from "../tracking/store.ts";
import type { TelemetryPoint } from "../tracking/types.ts";
import { routingStore, type RoutingStore } from "../routing/store.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import type {
  MobileChatInput,
  MobileChatMessage,
  MobileDocumentPhoto,
  MobileDocumentPhotoInput,
  MobileDriverProfile,
  MobileLoginInput,
  MobileLocationInput,
  MobileLoginResult,
  MobileNavigationLinks,
  MobilePushInput,
  MobilePushNotification,
  MobilePushSubscription,
  MobileStatusAction,
  MobileStatusEvent,
  MobileStatusInput,
  MobileStatusResult,
  MobileTripDetails,
  MobileTripSummary
} from "./types.ts";

export class MobileDriverError extends Error {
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

export class MobileDriverStore {
  statusEvents = new Map<string, MobileStatusEvent>();
  documentPhotos = new Map<string, MobileDocumentPhoto>();
  chatMessages = new Map<string, MobileChatMessage>();
  pushSubscriptions = new Map<string, MobilePushSubscription>();
  pushNotifications = new Map<string, MobilePushNotification>();
  mutationReceipts = new Map<string, MobileMutationReceipt>();
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private tracking: TrackingStore;
  private routing: RoutingStore;
  private executionControl: ExecutionControlStore;
  private communications?: CommunicationsStore;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    tracking: TrackingStore = trackingStore,
    routing: RoutingStore = routingStore,
    executionControl: ExecutionControlStore = executionControlStore,
    communications?: CommunicationsStore
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.tracking = tracking;
    this.routing = routing;
    this.executionControl = executionControl;
    this.communications = communications;
  }

  login(email: string, password: string, input: Pick<MobileLoginInput, "deviceId" | "deviceLabel"> = {}): MobileLoginResult {
    const user = this.core.verifyUserCredentials(email, password);
    if (!user) throw new MobileDriverError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    if (!user.roleCodes.includes("driver") || !canUseMobileBundle(user.roleCodes, "driver")) {
      throw new MobileDriverError("MOBILE_DRIVER_ROLE_REQUIRED", "Only driver users can sign in to mobile driver app", 403);
    }
    const preflightActor = this.core.getActorForUser(user.organizationId, user.id);
    if (!preflightActor) throw new MobileDriverError("AUTH_FAILED", "User organization is inactive", 401);
    this.getDriverProfile(preflightActor);
    const result = this.core.loginScoped(email, password, {
      clientType: "mobile_driver",
      deviceId: input.deviceId?.trim() || `mobile-driver-${email.toLowerCase()}`,
      deviceLabel: input.deviceLabel,
      mobileRoleBundle: "driver"
    });
    if (!result) throw new MobileDriverError("AUTH_FAILED", "Неверный логин или пароль.", 401);
    const actor = this.core.getActor(result.accessToken);
    if (!actor) throw new MobileDriverError("AUTH_FAILED", "Session was not created", 401);
    const profile = this.getDriverProfile(actor);
    return {
      ...result,
      permissions: result.permissions,
      driver: profile.driver,
      clientType: "mobile_driver",
      deviceId: actor.session.deviceId ?? `mobile-driver-${result.user.id}`
    };
  }

  getDriverProfile(actor: Actor): MobileDriverProfile {
    if (!actor.user.roleCodes.includes("driver")) {
      throw new MobileDriverError("MOBILE_DRIVER_ROLE_REQUIRED", "Only driver users can access driver mobile data", 403);
    }
    const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.userId === actor.user.id);
    if (!driver) {
      throw new MobileDriverError("DRIVER_PROFILE_NOT_FOUND", "Driver profile is not linked to this user", 404, {
        userId: actor.user.id
      });
    }
    if (driver.status !== "active") {
      throw new MobileDriverError("DRIVER_PROFILE_NOT_ACTIVE", `Driver profile status is ${driver.status}`, 409);
    }
    return { user: actor.user, driver };
  }

  listTrips(actor: Actor): MobileTripSummary[] {
    const profile = this.getDriverProfile(actor);
    return this.assignedOrders(actor, profile.driver)
      .map((order) => this.buildSummary(actor, profile.driver, order))
      .sort((a, b) => (a.order.plannedStartAt ?? a.order.createdAt).localeCompare(b.order.plannedStartAt ?? b.order.createdAt));
  }

  getTrip(actor: Actor, orderId: string): MobileTripDetails {
    const profile = this.getDriverProfile(actor);
    const details = this.assertAssignedTrip(actor, profile.driver, orderId);
    return this.buildDetails(actor, profile.driver, details.order);
  }

  changeStatus(actor: Actor, orderId: string, input: MobileStatusInput): MobileStatusResult {
    const receipt = this.findReceipt<MobileStatusResult>(actor, `status:${orderId}`, input.idempotencyKey);
    if (receipt) return receipt;
    const action = input.action;
    if (!action) throw new MobileDriverError("MOBILE_STATUS_ACTION_REQUIRED", "action is required");
    const profile = this.getDriverProfile(actor);
    const before = this.assertAssignedTrip(actor, profile.driver, orderId);
    const telemetryPoint = hasCoordinates(input) ? this.sendLocation(actor, { ...input, orderId }) : undefined;
    const fromStatus = before.order.status;
    const changed = this.applyStatusAction(actor, before.order, action);
    const toStatus = changed.order.status;
    this.applyPointSideEffects(actor, changed.points, action, input.capturedAt ?? nowIso());
    if (input.comment?.trim()) this.tms.addComment(actor, orderId, input.comment.trim());

    const statusEvent: MobileStatusEvent = {
      id: createId("mse"),
      organizationId: actor.organization.id,
      orderId,
      driverId: profile.driver.id,
      userId: actor.user.id,
      action,
      fromStatus,
      toStatus,
      telemetryPointId: telemetryPoint?.id,
      deviceId: input.deviceId,
      lat: input.lat,
      lon: input.lon,
      capturedAt: input.capturedAt,
      createdAt: nowIso()
    };
    this.statusEvents.set(statusEvent.id, statusEvent);
    this.tms.addComment(actor, orderId, `Mobile driver status: ${action}`);
    const notifications = this.notifyLogistics(actor, changed.order, "Статус рейса от водителя", `${changed.order.number}: ${action}`);
    this.queuePushForLogistics(actor, changed.order, "Статус рейса от водителя", `${changed.order.number}: ${action}`);

    const result = {
      statusEvent: clone(statusEvent),
      trip: this.buildDetails(actor, profile.driver, changed.order),
      telemetryPoint: telemetryPoint ? clone(telemetryPoint) : undefined,
      notifications
    };
    this.storeReceipt(actor, `status:${orderId}`, input.idempotencyKey, result);
    return result;
  }

  sendLocation(actor: Actor, input: MobileLocationInput): TelemetryPoint {
    const orderId = input.orderId ?? this.pickActiveAssignedOrder(actor, this.getDriverProfile(actor).driver)?.id;
    const receipt = this.findReceipt<TelemetryPoint>(actor, `location:${orderId ?? "active"}`, input.idempotencyKey);
    if (receipt) return receipt;
    const profile = this.getDriverProfile(actor);
    const activeOrderId = input.orderId ?? this.pickActiveAssignedOrder(actor, profile.driver)?.id;
    if (!activeOrderId) throw new MobileDriverError("MOBILE_ORDER_REQUIRED", "orderId is required when driver has no active trip", 400);
    const details = this.assertAssignedTrip(actor, profile.driver, activeOrderId);
    const assignment = this.pickDriverAssignment(details.assignments, profile.driver.id);
    const vehicleId = input.vehicleId ?? assignment.vehicleId;
    if (!vehicleId) throw new MobileDriverError("MOBILE_VEHICLE_REQUIRED", "Assigned vehicle is required to send mobile location", 409);
    const result = this.tracking.ingestMobile(actor, {
      vehicleId,
      orderId: activeOrderId,
      driverUserId: actor.user.id,
      deviceId: input.deviceId,
      lat: input.lat,
      lon: input.lon,
      speedKmh: input.speedKmh,
      heading: input.heading,
      accuracyM: input.accuracyM,
      capturedAt: input.capturedAt,
      dedupeKey: input.dedupeKey ?? input.idempotencyKey
    });
    if (!result.point) throw new MobileDriverError("MOBILE_LOCATION_DUPLICATE", "Location point duplicated an existing telemetry point", 409, {
      duplicateOfPointId: result.duplicateOfPointId
    });
    this.storeReceipt(actor, `location:${activeOrderId}`, input.idempotencyKey, result.point);
    return result.point;
  }

  uploadDocumentPhoto(actor: Actor, orderId: string, input: MobileDocumentPhotoInput) {
    const receipt = this.findReceipt<{ photo: MobileDocumentPhoto; file: FileRecord }>(actor, `photo:${orderId}`, input.idempotencyKey);
    if (receipt) return receipt;
    const profile = this.getDriverProfile(actor);
    this.assertAssignedTrip(actor, profile.driver, orderId);
    if (!input.filename?.trim()) throw new MobileDriverError("MOBILE_DOCUMENT_FILENAME_REQUIRED", "filename is required");
    if (!input.contentType?.trim()) throw new MobileDriverError("MOBILE_DOCUMENT_CONTENT_TYPE_REQUIRED", "contentType is required");
    if (typeof input.byteSize !== "number" && typeof input.base64 !== "string") {
      throw new MobileDriverError("MOBILE_DOCUMENT_SIZE_REQUIRED", "byteSize or base64 is required");
    }
    if (typeof input.byteSize === "number" && input.byteSize <= 0) throw new MobileDriverError("MOBILE_DOCUMENT_SIZE_REQUIRED", "byteSize must be positive");
    if (!input.documentType?.trim()) throw new MobileDriverError("MOBILE_DOCUMENT_TYPE_REQUIRED", "documentType is required");

    const file = this.core.createFile(actor, {
      filename: input.filename.trim(),
      contentType: input.contentType.trim(),
      byteSize: input.byteSize ?? 0,
      entityType: "mobile_document_photo",
      entityId: orderId,
      base64: input.base64
    });
    const photo: MobileDocumentPhoto = {
      id: createId("mdp"),
      organizationId: actor.organization.id,
      orderId,
      orderPointId: input.orderPointId,
      driverId: profile.driver.id,
      uploadedByUserId: actor.user.id,
      fileId: file.id,
      filename: file.filename,
      contentType: file.contentType,
      byteSize: file.byteSize,
      documentType: input.documentType.trim(),
      capturedAt: input.capturedAt,
      comment: input.comment?.trim() || undefined,
      createdAt: nowIso()
    };
    this.documentPhotos.set(photo.id, photo);
    this.tms.addComment(actor, orderId, `Mobile document photo uploaded: ${photo.documentType}`);
    const order = this.tms.getOrder(actor, orderId)?.order;
    if (order) {
      this.notifyLogistics(actor, order, "Документ от водителя", `${order.number}: ${photo.documentType}`);
      this.queuePushForLogistics(actor, order, "Документ от водителя", `${order.number}: ${photo.documentType}`);
    }
    const result = { photo: clone(photo), file: clone(file) };
    this.storeReceipt(actor, `photo:${orderId}`, input.idempotencyKey, result);
    return result;
  }

  listDocumentPhotos(actor: Actor, orderId: string) {
    const profile = this.getDriverProfile(actor);
    this.assertAssignedTrip(actor, profile.driver, orderId);
    return this.photosForOrder(actor, orderId);
  }

  sendChatMessage(actor: Actor, orderId: string, input: MobileChatInput) {
    const receipt = this.findReceipt<{ message: MobileChatMessage; notifications: NotificationRecord[] }>(actor, `chat:${orderId}`, input.idempotencyKey);
    if (receipt) return receipt;
    const profile = this.getDriverProfile(actor);
    const trip = this.assertAssignedTrip(actor, profile.driver, orderId);
    const body = input.body?.trim();
    if (!body) throw new MobileDriverError("MOBILE_CHAT_BODY_REQUIRED", "body is required");
    if (this.communications) {
      const posted = this.communications.sendScopedMessage(
        actor,
        { scopeType: "order", scopeId: orderId },
        { body, attachments: input.attachments ?? [] },
        { authorRole: "driver", authorUserId: actor.user.id }
      );
      this.tms.addComment(actor, orderId, `Driver chat: ${body}`);
      const result = {
        message: this.toMobileChatMessage(orderId, posted.message, actor.user.id),
        notifications: []
      };
      this.storeReceipt(actor, `chat:${orderId}`, input.idempotencyKey, result);
      return result;
    }
    const message: MobileChatMessage = {
      id: createId("mcm"),
      organizationId: actor.organization.id,
      orderId,
      authorUserId: actor.user.id,
      authorRole: "driver",
      body,
      attachments: [],
      createdAt: nowIso()
    };
    this.chatMessages.set(message.id, message);
    this.tms.addComment(actor, orderId, `Driver chat: ${body}`);
    const notifications = this.notifyLogistics(actor, trip.order, "Сообщение от водителя", `${trip.order.number}: ${body}`);
    this.queuePushForLogistics(actor, trip.order, "Сообщение от водителя", `${trip.order.number}: ${body}`);
    const result = { message: clone(message), notifications };
    this.storeReceipt(actor, `chat:${orderId}`, input.idempotencyKey, result);
    return result;
  }

  listChatMessages(actor: Actor, orderId: string) {
    const profile = this.getDriverProfile(actor);
    this.assertAssignedTrip(actor, profile.driver, orderId);
    return this.chatForOrder(actor, orderId);
  }

  registerPush(actor: Actor, input: MobilePushInput) {
    this.getDriverProfile(actor);
    if (!input.deviceId?.trim()) throw new MobileDriverError("MOBILE_PUSH_DEVICE_REQUIRED", "deviceId is required");
    if (!input.platform) throw new MobileDriverError("MOBILE_PUSH_PLATFORM_REQUIRED", "platform is required");
    if (!["ios", "android", "web"].includes(input.platform)) throw new MobileDriverError("MOBILE_PUSH_PLATFORM_INVALID", "platform must be ios, android or web");
    if (!input.token?.trim()) throw new MobileDriverError("MOBILE_PUSH_TOKEN_REQUIRED", "token is required");
    const existing = [...this.pushSubscriptions.values()].find((subscription) =>
      subscription.organizationId === actor.organization.id &&
      subscription.userId === actor.user.id &&
      subscription.deviceId === input.deviceId
    );
    const at = nowIso();
    if (existing) {
      existing.platform = input.platform;
      existing.token = input.token.trim();
      existing.enabled = true;
      existing.updatedAt = at;
      return clone(existing);
    }
    const subscription: MobilePushSubscription = {
      id: createId("mps"),
      organizationId: actor.organization.id,
      userId: actor.user.id,
      deviceId: input.deviceId.trim(),
      platform: input.platform,
      token: input.token.trim(),
      enabled: true,
      createdAt: at,
      updatedAt: at
    };
    this.pushSubscriptions.set(subscription.id, subscription);
    return clone(subscription);
  }

  listPushNotifications(actor: Actor) {
    this.getDriverProfile(actor);
    return [...this.pushNotifications.values()]
      .filter((notification) => notification.organizationId === actor.organization.id && notification.userId === actor.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listStatusEvents(actor: Actor, orderId: string) {
    const profile = this.getDriverProfile(actor);
    this.assertAssignedTrip(actor, profile.driver, orderId);
    return this.statusEventsForOrder(actor, orderId);
  }

  private assignedOrders(actor: Actor, driver: Driver): Order[] {
    return this.tms.listOrders(actor).filter((order) => this.tms.listAssignments(actor, order.id).some((assignment) => assignment.driverId === driver.id));
  }

  private assertAssignedTrip(actor: Actor, driver: Driver, orderId: string) {
    const details = this.tms.getOrder(actor, orderId);
    if (!details) throw new MobileDriverError("ORDER_NOT_FOUND", "Order not found", 404);
    if (!details.assignments.some((assignment) => assignment.driverId === driver.id)) {
      throw new MobileDriverError("MOBILE_ORDER_NOT_ASSIGNED", "Order is not assigned to this driver", 403);
    }
    return details;
  }

  private buildSummary(actor: Actor, driver: Driver, order: Order): MobileTripSummary {
    const details = this.tms.getOrder(actor, order.id);
    if (!details) throw new MobileDriverError("ORDER_NOT_FOUND", "Order not found", 404);
    const assignment = this.pickDriverAssignment(details.assignments, driver.id);
    const vehicle = assignment.vehicleId ? this.masterData.listVehicles(actor, true).find((candidate) => candidate.id === assignment.vehicleId) : undefined;
    const route = this.routing.listOrderRoutes(actor, order.id)[0];
    const nextPoint = this.nextPoint(details.points);
    return {
      order: clone(details.order),
      assignment: clone(assignment),
      driver: clone(driver),
      vehicle: vehicle ? clone(vehicle) : undefined,
      nextPoint: nextPoint ? clone(nextPoint) : undefined,
      route,
      navigationLinks: this.buildNavigationLinks(nextPoint),
      unreadChatCount: this.chatForOrder(actor, order.id).filter((message) => message.authorUserId !== actor.user.id && !message.readAt).length,
      documentPhotoCount: this.photosForOrder(actor, order.id).length
    };
  }

  private buildDetails(actor: Actor, driver: Driver, order: Order): MobileTripDetails {
    const details = this.tms.getOrder(actor, order.id);
    if (!details) throw new MobileDriverError("ORDER_NOT_FOUND", "Order not found", 404);
    const summary = this.buildSummary(actor, driver, details.order);
    return {
      ...summary,
      points: details.points.map(clone),
      assignments: details.assignments.map(clone),
      routeVersions: this.routing.listOrderRoutes(actor, order.id),
      geofences: this.routing.listOrderGeofences(actor, order.id),
      statusEvents: this.statusEventsForOrder(actor, order.id),
      documentPhotos: this.photosForOrder(actor, order.id),
      chatMessages: this.chatForOrder(actor, order.id),
      executionSummary: this.executionControl.getOrderSummary(actor, order.id)
    };
  }

  private pickDriverAssignment(assignments: Array<{ driverId?: string; vehicleId?: string; id: string }>, driverId: string) {
    const assignment = assignments.find((candidate) => candidate.driverId === driverId);
    if (!assignment) throw new MobileDriverError("MOBILE_ORDER_NOT_ASSIGNED", "Order is not assigned to this driver", 403);
    return assignment;
  }

  private pickActiveAssignedOrder(actor: Actor, driver: Driver) {
    return this.assignedOrders(actor, driver).find((order) => !["completed", "cancelled"].includes(order.status));
  }

  private applyStatusAction(actor: Actor, order: Order, action: MobileStatusAction) {
    const toStatus = this.statusForAction(action);
    if (order.status === toStatus) {
      const details = this.tms.getOrder(actor, order.id);
      if (!details) throw new MobileDriverError("ORDER_NOT_FOUND", "Order not found", 404);
      return details;
    }
    try {
      if (action === "start") return this.tms.start(actor, order.id);
      if (action === "complete") return this.tms.complete(actor, order.id);
      return this.tms.changeStatus(actor, order.id, toStatus);
    } catch (error) {
      if (error instanceof TmsError) {
        throw new MobileDriverError(error.code, error.message, error.statusCode, error.details);
      }
      throw error;
    }
  }

  private statusForAction(action: MobileStatusAction): OrderStatus {
    const map: Record<MobileStatusAction, OrderStatus> = {
      start: "in_work",
      arrive_loading: "at_loading",
      loaded: "loaded",
      in_transit: "in_transit",
      arrive_unloading: "at_unloading",
      unloaded: "unloaded",
      complete: "completed"
    };
    return map[action];
  }

  private applyPointSideEffects(actor: Actor, points: OrderPoint[], action: MobileStatusAction, capturedAt: string) {
    const loading = points.find((point) => point.type === "loading");
    const unloading = points.find((point) => point.type === "unloading");
    if (action === "arrive_loading" && loading) {
      this.tms.updatePoint(actor, loading.orderId, loading.id, { status: "arrived_manual", actualArrivalAt: capturedAt });
    }
    if (action === "loaded" && loading) {
      this.tms.updatePoint(actor, loading.orderId, loading.id, { status: "finished", actualDepartureAt: capturedAt });
    }
    if (action === "arrive_unloading" && unloading) {
      this.tms.updatePoint(actor, unloading.orderId, unloading.id, { status: "arrived_manual", actualArrivalAt: capturedAt });
    }
    if (action === "unloaded" && unloading) {
      this.tms.updatePoint(actor, unloading.orderId, unloading.id, { status: "finished", actualDepartureAt: capturedAt });
    }
  }

  private nextPoint(points: OrderPoint[]) {
    return points.find((point) => !point.actualDepartureAt && point.status !== "finished") ?? points.at(-1);
  }

  private buildNavigationLinks(point?: OrderPoint): MobileNavigationLinks {
    if (!point) return {};
    if (typeof point.lat === "number" && typeof point.lon === "number") {
      const destination = `${point.lat},${point.lon}`;
      return {
        yandexNavigator: `yandexnavi://build_route_on_map?lat_to=${point.lat}&lon_to=${point.lon}`,
        googleMaps: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
      };
    }
    const query = encodeURIComponent(point.addressText);
    return {
      googleMaps: `https://www.google.com/maps/search/?api=1&query=${query}`
    };
  }

  private statusEventsForOrder(actor: Actor, orderId: string) {
    return [...this.statusEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  private photosForOrder(actor: Actor, orderId: string): Array<MobileDocumentPhoto & { file?: FileRecord }> {
    const files = new Map(this.core.listFiles(actor).map((file) => [file.id, file]));
    return [...this.documentPhotos.values()]
      .filter((photo) => photo.organizationId === actor.organization.id && photo.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((photo) => ({
        ...clone(photo),
        file: files.get(photo.fileId) ? clone(files.get(photo.fileId) as FileRecord) : undefined
      }));
  }

  private chatForOrder(actor: Actor, orderId: string) {
    if (this.communications) {
      const thread = this.communications.ensureThread(actor, { scopeType: "order", scopeId: orderId });
      return this.communications.listMessages(actor, thread.id).map((message) => this.toMobileChatMessage(orderId, message, actor.user.id));
    }
    return [...this.chatMessages.values()]
      .filter((message) => message.organizationId === actor.organization.id && message.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  private toMobileChatMessage(orderId: string, message: { id: string; threadId: string; organizationId: string; authorUserId?: string; authorRole: string; body: string; attachments: MobileChatMessage["attachments"]; createdAt: string; readByUserIds?: string[] }, currentUserId: string): MobileChatMessage {
    return {
      id: message.id,
      threadId: message.threadId,
      organizationId: message.organizationId,
      orderId,
      authorUserId: message.authorUserId ?? "system",
      authorRole: message.authorRole === "driver" ? "driver" : message.authorRole === "system" ? "system" : "logistician",
      body: message.body,
      attachments: message.attachments ?? [],
      createdAt: message.createdAt,
      readAt: message.readByUserIds?.includes(currentUserId) ? message.createdAt : undefined
    };
  }

  private notifyLogistics(actor: Actor, order: Order, title: string, body: string): NotificationRecord[] {
    const users = this.core.listUsers(actor).filter((user) =>
      user.id === order.responsibleUserId ||
      user.roleCodes.some((role) => ["organization_admin", "logistician", "senior_logistician"].includes(role))
    );
    const byUserId = new Map(users.map((user) => [user.id, user]));
    return [...byUserId.values()].map((user) => this.core.createNotification(actor.organization.id, user.id, "mobile_driver", title, body));
  }

  private queuePushForLogistics(actor: Actor, order: Order, title: string, body: string) {
    const users = this.core.listUsers(actor).filter((user) =>
      user.id === order.responsibleUserId ||
      user.roleCodes.some((role) => ["organization_admin", "logistician", "senior_logistician"].includes(role))
    );
    for (const user of users) {
      const hasSubscription = [...this.pushSubscriptions.values()].some((subscription) =>
        subscription.organizationId === actor.organization.id && subscription.userId === user.id && subscription.enabled
      );
      if (!hasSubscription) continue;
      const notification: MobilePushNotification = {
        id: createId("mpn"),
        organizationId: actor.organization.id,
        userId: user.id,
        title,
        body,
        status: "sent_stub",
        payload: { orderId: order.id, number: order.number },
        createdAt: nowIso()
      };
      this.pushNotifications.set(notification.id, notification);
    }
  }

  private findReceipt<T>(actor: Actor, scope: string, idempotencyKey?: string): T | null {
    const key = idempotencyKey?.trim();
    if (!key) return null;
    const receipt = [...this.mutationReceipts.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.userId === actor.user.id &&
      candidate.scope === scope &&
      candidate.idempotencyKey === key
    );
    return receipt ? clone(receipt.result as T) : null;
  }

  private storeReceipt(actor: Actor, scope: string, idempotencyKey: string | undefined, result: unknown) {
    const key = idempotencyKey?.trim();
    if (!key) return;
    const existing = [...this.mutationReceipts.values()].find((candidate) =>
      candidate.organizationId === actor.organization.id &&
      candidate.userId === actor.user.id &&
      candidate.scope === scope &&
      candidate.idempotencyKey === key
    );
    if (existing) {
      existing.result = clone(result);
      existing.updatedAt = nowIso();
      return;
    }
    const receiptId = createId("mmr");
    this.mutationReceipts.set(receiptId, {
      id: receiptId,
      organizationId: actor.organization.id,
      userId: actor.user.id,
      scope,
      idempotencyKey: key,
      result: clone(result),
      createdAt: nowIso(),
      updatedAt: nowIso()
    });
  }
}

type MobileMutationReceipt = {
  id: string;
  organizationId: string;
  userId: string;
  scope: string;
  idempotencyKey: string;
  result: unknown;
  createdAt: string;
  updatedAt: string;
};

function hasCoordinates(input: MobileLocationInput) {
  return input.lat !== undefined || input.lon !== undefined;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const mobileDriverStore = new MobileDriverStore(
  coreStore,
  masterDataStore,
  tmsStore,
  trackingStore,
  routingStore,
  executionControlStore,
  communicationsStore
);
