import type { CommunicationDelivery, CommunicationMessage, CommunicationTask } from "../communications/types.ts";
import type { NotificationRecord, Organization, PublicUser } from "../core/types.ts";
import type { EtaSnapshot, ExecutionIncident } from "../execution-control/types.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import type { Order } from "../tms/types.ts";

export type MobileLogistLoginInput = {
  email?: string;
  password?: string;
  deviceId?: string;
  deviceLabel?: string;
};

export type MobileLogistLoginResult = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: PublicUser;
  organization: Organization;
  permissions: string[];
  clientType: "mobile_logist";
  deviceId: string;
};

export type MobileLogistOrderContext = {
  order: Order;
  driver?: Driver;
  vehicle?: Vehicle;
  latestEta?: EtaSnapshot;
  openIncidents: ExecutionIncident[];
  unreadChatCount: number;
  openTaskCount: number;
};

export type MobileLogistIncidentCard = {
  incident: ExecutionIncident;
  order?: Order;
  driver?: Driver;
  vehicle?: Vehicle;
  latestEta?: EtaSnapshot;
  unreadChatCount: number;
  openTaskCount: number;
};

export type MobileLogistWorkspace = {
  generatedAt: string;
  unreadInboxCount: number;
  unreadNotificationCount: number;
  incidents: MobileLogistIncidentCard[];
  riskTrips: MobileLogistOrderContext[];
  openTasks: CommunicationTask[];
  inbox: CommunicationDelivery[];
  notifications: NotificationRecord[];
};

export type MobileLogistChatScopeInput = {
  orderId?: string;
  driverId?: string;
};

export type MobileLogistChatInput = MobileLogistChatScopeInput & {
  body?: string;
};

export type MobileLogistChatResponse = {
  scopeType: "order" | "driver";
  scopeId: string;
  messages: CommunicationMessage[];
};

