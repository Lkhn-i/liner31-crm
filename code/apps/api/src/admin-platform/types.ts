import type { CorePermission } from "../../../../packages/shared/src/contracts.ts";

export const billingEditions = ["school", "growth", "pro", "enterprise"] as const;
export type BillingEdition = typeof billingEditions[number];

export const licenseStatuses = ["trial", "active", "grace", "expired", "suspended"] as const;
export type LicenseStatus = typeof licenseStatuses[number];

export const adminModuleKeys = [
  "start",
  "orders",
  "routing",
  "tracking",
  "execution",
  "planning",
  "fms",
  "loads",
  "communications",
  "mobile_driver",
  "documents",
  "finance",
  "reports",
  "integrations",
  "fuel"
] as const;
export type AdminModuleKey = typeof adminModuleKeys[number];

export type AdminModuleDefinition = {
  key: AdminModuleKey;
  label: string;
  description: string;
  minimumEdition: BillingEdition;
  earlyAccessFlagKey?: string;
};

export type OrganizationFeatureModule = {
  id: string;
  organizationId: string;
  key: AdminModuleKey;
  label: string;
  description: string;
  enabled: boolean;
  minimumEdition: BillingEdition;
  earlyAccessFlagKey?: string;
  updatedAt: string;
};

export const dynamicFieldEntities = ["order", "cargo", "order_point", "bid"] as const;
export type DynamicFieldEntity = typeof dynamicFieldEntities[number];

export type DynamicFieldDefinition = {
  fieldKey: string;
  label: string;
  configurableVisibility?: boolean;
  configurableRequired?: boolean;
};

export type DynamicFieldSchema = {
  id: string;
  organizationId: string;
  entityType: DynamicFieldEntity;
  fieldKey: string;
  label: string;
  visible: boolean;
  required: boolean;
  helpText?: string;
  updatedAt: string;
};

export type ServiceUser = {
  id: string;
  organizationId: string;
  userId: string;
  systemId?: string;
  name: string;
  email: string;
  status: "active" | "disabled";
  scopes: string[];
  createdAt: string;
  updatedAt: string;
  lastRotatedAt: string;
};

export type PlatformBillingAccount = {
  id: string;
  organizationId: string;
  edition: BillingEdition;
  licenseStatus: LicenseStatus;
  licenseFrom: string;
  licenseTo: string;
  seatsIncluded: number;
  autoRenew: boolean;
  comment?: string;
  updatedAt: string;
};

