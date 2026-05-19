export const orderStatuses = [
  "draft",
  "ready",
  "in_work",
  "at_loading",
  "loaded",
  "in_transit",
  "at_unloading",
  "unloaded",
  "completed",
  "cancelled"
] as const;

export type OrderStatus = typeof orderStatuses[number];

export const terminalOrderStatuses: OrderStatus[] = ["completed", "cancelled"];

export const roleCodes = [
  "system_admin",
  "organization_admin",
  "logistician",
  "senior_logistician",
  "driver",
  "accountant",
  "manager",
  "integration_user",
  "support"
] as const;

export type RoleCode = typeof roleCodes[number];

export const corePermissions = [
  "admin_platform.read",
  "admin_platform.manage",
  "organizations.read",
  "organizations.update",
  "users.read",
  "users.create",
  "users.update",
  "users.disable",
  "roles.manage",
  "audit.read",
  "files.read",
  "files.upload",
  "notifications.read",
  "notifications.manage",
  "communications.read",
  "communications.manage",
  "feature_flags.read",
  "feature_flags.manage",
  "start.read",
  "start.manage",
  "fuel.read",
  "fuel.manage",
  "fuel.plan",
  "fuel.cards",
  "fuel.reports",
  "master_data.read",
  "master_data.manage",
  "master_data.import",
  "master_data.export",
  "orders.read",
  "orders.create",
  "orders.update",
  "orders.assign",
  "orders.change_status",
  "routes.read",
  "routes.calculate",
  "routes.manage",
  "tracking.read",
  "tracking.ingest",
  "tracking.manage",
  "execution.read",
  "execution.manage",
  "planning.read",
  "planning.manage",
  "planning.recommend",
  "fms.read",
  "fms.manage",
  "fms.release",
  "fms.request",
  "fms.evidence",
  "loads.read",
  "loads.manage",
  "loads.auctions",
  "loads.forwarding",
  "mobile_driver.read",
  "mobile_driver.status",
  "mobile_driver.location",
  "mobile_driver.documents",
  "mobile_driver.chat",
  "mobile_driver.push",
  "mobile_logist.read",
  "mobile_logist.incidents",
  "mobile_logist.chat",
  "mobile_logist.push",
  "mobile_manager.read",
  "mobile_manager.push",
  "documents.read",
  "documents.generate",
  "documents.manage",
  "documents.send",
  "documents.certificates",
  "documents.sign",
  "documents.etrn",
  "finance.read",
  "finance.manage_prices",
  "finance.manage_expenses",
  "finance.manage_payments",
  "finance.export",
  "reports.read",
  "integrations.manage",
  "support.read"
] as const;

export type CorePermission = typeof corePermissions[number];

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  const allowed: Record<OrderStatus, OrderStatus[]> = {
    draft: ["ready", "cancelled"],
    ready: ["draft", "in_work", "cancelled"],
    in_work: ["at_loading", "cancelled"],
    at_loading: ["loaded", "cancelled"],
    loaded: ["in_transit", "cancelled"],
    in_transit: ["at_unloading", "cancelled"],
    at_unloading: ["unloaded", "cancelled"],
    unloaded: ["completed"],
    completed: [],
    cancelled: []
  };

  return allowed[from].includes(to);
}
