import type { OrderStatus } from "../../../../packages/shared/src/contracts.ts";
import type { CommunicationMessageAttachment, CommunicationMessageAttachmentInput } from "../communications/types.ts";
import type { FileRecord, NotificationRecord, PublicUser } from "../core/types.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import type { Order, OrderAssignment, OrderPoint } from "../tms/types.ts";
import type { TelemetryPoint } from "../tracking/types.ts";
import type { OrderPointGeofence, RouteVersion } from "../routing/types.ts";
import type { ExecutionEvent, ExecutionIncident, EtaSnapshot } from "../execution-control/types.ts";

export type MobileStatusAction =
  | "start"
  | "arrive_loading"
  | "loaded"
  | "in_transit"
  | "arrive_unloading"
  | "unloaded"
  | "complete";

export type MobileStatusEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  driverId: string;
  userId: string;
  action: MobileStatusAction;
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  telemetryPointId?: string;
  deviceId?: string;
  lat?: number;
  lon?: number;
  capturedAt?: string;
  createdAt: string;
};

export type MobileDocumentPhoto = {
  id: string;
  organizationId: string;
  orderId: string;
  orderPointId?: string;
  driverId: string;
  uploadedByUserId: string;
  fileId: string;
  filename: string;
  contentType: string;
  byteSize: number;
  documentType: string;
  capturedAt?: string;
  comment?: string;
  createdAt: string;
};

export type MobileChatMessage = {
  id: string;
  organizationId: string;
  orderId: string;
  threadId?: string;
  authorUserId: string;
  authorRole: "driver" | "logistician" | "system";
  body: string;
  attachments: CommunicationMessageAttachment[];
  createdAt: string;
  readAt?: string;
};

export type MobilePushSubscription = {
  id: string;
  organizationId: string;
  userId: string;
  deviceId: string;
  platform: "ios" | "android" | "web";
  token: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MobilePushNotification = {
  id: string;
  organizationId: string;
  userId: string;
  title: string;
  body: string;
  status: "queued" | "sent_stub";
  payload: Record<string, unknown>;
  createdAt: string;
};

export type MobileNavigationLinks = {
  yandexNavigator?: string;
  googleMaps?: string;
};

export type MobileDriverProfile = {
  user: PublicUser;
  driver: Driver;
};

export type MobileTripSummary = {
  order: Order;
  assignment: OrderAssignment;
  driver: Driver;
  vehicle?: Vehicle;
  nextPoint?: OrderPoint;
  route?: RouteVersion;
  navigationLinks: MobileNavigationLinks;
  unreadChatCount: number;
  documentPhotoCount: number;
};

export type MobileTripDetails = MobileTripSummary & {
  points: OrderPoint[];
  assignments: OrderAssignment[];
  routeVersions: RouteVersion[];
  geofences: OrderPointGeofence[];
  statusEvents: MobileStatusEvent[];
  documentPhotos: Array<MobileDocumentPhoto & { file?: FileRecord }>;
  chatMessages: MobileChatMessage[];
  executionSummary: {
    openIncidents: ExecutionIncident[];
    latestEta?: EtaSnapshot;
    events: ExecutionEvent[];
  };
};

export type MobileLoginResult = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: PublicUser;
  organization: {
    id: string;
    name: string;
    status: string;
    timezone: string;
    createdAt: string;
    updatedAt: string;
  };
  permissions: string[];
  driver: Driver;
  clientType: "mobile_driver";
  deviceId: string;
};

export type MobileLocationInput = {
  orderId?: string;
  vehicleId?: string;
  deviceId?: string;
  idempotencyKey?: string;
  lat?: number;
  lon?: number;
  speedKmh?: number;
  heading?: number;
  accuracyM?: number;
  capturedAt?: string;
  dedupeKey?: string;
};

export type MobileStatusInput = MobileLocationInput & {
  action?: MobileStatusAction;
  comment?: string;
};

export type MobileDocumentPhotoInput = {
  orderPointId?: string;
  idempotencyKey?: string;
  filename?: string;
  contentType?: string;
  byteSize?: number;
  base64?: string;
  documentType?: string;
  capturedAt?: string;
  comment?: string;
};

export type MobileChatInput = {
  idempotencyKey?: string;
  body?: string;
  attachments?: CommunicationMessageAttachmentInput[];
};

export type MobilePushInput = {
  deviceId?: string;
  platform?: MobilePushSubscription["platform"];
  token?: string;
};

export type MobileLoginInput = {
  email?: string;
  password?: string;
  deviceId?: string;
  deviceLabel?: string;
};

export type MobileStatusResult = {
  statusEvent: MobileStatusEvent;
  trip: MobileTripDetails;
  telemetryPoint?: TelemetryPoint;
  notifications: NotificationRecord[];
};
