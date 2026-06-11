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

export const fixedRoleCodes = [
  "system_admin",
  "organization_admin",
  "executive",
  "director",
  "executive_director",
  "logistician",
  "senior_logistician",
  "driver",
  "accountant",
  "accounting_assistant",
  "finance_assistant",
  "manager",
  "mechanic",
  "fleet_mechanic",
  "integration_user",
  "support"
] as const;

export const roleCodes = fixedRoleCodes;

export type FixedRoleCode = typeof fixedRoleCodes[number];
export type RoleCode = FixedRoleCode | (string & {});

export function isFixedRoleCode(value: string): value is FixedRoleCode {
  return (fixedRoleCodes as readonly string[]).includes(value);
}

export const fixedRoleLabels: Record<FixedRoleCode, string> = {
  system_admin: "Системный администратор",
  organization_admin: "Руководитель",
  executive: "Executive",
  director: "Директор",
  executive_director: "Executive / Director",
  logistician: "Логист",
  senior_logistician: "Старший логист",
  driver: "Водитель",
  accountant: "Бухгалтер",
  accounting_assistant: "Помощник бухгалтера",
  finance_assistant: "Финансовый ассистент",
  manager: "Менеджер",
  mechanic: "Механик",
  fleet_mechanic: "Механик автопарка",
  integration_user: "Интеграционный доступ",
  support: "Поддержка"
};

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
  "crm.read",
  "crm.manage",
  "crm.reports",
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

export type PermissionBlock = {
  key: string;
  label: string;
  description?: string;
  viewPermissions: readonly CorePermission[];
  managePermissions: readonly CorePermission[];
};

export const permissionBlockCatalog = [
  {
    key: "admin_platform",
    label: "Администрирование",
    viewPermissions: ["admin_platform.read"],
    managePermissions: ["admin_platform.manage"]
  },
  {
    key: "organizations",
    label: "Компания",
    viewPermissions: ["organizations.read"],
    managePermissions: ["organizations.update"]
  },
  {
    key: "users",
    label: "Сотрудники",
    viewPermissions: ["users.read"],
    managePermissions: ["users.create", "users.update", "users.disable"]
  },
  {
    key: "roles",
    label: "Должности и доступы",
    viewPermissions: [],
    managePermissions: ["roles.manage"]
  },
  {
    key: "audit",
    label: "Журнал действий",
    viewPermissions: ["audit.read"],
    managePermissions: []
  },
  {
    key: "files",
    label: "Файлы",
    viewPermissions: ["files.read"],
    managePermissions: ["files.upload"]
  },
  {
    key: "notifications",
    label: "Уведомления",
    viewPermissions: ["notifications.read"],
    managePermissions: ["notifications.manage"]
  },
  {
    key: "communications",
    label: "Коммуникации",
    viewPermissions: ["communications.read"],
    managePermissions: ["communications.manage"]
  },
  {
    key: "crm",
    label: "CRM и коммерческий офис",
    viewPermissions: ["crm.read", "crm.reports"],
    managePermissions: ["crm.manage"]
  },
  {
    key: "feature_flags",
    label: "Функции",
    viewPermissions: ["feature_flags.read"],
    managePermissions: ["feature_flags.manage"]
  },
  {
    key: "start",
    label: "Старт",
    viewPermissions: ["start.read"],
    managePermissions: ["start.manage"]
  },
  {
    key: "fuel",
    label: "Топливо",
    viewPermissions: ["fuel.read", "fuel.reports"],
    managePermissions: ["fuel.manage", "fuel.plan", "fuel.cards"]
  },
  {
    key: "master_data",
    label: "Справочники",
    viewPermissions: ["master_data.read", "master_data.export"],
    managePermissions: ["master_data.manage", "master_data.import"]
  },
  {
    key: "orders",
    label: "Заявки",
    viewPermissions: ["orders.read"],
    managePermissions: ["orders.create", "orders.update", "orders.assign", "orders.change_status"]
  },
  {
    key: "routes",
    label: "Маршруты",
    viewPermissions: ["routes.read"],
    managePermissions: ["routes.calculate", "routes.manage"]
  },
  {
    key: "tracking",
    label: "Трекинг",
    viewPermissions: ["tracking.read"],
    managePermissions: ["tracking.ingest", "tracking.manage"]
  },
  {
    key: "execution",
    label: "Исполнение",
    viewPermissions: ["execution.read"],
    managePermissions: ["execution.manage"]
  },
  {
    key: "planning",
    label: "Планирование",
    viewPermissions: ["planning.read"],
    managePermissions: ["planning.manage", "planning.recommend"]
  },
  {
    key: "fms",
    label: "Автопарк",
    viewPermissions: ["fms.read"],
    managePermissions: ["fms.manage", "fms.release", "fms.request", "fms.evidence"]
  },
  {
    key: "loads",
    label: "Грузы",
    viewPermissions: ["loads.read"],
    managePermissions: ["loads.manage", "loads.auctions", "loads.forwarding"]
  },
  {
    key: "mobile_driver",
    label: "Мобильное приложение водителя",
    viewPermissions: ["mobile_driver.read"],
    managePermissions: ["mobile_driver.status", "mobile_driver.location", "mobile_driver.documents", "mobile_driver.chat", "mobile_driver.push"]
  },
  {
    key: "mobile_logist",
    label: "Мобильное приложение логиста",
    viewPermissions: ["mobile_logist.read"],
    managePermissions: ["mobile_logist.incidents", "mobile_logist.chat", "mobile_logist.push"]
  },
  {
    key: "mobile_manager",
    label: "Мобильное приложение руководителя",
    viewPermissions: ["mobile_manager.read"],
    managePermissions: ["mobile_manager.push"]
  },
  {
    key: "documents",
    label: "Документы",
    viewPermissions: ["documents.read"],
    managePermissions: ["documents.generate", "documents.manage", "documents.send", "documents.certificates", "documents.sign", "documents.etrn"]
  },
  {
    key: "finance",
    label: "Финансы",
    viewPermissions: ["finance.read", "finance.export"],
    managePermissions: ["finance.manage_prices", "finance.manage_expenses", "finance.manage_payments"]
  },
  {
    key: "reports",
    label: "Отчёты",
    viewPermissions: ["reports.read"],
    managePermissions: []
  },
  {
    key: "integrations",
    label: "Интеграции",
    viewPermissions: [],
    managePermissions: ["integrations.manage"]
  },
  {
    key: "support",
    label: "Поддержка",
    viewPermissions: ["support.read"],
    managePermissions: []
  }
] as const satisfies readonly PermissionBlock[];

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