export type PlatformBillingDocument = {
  id: string;
  organizationId: string;
  number: string;
  kind: "invoice" | "adjustment";
  status: "issued" | "partially_paid" | "paid" | "void";
  amount: number;
  currency: string;
  periodFrom: string;
  periodTo: string;
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type PlatformBillingPayment = {
  id: string;
  organizationId: string;
  documentId?: string;
  amount: number;
  currency: string;
  method: "bank" | "card" | "cash";
  receivedAt: string;
  createdAt: string;
};

export type PlatformBillingWriteOff = {
  id: string;
  organizationId: string;
  documentId?: string;
  amount: number;
  currency: string;
  reason: string;
  createdAt: string;
};

export type AdminCatalogItem = {
  id: string;
  code?: string;
  title: string;
  subtitle?: string;
};

export type AdminPlatformWorkspace = {
  modules: OrganizationFeatureModule[];
  fieldSchemas: DynamicFieldSchema[];
  serviceUsers: ServiceUser[];
  billingAccount: PlatformBillingAccount;
  billingDocuments: PlatformBillingDocument[];
  billingPayments: PlatformBillingPayment[];
  billingWriteOffs: PlatformBillingWriteOff[];
  billingSummary: {
    outstandingAmount: number;
    paidAmount: number;
    writtenOffAmount: number;
  };
  moduleCatalog: AdminModuleDefinition[];
  fieldCatalog: Record<DynamicFieldEntity, DynamicFieldDefinition[]>;
  catalog: {
    routeTemplates: AdminCatalogItem[];
    documentTemplates: AdminCatalogItem[];
    integrationSystems: AdminCatalogItem[];
    classifications: AdminCatalogItem[];
  };
};

export type PermissionGuardDecision = {
  ok: boolean;
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
  statusCode?: number;
};

export type ServiceUserInput = {
  name?: string;
  email?: string;
  systemId?: string;
  scopes?: string[];
};

export type UpdateModuleInput = {
  enabled?: boolean;
  minimumEdition?: BillingEdition;
  earlyAccessEnabled?: boolean;
};

export type UpdateFieldSchemaInput = {
  visible?: boolean;
  required?: boolean;
  helpText?: string;
};

export type UpdateBillingAccountInput = {
  edition?: BillingEdition;
  licenseStatus?: LicenseStatus;
  licenseFrom?: string;
  licenseTo?: string;
  seatsIncluded?: number;
  autoRenew?: boolean;
  comment?: string;
};

export type CreateBillingDocumentInput = {
  kind?: PlatformBillingDocument["kind"];
  amount?: number;
  currency?: string;
  periodFrom?: string;
  periodTo?: string;
  dueAt?: string;
};

export type CreateBillingPaymentInput = {
  documentId?: string;
  amount?: number;
  currency?: string;
  method?: PlatformBillingPayment["method"];
  receivedAt?: string;
};

export type CreateBillingWriteOffInput = {
  documentId?: string;
  amount?: number;
  currency?: string;
  reason?: string;
};

export const moduleDefinitions: AdminModuleDefinition[] = [
  { key: "start", label: "Быстрый старт", description: "Первичная настройка компании и первая заявка", minimumEdition: "school" },
  { key: "orders", label: "Заявки", description: "Жизненный цикл рейсов и назначения транспорта", minimumEdition: "school" },
  { key: "routing", label: "Маршруты", description: "Адреса, маршруты и маршрутные шаблоны", minimumEdition: "school" },
  { key: "tracking", label: "Мониторинг", description: "Координаты машин и диагностика подключений", minimumEdition: "school" },
  { key: "execution", label: "Контроль рейсов", description: "ETA, инциденты и события по маршруту", minimumEdition: "school" },
  { key: "planning", label: "Планирование", description: "Доска доступности и рекомендации по технике", minimumEdition: "school" },
  { key: "fms", label: "Эксплуатация", description: "ТО, сервисные работы, передачи смен и готовность техники", minimumEdition: "school" },
  { key: "loads", label: "Загрузки", description: "Внешние заявки, аукционы и подбор наемного транспорта", minimumEdition: "school" },
  { key: "communications", label: "Чаты и уведомления", description: "Входящие, задачи и переписка по заявкам", minimumEdition: "school" },
  { key: "mobile_driver", label: "Кабинет водителя", description: "Мобильный рабочий путь водителя", minimumEdition: "school" },
  { key: "documents", label: "Документы", description: "Шаблоны, ЭДО, ЭТрН и оригиналы", minimumEdition: "school" },
  { key: "finance", label: "Финансы", description: "Ставки, счета, оплаты и дебиторка по рейсам", minimumEdition: "school" },
  { key: "reports", label: "Отчеты", description: "Управленческая аналитика и выгрузки", minimumEdition: "school" },
  {
    key: "integrations",
    label: "Интеграции",
    description: "Обмен с внешними системами и сопоставление данных",
    minimumEdition: "pro",
    earlyAccessFlagKey: "admin.early_access.integrations"
  },
  {
    key: "fuel",
    label: "Топливо",
    description: "Топливные карты, планы и заправки",
    minimumEdition: "growth",
    earlyAccessFlagKey: "admin.early_access.fuel"
  }
];

export const dynamicFieldCatalog: Record<DynamicFieldEntity, DynamicFieldDefinition[]> = {
  order: [
    { fieldKey: "number", label: "Номер заявки" },
    { fieldKey: "customerId", label: "Контрагент" },
    { fieldKey: "responsibleUserId", label: "Ответственный" },
    { fieldKey: "plannedStartAt", label: "План старт" },
    { fieldKey: "plannedEndAt", label: "План завершения" },
    { fieldKey: "priceAmount", label: "Стоимость" },
    { fieldKey: "priceCurrency", label: "Валюта" }
  ],
  cargo: [
    { fieldKey: "name", label: "Груз" },
    { fieldKey: "weightKg", label: "Вес, кг" },
    { fieldKey: "volumeM3", label: "Объем, м3" },
    { fieldKey: "places", label: "Места" },
    { fieldKey: "temperatureMode", label: "Температурный режим" },
    { fieldKey: "hazardClass", label: "Класс опасности" }
  ],
  order_point: [
    { fieldKey: "type", label: "Тип точки", configurableVisibility: false, configurableRequired: false },
    { fieldKey: "addressText", label: "Адрес" },
    { fieldKey: "plannedArrivalFrom", label: "План окно с" },
    { fieldKey: "plannedArrivalTo", label: "План окно по" },
    { fieldKey: "contactName", label: "Контакт" },
    { fieldKey: "contactPhone", label: "Телефон контакта" }
  ],
  bid: [
    { fieldKey: "carrierId", label: "Перевозчик" },
    { fieldKey: "priceAmount", label: "Ставка" },
    { fieldKey: "comment", label: "Комментарий" }
  ]
};

export const modulePermissionMap: Partial<Record<CorePermission, AdminModuleKey>> = {
  "start.read": "start",
  "start.manage": "start",
  "orders.read": "orders",
  "orders.create": "orders",
  "orders.update": "orders",
  "orders.assign": "orders",
  "orders.change_status": "orders",
  "routes.read": "routing",
  "routes.calculate": "routing",
  "routes.manage": "routing",
  "tracking.read": "tracking",
  "tracking.ingest": "tracking",
  "tracking.manage": "tracking",
  "execution.read": "execution",
  "execution.manage": "execution",
  "planning.read": "planning",
  "planning.manage": "planning",
  "planning.recommend": "planning",
  "fms.read": "fms",
  "fms.manage": "fms",
  "fms.release": "fms",
  "fms.request": "fms",
  "fms.evidence": "fms",
  "loads.read": "loads",
  "loads.manage": "loads",
  "loads.auctions": "loads",
  "loads.forwarding": "loads",
  "communications.read": "communications",
  "communications.manage": "communications",
  "mobile_driver.read": "mobile_driver",
  "mobile_driver.status": "mobile_driver",
  "mobile_driver.location": "mobile_driver",
  "mobile_driver.documents": "mobile_driver",
  "mobile_driver.chat": "mobile_driver",
  "mobile_driver.push": "mobile_driver",
  "documents.read": "documents",
  "documents.generate": "documents",
  "documents.manage": "documents",
  "documents.send": "documents",
  "documents.certificates": "documents",
  "documents.sign": "documents",
  "documents.etrn": "documents",
  "finance.read": "finance",
  "finance.manage_prices": "finance",
  "finance.manage_expenses": "finance",
  "finance.manage_payments": "finance",
  "finance.export": "finance",
  "reports.read": "reports",
  "integrations.manage": "integrations",
  "fuel.read": "fuel",
  "fuel.manage": "fuel",
  "fuel.plan": "fuel",
  "fuel.cards": "fuel",
  "fuel.reports": "fuel"
};
