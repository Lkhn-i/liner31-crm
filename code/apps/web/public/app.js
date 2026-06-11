import { createRegistryConfigs, monitoringProviderCatalog, reportPathMap, roleCatalog, storageKeys } from "./app-catalogs.js";
import { cleanOperationalText, displayLabel, escapeAttribute, escapeHtml, formatEventAction, renderStatusBadge, statusTone } from "./app-display.js";
import { createEmptyAdminPlatformState, createEmptyCommercialOfficeState, createEmptyFmsState, createEmptyIntegrationsState, createEmptyLoadsState, createEmptyOrderWorkspace, createEmptyStartState, createEmptySupportState, normalizeAdminPlatformState, normalizeCommercialOfficeState, normalizeFmsState, normalizeStartState, normalizeSupportState } from "./app-state.js";
import { buildQuery, compactObject, compactText, formatDateTime, formatMoney, parseCsvList, readConfiguredForm, toDateInputValue, toDateTimeLocal, toDateValue, toIsoValue, toNumber } from "./app-utils.js";
import { createSessionClient } from "./session-client.js";

const registryConfigs = createRegistryConfigs({
  escapeHtml,
  compactText,
  renderStatusBadge,
  statusTone
});

const defaultMapConfig = Object.freeze({
  provider: "",
  enabled: false,
  apiKey: "",
  lang: "ru_RU",
  scriptUrl: "https://api-maps.yandex.ru/v3/",
  csp: true
});

const monitoringMapRuntime = {
  scriptKey: "",
  scriptPromise: null,
  map: null,
  container: null,
  markers: [],
  requestId: 0
};

const organizationAssignableRoleCodes = new Set([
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
  "support"
]);
const managerAssignableRoleCodes = new Set([
  "logistician",
  "senior_logistician",
  "driver",
  "accountant",
  "accounting_assistant",
  "finance_assistant",
  "manager",
  "mechanic",
  "fleet_mechanic"
]);
const fixedRoleDisplayOrder = Object.keys(roleCatalog);
const permissionActionLabels = {
  read: "Просмотр",
  manage: "Управление",
  create: "Создание",
  update: "Изменение",
  delete: "Удаление",
  export: "Экспорт",
  disable: "Отключение",
  invite: "Приглашение",
  approve: "Согласование",
  archive: "Архив",
  configure: "Настройка",
  run: "Запуск",
  test: "Проверка",
  connect: "Подключение",
  assign: "Назначение",
  close: "Закрытие",
  sign: "Подписание",
  send: "Отправка",
  generate: "Генерация",
  write: "Изменение",
  revoke: "Отзыв",
  upload: "Загрузка",
  download: "Выгрузка"
};

const sectionAccessRules = {
  access: [],
  start: ["start.read"],
  overview: ["orders.read", "reports.read", "finance.read", "fms.read", "support.read", "users.read", "planning.read", "crm.read"],
  crm: ["crm.read"],
  monitoring: ["tracking.read"],
  directories: ["master_data.read"],
  planning: ["planning.read"],
  fms: ["fms.read"],
  orders: ["orders.read"],
  loads: ["loads.read"],
  reports: ["reports.read"],
  integrations: ["integrations.manage"],
  communications: ["communications.read"],
  team: ["users.read"],
  admin: ["admin_platform.read"],
  support: ["support.read"],
  activity: ["audit.read", "support.read"]
};

const utilityAccessRules = {
  "#start": sectionAccessRules.start,
  "#crm": sectionAccessRules.crm,
  "#monitoring": sectionAccessRules.monitoring,
  "#communications": sectionAccessRules.communications,
  "#support": sectionAccessRules.support
};

const roleWorkspaceProfiles = {
  organization_admin: {
    key: "organization_admin",
    label: "Администратор организации",
    heading: "Контур управления компанией",
    description: "Команда, доступы, справочники, интеграции и проблемные очереди в одном рабочем входе.",
    roleCodes: ["organization_admin"],
    fallbackPermissions: ["roles.manage", "users.create", "admin_platform.manage"],
    primarySection: "team",
    filters: ["Команда: активные сотрудники", "Доступы: роли и инвайты", "Контроль: ошибки интеграций"]
  },
  executive_director: {
    key: "executive_director",
    label: "Executive / Director",
    heading: "Директорская панель",
    description: "Маржа, дебиторка, SLA исполнения, парк и управленческие исключения.",
    roleCodes: ["executive", "director", "executive_director"],
    fallbackPermissions: ["reports.read", "finance.read", "users.read"],
    primarySection: "reports",
    filters: ["Период: текущая неделя", "Фокус: просрочки и маржа", "Команда: все ответственные"]
  },
  manager: {
    key: "manager",
    label: "Менеджер",
    heading: "Продажи и клиентские заявки",
    description: "Клиенты, перевозчики, договоренности, pre-order, claims и проблемные рейсы без платформенного администрирования.",
    roleCodes: ["manager"],
    fallbackPermissions: ["crm.manage", "crm.read", "crm.reports"],
    primarySection: "crm",
    filters: ["Pre-order: входящие", "Claims: открытые", "Маржа: ниже цели"]
  },
  senior_logistician: {
    key: "senior_logistician",
    label: "Старший логист",
    heading: "Смена и операционный контроль",
    description: "Планирование, назначения, инциденты, контроль логистов и готовность автопарка.",
    roleCodes: ["senior_logistician"],
    fallbackPermissions: ["planning.manage", "users.read", "orders.assign"],
    primarySection: "planning",
    filters: ["Планирование: горизонт 7 дней", "Заявки: активные", "Инциденты: открытые"]
  },
  logistician: {
    key: "logistician",
    label: "Логист",
    heading: "Рабочая смена логиста",
    description: "Рейсы в работе, назначения транспорта, мониторинг, документы и коммуникационные задачи.",
    roleCodes: ["logistician"],
    fallbackPermissions: ["orders.assign", "tracking.manage"],
    primarySection: "orders",
    filters: ["Заявки: в работе", "Транспорт: доступный", "Задачи: мои и роль логиста"]
  },
  accountant: {
    key: "accountant",
    label: "Бухгалтер",
    heading: "Документы и деньги",
    description: "Счета, оплаты, дебиторка, документы и финансовые отчеты без перехода в технические журналы.",
    roleCodes: ["accountant"],
    fallbackPermissions: ["finance.manage_payments", "finance.manage_expenses"],
    primarySection: "reports",
    filters: ["Дебиторка: просрочено", "Документы: к отправке", "Оплаты: ожидают разнесения"]
  },
  accounting_assistant: {
    key: "accounting_assistant",
    label: "Помощник бухгалтера",
    heading: "Первичная бухгалтерия",
    description: "Очередь документов, сверка счетов и подготовка выгрузок без прав финального проведения оплат.",
    roleCodes: ["accounting_assistant", "finance_assistant"],
    fallbackPermissions: ["finance.read", "documents.read"],
    primarySection: "reports",
    filters: ["Документы: не закрыты", "Счета: к проверке", "Выгрузка: только просмотр"]
  },
  mechanic: {
    key: "mechanic",
    label: "Механик",
    heading: "Эксплуатация и выпуск",
    description: "Готовность ТС, сервисные работы, запросы водителей и решения по выпуску.",
    roleCodes: ["mechanic", "fleet_mechanic"],
    fallbackPermissions: ["fms.read", "fms.evidence"],
    primarySection: "fms",
    filters: ["ТС: заблокированные", "Сервис: в работе", "Выпуск: требует решения"]
  },
  support: {
    key: "support",
    label: "Поддержка",
    heading: "Сопровождение пользователей",
    description: "Предупреждения, сессии, резервные копии, аудит и ошибки обмена в пользовательском виде.",
    roleCodes: ["support"],
    fallbackPermissions: ["support.read"],
    primarySection: "support",
    filters: ["Алерты: открытые", "Сессии: активные", "Интеграции: ошибки"]
  }
};

const roleWorkspaceOrder = [
  "organization_admin",
  "executive_director",
  "manager",
  "senior_logistician",
  "logistician",
  "accountant",
  "accounting_assistant",
  "mechanic",
  "support"
];

const roleWorkspacePermissionFallbackOrder = [
  "support",
  "mechanic",
  "accountant",
  "accounting_assistant",
  "senior_logistician",
  "logistician",
  "manager",
  "executive_director",
  "organization_admin"
];

const defaultTimezone = "Europe/Moscow";

const ui = {
  banner: document.querySelector("#flashBanner"),
  topbarCounters: document.querySelector("#topbarCounters"),
  sidebarSession: document.querySelector("#sidebarSession"),
  loginPanel: document.querySelector("#loginPanel"),
  signupPanel: document.querySelector("#signupPanel"),
  loginForm: document.querySelector("#loginForm"),
  signupForm: document.querySelector("#signupForm"),
  showSignupButton: document.querySelector("#showSignupButton"),
  showLoginButton: document.querySelector("#showLoginButton"),
  signupOrganizationName: document.querySelector("#signupOrganizationName"),
  signupInn: document.querySelector("#signupInn"),
  signupKpp: document.querySelector("#signupKpp"),
  signupOgrn: document.querySelector("#signupOgrn"),
  signupLegalAddress: document.querySelector("#signupLegalAddress"),
  signupOwnerPosition: document.querySelector("#signupOwnerPosition"),
  logoutButton: document.querySelector("#logoutButton"),
  refreshWorkspaceButton: document.querySelector("#refreshWorkspaceButton"),
  sessionSummary: document.querySelector("#sessionSummary"),
  globalSearchInput: document.querySelector("#globalSearchInput"),
  globalSearchResults: document.querySelector("#globalSearchResults"),
  startSummary: document.querySelector("#startSummary"),
  startSteps: document.querySelector("#startSteps"),
  startQuickSetupForm: document.querySelector("#startQuickSetupForm"),
  startFirstOrderForm: document.querySelector("#startFirstOrderForm"),
  startDocumentForm: document.querySelector("#startDocumentForm"),
  startReturnLoadsButton: document.querySelector("#startReturnLoadsButton"),
  startOrderVehicleId: document.querySelector("#startOrderVehicleId"),
  startOrderDriverId: document.querySelector("#startOrderDriverId"),
  startDocumentOrderId: document.querySelector("#startDocumentOrderId"),
  startReturnOrderId: document.querySelector("#startReturnOrderId"),
  startFinanceDashboard: document.querySelector("#startFinanceDashboard"),
  startSavedAddresses: document.querySelector("#startSavedAddresses"),
  startReturnLoads: document.querySelector("#startReturnLoads"),
  roleWorkspace: document.querySelector("#roleWorkspace"),
  overviewMetrics: document.querySelector("#overviewMetrics"),
  overviewRail: document.querySelector("#overviewRail"),
  crmSummary: document.querySelector("#crmSummary"),
  crmState: document.querySelector("#crmState"),
  crmCardManagerId: document.querySelector("#crmCardManagerId"),
  crmInteractionCardId: document.querySelector("#crmInteractionCardId"),
  crmClaimCardId: document.querySelector("#crmClaimCardId"),
  crmClaimOrderId: document.querySelector("#crmClaimOrderId"),
  crmRequestQueue: document.querySelector("#crmRequestQueue"),
  crmProblemQueue: document.querySelector("#crmProblemQueue"),
  crmInteractions: document.querySelector("#crmInteractions"),
  crmClaims: document.querySelector("#crmClaims"),
  crmReports: document.querySelector("#crmReports"),
  monitoringSummary: document.querySelector("#monitoringSummary"),
  monitoringLogistFilter: document.querySelector("#monitoringLogistFilter"),
  monitoringVehicleFilter: document.querySelector("#monitoringVehicleFilter"),
  monitoringVehicleTypeFilter: document.querySelector("#monitoringVehicleTypeFilter"),
  monitoringTrailerTypeFilter: document.querySelector("#monitoringTrailerTypeFilter"),
  monitoringOnlyMine: document.querySelector("#monitoringOnlyMine"),
  monitoringRoadDrying: document.querySelector("#monitoringRoadDrying"),
  monitoringProviderForm: document.querySelector("#monitoringProviderForm"),
  monitoringProvider: document.querySelector("#monitoringProvider"),
  monitoringProviderHint: document.querySelector("#monitoringProviderHint"),
  monitoringProviderAuthType: document.querySelector("#monitoringProviderAuthType"),
  monitoringProviderUrl: document.querySelector("#monitoringProviderUrl"),
  monitoringProviderUsername: document.querySelector("#monitoringProviderUsername"),
  monitoringProviderPassword: document.querySelector("#monitoringProviderPassword"),
  monitoringProviderToken: document.querySelector("#monitoringProviderToken"),
  monitoringProviderUrlRow: document.querySelector("#monitoringProviderUrlRow"),
  monitoringProviderAuthTypeRow: document.querySelector("#monitoringProviderAuthTypeRow"),
  monitoringProviderUsernameRow: document.querySelector("#monitoringProviderUsernameRow"),
  monitoringProviderPasswordRow: document.querySelector("#monitoringProviderPasswordRow"),
  monitoringProviderTokenRow: document.querySelector("#monitoringProviderTokenRow"),
  monitoringMapCanvas: document.querySelector("#monitoringMapCanvas"),
  monitoringMapToolbar: document.querySelector("#monitoringMapToolbar"),
  monitoringMapStage: document.querySelector("#monitoringMapStage"),
  monitoringMapCaption: document.querySelector("#monitoringMapCaption"),
  monitoringSelectedVehicle: document.querySelector("#monitoringSelectedVehicle"),
  monitoringConnections: document.querySelector("#monitoringConnections"),
  monitoringDiagnostics: document.querySelector("#monitoringDiagnostics"),
  organizationForm: document.querySelector("#organizationForm"),
  organizationName: document.querySelector("#organizationName"),
  organizationTimezone: document.querySelector("#organizationTimezone"),
  userForm: document.querySelector("#userForm"),
  userRole: document.querySelector("#userRole"),
  generateUserPasswordButton: document.querySelector("#generateUserPasswordButton"),
  inviteForm: document.querySelector("#inviteForm"),
  inviteRole: document.querySelector("#inviteRole"),
  rolesList: document.querySelector("#rolesList"),
  customRolesList: document.querySelector("#customRolesList"),
  roleEditorCard: document.querySelector("#roleEditorCard"),
  roleForm: document.querySelector("#roleForm"),
  roleName: document.querySelector("#roleName"),
  roleDescription: document.querySelector("#roleDescription"),
  rolePermissionMatrix: document.querySelector("#rolePermissionMatrix"),
  roleEditorMeta: document.querySelector("#roleEditorMeta"),
  roleSubmitButton: document.querySelector("#roleSubmitButton"),
  roleResetButton: document.querySelector("#roleResetButton"),
  roleArchiveButton: document.querySelector("#roleArchiveButton"),
  usersList: document.querySelector("#usersList"),
  issuedCredentialsList: document.querySelector("#issuedCredentialsList"),
  invitationsList: document.querySelector("#invitationsList"),
  featureFlagsList: document.querySelector("#featureFlagsList"),
  adminModuleForm: document.querySelector("#adminModuleForm"),
  adminModuleKey: document.querySelector("#adminModuleKey"),
  adminModuleEdition: document.querySelector("#adminModuleEdition"),
  adminModuleEnabled: document.querySelector("#adminModuleEnabled"),
  adminModuleEarlyAccess: document.querySelector("#adminModuleEarlyAccess"),
  adminModulesSummary: document.querySelector("#adminModulesSummary"),
  adminModulesList: document.querySelector("#adminModulesList"),
  adminFieldSchemaForm: document.querySelector("#adminFieldSchemaForm"),
  adminFieldEntity: document.querySelector("#adminFieldEntity"),
  adminFieldKey: document.querySelector("#adminFieldKey"),
  adminFieldVisible: document.querySelector("#adminFieldVisible"),
  adminFieldRequired: document.querySelector("#adminFieldRequired"),
  adminFieldHelpText: document.querySelector("#adminFieldHelpText"),
  adminFieldSchemasList: document.querySelector("#adminFieldSchemasList"),
  adminServiceUserForm: document.querySelector("#adminServiceUserForm"),
  adminServiceUserSystemId: document.querySelector("#adminServiceUserSystemId"),
  adminServiceUserCredentials: document.querySelector("#adminServiceUserCredentials"),
  adminServiceUsersList: document.querySelector("#adminServiceUsersList"),
  adminBillingAccountForm: document.querySelector("#adminBillingAccountForm"),
  adminBillingEdition: document.querySelector("#adminBillingEdition"),
  adminBillingStatus: document.querySelector("#adminBillingStatus"),
  adminBillingFrom: document.querySelector("#adminBillingFrom"),
  adminBillingTo: document.querySelector("#adminBillingTo"),
  adminBillingSeats: document.querySelector("#adminBillingSeats"),
  adminBillingAutoRenew: document.querySelector("#adminBillingAutoRenew"),
  adminBillingComment: document.querySelector("#adminBillingComment"),
  adminBillingSummary: document.querySelector("#adminBillingSummary"),
  adminBillingDocumentForm: document.querySelector("#adminBillingDocumentForm"),
  adminBillingPaymentForm: document.querySelector("#adminBillingPaymentForm"),
  adminBillingWriteOffForm: document.querySelector("#adminBillingWriteOffForm"),
  adminBillingPaymentDocumentId: document.querySelector("#adminBillingPaymentDocumentId"),
  adminBillingWriteOffDocumentId: document.querySelector("#adminBillingWriteOffDocumentId"),
  adminBillingDocumentsList: document.querySelector("#adminBillingDocumentsList"),
  adminCatalogRoutes: document.querySelector("#adminCatalogRoutes"),
  adminCatalogDocuments: document.querySelector("#adminCatalogDocuments"),
  adminCatalogSystems: document.querySelector("#adminCatalogSystems"),
  adminCatalogClassifications: document.querySelector("#adminCatalogClassifications"),
  registryTabs: document.querySelector("#registryTabs"),
  registryForm: document.querySelector("#registryForm"),
  registryFormTitle: document.querySelector("#registryFormTitle"),
  registryFormHint: document.querySelector("#registryFormHint"),
  registryFields: document.querySelector("#registryFields"),
  registrySubmitButton: document.querySelector("#registrySubmitButton"),
  registryResetButton: document.querySelector("#registryResetButton"),
  registryTitle: document.querySelector("#registryTitle"),
  registrySubtitle: document.querySelector("#registrySubtitle"),
  registryTable: document.querySelector("#registryTable"),
  registryCarrierProfileCard: document.querySelector("#registryCarrierProfileCard"),
  registryCarrierProfile: document.querySelector("#registryCarrierProfile"),
  exportRegistryButton: document.querySelector("#exportRegistryButton"),
  planningBoardForm: document.querySelector("#planningBoardForm"),
  planningServiceWindowForm: document.querySelector("#planningServiceWindowForm"),
  planningCommentForm: document.querySelector("#planningCommentForm"),
  planningRecommendationForm: document.querySelector("#planningRecommendationForm"),
  planningEventsButton: document.querySelector("#planningEventsButton"),
  planningFrom: document.querySelector("#planningFrom"),
  planningTo: document.querySelector("#planningTo"),
  planningCity: document.querySelector("#planningCity"),
  planningVehicleId: document.querySelector("#planningVehicleId"),
  planningCommentVehicleId: document.querySelector("#planningCommentVehicleId"),
  planningBoardMeta: document.querySelector("#planningBoardMeta"),
  planningRecommendations: document.querySelector("#planningRecommendations"),
  planningBoardRows: document.querySelector("#planningBoardRows"),
  planningEvents: document.querySelector("#planningEvents"),
  fmsSummary: document.querySelector("#fmsSummary"),
  fmsMaintenancePlanForm: document.querySelector("#fmsMaintenancePlanForm"),
  fmsMaintenanceVehicleId: document.querySelector("#fmsMaintenanceVehicleId"),
  fmsServiceWorkForm: document.querySelector("#fmsServiceWorkForm"),
  fmsServiceVehicleId: document.querySelector("#fmsServiceVehicleId"),
  fmsServicePlanId: document.querySelector("#fmsServicePlanId"),
  fmsInspectionForm: document.querySelector("#fmsInspectionForm"),
  fmsInspectionVehicleId: document.querySelector("#fmsInspectionVehicleId"),
  fmsInspectionServiceWorkId: document.querySelector("#fmsInspectionServiceWorkId"),
  fmsReleaseForm: document.querySelector("#fmsReleaseForm"),
  fmsReleaseVehicleId: document.querySelector("#fmsReleaseVehicleId"),
  fmsReleaseServiceWorkId: document.querySelector("#fmsReleaseServiceWorkId"),
  fmsReadinessTable: document.querySelector("#fmsReadinessTable"),
  fmsServiceWorksList: document.querySelector("#fmsServiceWorksList"),
  fmsMaintenancePlansList: document.querySelector("#fmsMaintenancePlansList"),
  fmsDriverRequestsList: document.querySelector("#fmsDriverRequestsList"),
  fmsInspectionsList: document.querySelector("#fmsInspectionsList"),
  fmsReleaseReadinessList: document.querySelector("#fmsReleaseReadinessList"),
  ordersSearch: document.querySelector("#ordersSearch"),
  ordersStatusFilter: document.querySelector("#ordersStatusFilter"),
  orderForm: document.querySelector("#orderForm"),
  orderCustomerId: document.querySelector("#orderCustomerId"),
  orderResponsibleUserId: document.querySelector("#orderResponsibleUserId"),
  ordersTable: document.querySelector("#ordersTable"),
  selectedOrderHeader: document.querySelector("#selectedOrderHeader"),
  orderWorkspaceTabs: document.querySelector("#orderWorkspaceTabs"),
  orderWorkspace: document.querySelector("#orderWorkspace"),
  loadOrderForm: document.querySelector("#loadOrderForm"),
  loadOrderPriceMode: document.querySelector("#loadOrderPriceMode"),
  loadOrderAuctionStep: document.querySelector("#loadOrderAuctionStep"),
  loadOrdersTable: document.querySelector("#loadOrdersTable"),
  loadPartnerForm: document.querySelector("#loadPartnerForm"),
  loadOfferForm: document.querySelector("#loadOfferForm"),
  loadOfferPartnerId: document.querySelector("#loadOfferPartnerId"),
  loadPartnersList: document.querySelector("#loadPartnersList"),
  loadOffersTable: document.querySelector("#loadOffersTable"),
  loadWatchedOrders: document.querySelector("#loadWatchedOrders"),
  selectedLoadHeader: document.querySelector("#selectedLoadHeader"),
  loadResponseForm: document.querySelector("#loadResponseForm"),
  loadResponsePartnerId: document.querySelector("#loadResponsePartnerId"),
  loadResponseOfferId: document.querySelector("#loadResponseOfferId"),
  loadGeneratePlanButton: document.querySelector("#loadGeneratePlanButton"),
  loadConvertOrderButton: document.querySelector("#loadConvertOrderButton"),
  loadWatchOrderButton: document.querySelector("#loadWatchOrderButton"),
  loadSelectionMeta: document.querySelector("#loadSelectionMeta"),
  loadResponsesList: document.querySelector("#loadResponsesList"),
  loadPlansList: document.querySelector("#loadPlansList"),
  reportForm: document.querySelector("#reportForm"),
  queueReportButton: document.querySelector("#queueReportButton"),
  exportReportButton: document.querySelector("#exportReportButton"),
  reportJobStatus: document.querySelector("#reportJobStatus"),
  reportResult: document.querySelector("#reportResult"),
  integrationForm: document.querySelector("#integrationForm"),
  integrationProviderForm: document.querySelector("#integrationProviderForm"),
  runImportButton: document.querySelector("#runImportButton"),
  runExportButton: document.querySelector("#runExportButton"),
  integrationsSummary: document.querySelector("#integrationsSummary"),
  integrationMonitoring: document.querySelector("#integrationMonitoring"),
  integrationSystems: document.querySelector("#integrationSystems"),
  integrationTasks: document.querySelector("#integrationTasks"),
  integrationLogs: document.querySelector("#integrationLogs"),
  integrationMappings: document.querySelector("#integrationMappings"),
  integrationDeliveryProviders: document.querySelector("#integrationDeliveryProviders"),
  integrationDeliveryAttempts: document.querySelector("#integrationDeliveryAttempts"),
  integrationDeadLetters: document.querySelector("#integrationDeadLetters"),
  integrationAlerts: document.querySelector("#integrationAlerts"),
  integrationOperatorFeed: document.querySelector("#integrationOperatorFeed"),
  communicationSettingsForm: document.querySelector("#communicationSettingsForm"),
  communicationRuleForm: document.querySelector("#communicationRuleForm"),
  communicationScheduleForm: document.querySelector("#communicationScheduleForm"),
  communicationThreadForm: document.querySelector("#communicationThreadForm"),
  communicationMessageForm: document.querySelector("#communicationMessageForm"),
  communicationSettingsTopic: document.querySelector("#communicationSettingsTopic"),
  communicationScopeType: document.querySelector("#communicationScopeType"),
  communicationScopeId: document.querySelector("#communicationScopeId"),
  communicationScheduleRecipient: document.querySelector("#communicationScheduleRecipient"),
  communicationsSummary: document.querySelector("#communicationsSummary"),
  communicationsInbox: document.querySelector("#communicationsInbox"),
  communicationsTasks: document.querySelector("#communicationsTasks"),
  communicationsRules: document.querySelector("#communicationsRules"),
  communicationsSettings: document.querySelector("#communicationsSettings"),
  communicationsSchedules: document.querySelector("#communicationsSchedules"),
  communicationsRuns: document.querySelector("#communicationsRuns"),
  communicationsThreadSummary: document.querySelector("#communicationsThreadSummary"),
  communicationsMessages: document.querySelector("#communicationsMessages"),
  supportSummary: document.querySelector("#supportSummary"),
  supportBackups: document.querySelector("#supportBackups"),
  supportSecurity: document.querySelector("#supportSecurity"),
  supportAlerts: document.querySelector("#supportAlerts"),
  supportRequestLogs: document.querySelector("#supportRequestLogs"),
  supportAuditForm: document.querySelector("#supportAuditForm"),
  supportAuditAction: document.querySelector("#supportAuditAction"),
  supportAuditEntityType: document.querySelector("#supportAuditEntityType"),
  supportAuditEntityId: document.querySelector("#supportAuditEntityId"),
  supportAuditActorUserId: document.querySelector("#supportAuditActorUserId"),
  supportAuditResults: document.querySelector("#supportAuditResults"),
  notificationsList: document.querySelector("#notificationsList"),
  auditLogList: document.querySelector("#auditLogList")
};

const state = {
  sessionActive: false,
  me: null,
  organization: null,
  permissions: [],
  roles: [],
  rolePermissionCatalog: createEmptyRolePermissionCatalog(),
  roleEditor: createEmptyRoleEditor(),
  users: [],
  invitations: [],
  issuedCredentials: [],
  notifications: [],
  featureFlags: [],
  auditLogs: [],
  receivables: [],
  documentsConnections: [],
  certificates: [],
  routeTemplates: [],
  routeTemplatePreview: null,
  start: createEmptyStartState(),
  mapConfig: { ...defaultMapConfig },
  monitoring: {
    connections: [],
    diagnostics: [],
    locations: [],
    selectedVehicleId: "",
    filters: {
      logistId: "",
      vehicleId: "",
      vehicleType: "",
      trailerType: "",
      onlyMine: false,
      roadDrying: true
    }
  },
  adminPlatform: createEmptyAdminPlatformState(),
  commercialOffice: createEmptyCommercialOfficeState(),
  masterData: {
    vehicles: [],
    trailers: [],
    drivers: [],
    counterparties: [],
    addresses: []
  },
  activeRegistry: "vehicles",
  registryEditingId: "",
  carrierProfile: {
    selectedCounterpartyId: "",
    data: null,
    loading: false
  },
  planning: {
    board: null,
    events: [],
    recommendations: [],
    loaded: false
  },
  fms: createEmptyFmsState(),
  orders: [],
  orderFilters: {
    search: "",
    status: "all"
  },
  selectedOrderId: window.localStorage.getItem(storageKeys.selectedOrderId) ?? "",
  selectedLoadOrderId: window.localStorage.getItem(storageKeys.selectedLoadOrderId) ?? "",
  activeOrderTab: "summary",
  orderEditingPointId: "",
  orderWorkspace: createEmptyOrderWorkspace(),
  loads: createEmptyLoadsState(),
  reports: {
    result: null,
    lastJob: null
  },
  globalSearch: {
    query: "",
    results: [],
    open: false
  },
  workspaceStatus: {
    loading: false,
    error: "",
    partialErrors: []
  },
  integrations: createEmptyIntegrationsState(),
  communications: {
    inbox: [],
    settings: [],
    rules: [],
    tasks: [],
    schedules: [],
    runs: [],
    threads: [],
    activeThreadId: "",
    activeThread: null,
    messages: []
  },
  support: createEmptySupportState()
};

const sessionClient = createSessionClient({
  apiBase: "",
  onUnauthorized() {
    clearSession();
    renderAll();
  }
});

init();

function init() {
  setDefaultDateInputs();
  populateTimezoneSelects();
  bindCompanyRequisiteNormalization();
  bindPasswordVisibilityToggles();
  bindStaticEvents();
  renderMonitoringProviderOptions();
  syncMonitoringProviderForm({ forceDefaults: true });
  setupNavigation();
  renderAll();
  refreshWorkspace({ preserveSelection: true, silent: true });
}

function bindPasswordVisibilityToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    const selector = button.dataset.passwordToggle;
    const input = selector ? document.querySelector(selector) : null;
    if (!input) return;

    button.addEventListener("click", () => {
      const shouldShow = input.type === "password";
      input.type = shouldShow ? "text" : "password";
      button.classList.toggle("is-visible", shouldShow);
      const label = shouldShow ? "Скрыть пароль" : "Показать пароль";
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
      input.focus({ preventScroll: true });
    });
  });
}

function bindStaticEvents() {
  ui.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Вход в систему", login);
  });

  ui.signupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание организации", signup);
  });

  ui.showSignupButton.addEventListener("click", () => {
    setAuthMode("signup");
  });

  ui.showLoginButton.addEventListener("click", () => {
    setAuthMode("login");
  });

  ui.logoutButton.addEventListener("click", () => {
    runTask("Выход", logout);
  });

  ui.refreshWorkspaceButton.addEventListener("click", () => {
    runTask("Обновление кабинета", () => refreshWorkspace({ preserveSelection: true }));
  });

  ui.startQuickSetupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Быстрый старт", createStartQuickSetup);
  });

  ui.startFirstOrderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Первая заявка", createStartFirstOrder);
  });

  ui.startDocumentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Документ быстрого старта", createStartDocument);
  });

  ui.startReturnLoadsButton.addEventListener("click", () => {
    runTask("Подбор обратной загрузки", loadStartReturnLoads);
  });

  ui.organizationForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Обновление организации", updateOrganization);
  });

  ui.roleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask(state.roleEditor.code ? "Обновление должности" : "Создание должности", saveRole);
  });

  ui.roleForm.addEventListener("input", syncRoleEditorDraftFromForm);
  ui.roleForm.addEventListener("change", syncRoleEditorDraftFromForm);

  ui.roleResetButton.addEventListener("click", () => {
    resetRoleEditor();
    renderTeam();
    ui.roleName.focus();
  });

  ui.roleArchiveButton.addEventListener("click", () => {
    runTask("Обновление статуса должности", async () => {
      const role = requireEditableRole(state.roleEditor.code);
      const nextStatus = role.status === "archived" ? "active" : "archived";
      await updateRoleStatus(role.code, nextStatus);
    });
  });

  ui.userForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание сотрудника", createUser);
  });

  ui.generateUserPasswordButton.addEventListener("click", () => {
    document.querySelector("#userPassword").value = generateEmployeePassword();
  });

  ui.inviteForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание приглашения", createInvitation);
  });

  ui.adminModuleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение модуля платформы", saveAdminModule);
  });

  ui.adminFieldSchemaForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение настройки поля", saveAdminFieldSchema);
  });

  ui.adminServiceUserForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание сервисного пользователя", createAdminServiceUser);
  });

  ui.adminBillingAccountForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение служебных настроек", saveAdminBillingAccount);
  });

  ui.adminBillingDocumentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание расчетного документа", createAdminBillingDocument);
  });

  ui.adminBillingPaymentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Проведение платежа", createAdminBillingPayment);
  });

  ui.adminBillingWriteOffForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание списания", createAdminBillingWriteOff);
  });

  ui.registryForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение справочника", saveRegistryRecord);
  });

  ui.registryResetButton.addEventListener("click", () => {
    state.registryEditingId = "";
    renderRegistry();
  });

  ui.exportRegistryButton.addEventListener("click", () => {
    runTask("Экспорт справочника", exportCurrentRegistry);
  });

  ui.planningBoardForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Загрузка доски планирования", () => loadPlanningBoard({ silent: false }));
  });

  ui.planningServiceWindowForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание сервисного окна", createPlanningServiceWindow);
  });

  ui.planningCommentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Добавление комментария планирования", createPlanningComment);
  });

  ui.planningRecommendationForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Генерация рекомендаций", generatePlanningRecommendations);
  });

  ui.fmsMaintenancePlanForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание плана ТО", createFmsMaintenancePlan);
  });

  ui.fmsServiceWorkForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание сервисной работы", createFmsServiceWork);
  });

  ui.fmsInspectionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание осмотра", createFmsInspectionRecord);
  });

  ui.fmsReleaseForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Применение решения по выпуску", applyFmsReleaseReadiness);
  });

  ui.planningEventsButton.addEventListener("click", () => {
    runTask("Загрузка событий планирования", loadPlanningEvents);
  });

  [ui.monitoringLogistFilter, ui.monitoringVehicleFilter, ui.monitoringVehicleTypeFilter, ui.monitoringTrailerTypeFilter].forEach((control) => {
    control.addEventListener("input", syncMonitoringFilters);
    control.addEventListener("change", syncMonitoringFilters);
  });

  ui.monitoringOnlyMine.addEventListener("change", syncMonitoringFilters);
  ui.monitoringRoadDrying.addEventListener("change", syncMonitoringFilters);
  ui.monitoringProvider.addEventListener("change", () => {
    syncMonitoringProviderForm({ forceDefaults: true });
  });
  ui.monitoringProviderAuthType.addEventListener("change", () => {
    syncMonitoringProviderForm();
  });

  ui.monitoringProviderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Подключение мониторинга", createMonitoringProviderConnection);
  });

  ui.globalSearchInput.addEventListener("input", (event) => {
    state.globalSearch.query = event.target.value;
    state.globalSearch.open = true;
    renderGlobalSearch();
  });

  ui.globalSearchInput.addEventListener("focus", () => {
    state.globalSearch.open = true;
    renderGlobalSearch();
  });

  ui.globalSearchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      state.globalSearch.open = false;
      renderGlobalSearch();
      return;
    }
    if (event.key === "Enter" && state.globalSearch.results.length) {
      event.preventDefault();
      runTask("Глобальный поиск", () => openGlobalSearchResult(state.globalSearch.results[0]));
    }
  });

  ui.ordersSearch.addEventListener("input", (event) => {
    state.orderFilters.search = event.target.value;
    renderOrdersTable();
  });

  ui.ordersStatusFilter.addEventListener("change", (event) => {
    state.orderFilters.status = event.target.value;
    renderOrdersTable();
  });

  ui.orderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание заявки", createOrder);
  });

  ui.loadOrderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание внешнего заказа", createLoadOrder);
  });

  ui.loadPartnerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание партнера перевозчика", createLoadPartner);
  });

  ui.loadOfferForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Добавление доступного транспорта", createLoadOffer);
  });

  ui.loadResponseForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание отклика перевозчика", createLoadResponse);
  });

  ui.loadGeneratePlanButton.addEventListener("click", () => {
    runTask("Подбор перевозчика", generateLoadSelectionPlan);
  });

  ui.loadConvertOrderButton.addEventListener("click", () => {
    runTask("Перенос заказа во внутренний реестр", convertSelectedLoadOrder);
  });

  ui.loadWatchOrderButton.addEventListener("click", () => {
    runTask("Наблюдение за загрузкой", watchSelectedLoadOrder);
  });

  ui.loadOrderPriceMode.addEventListener("change", () => {
    syncLoadOrderForm();
  });

  ui.loadResponsePartnerId.addEventListener("change", () => {
    renderLoadOfferSelect(ui.loadResponseOfferId, true);
  });

  ui.fmsServiceVehicleId.addEventListener("change", () => {
    renderFmsMaintenancePlanSelect(ui.fmsServicePlanId, ui.fmsServiceVehicleId.value);
  });

  ui.fmsInspectionVehicleId.addEventListener("change", () => {
    renderFmsServiceWorkSelect(ui.fmsInspectionServiceWorkId, ui.fmsInspectionVehicleId.value, true);
  });

  ui.fmsReleaseVehicleId.addEventListener("change", () => {
    renderFmsServiceWorkSelect(ui.fmsReleaseServiceWorkId, ui.fmsReleaseVehicleId.value, true);
  });

  ui.reportForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Построение отчета", buildReportOnline);
  });

  ui.queueReportButton.addEventListener("click", () => {
    runTask("Постановка отчета в очередь", queueReportJob);
  });

  ui.exportReportButton.addEventListener("click", () => {
    runTask("Экспорт отчета", exportReport);
  });

  ui.integrationForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание интеграционной системы", createIntegrationSystem);
  });

  ui.integrationProviderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание канала отправки", createIntegrationProvider);
  });

  ui.runImportButton.addEventListener("click", () => {
    runTask("Импорт заявок", runImportTask);
  });

  ui.runExportButton.addEventListener("click", () => {
    runTask("Экспорт статусов заявок", runExportTask);
  });

  ui.communicationSettingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение настроек уведомлений", saveCommunicationSettings);
  });

  ui.communicationRuleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Сохранение правила уведомлений", saveCommunicationRule);
  });

  ui.communicationScheduleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Создание расписания ассистента", createCommunicationSchedule);
  });

  ui.communicationThreadForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Открытие чата", openCommunicationThread);
  });

  ui.communicationMessageForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Отправка сообщения", sendCommunicationMessage);
  });

  ui.supportAuditForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runTask("Фильтрация журнала поддержки", searchSupportAudit);
  });

  ui.communicationSettingsTopic.addEventListener("change", () => {
    syncCommunicationSettingsForm();
  });

  document.querySelector("#communicationRuleCode").addEventListener("change", () => {
    syncCommunicationRuleForm();
  });

  document.querySelector("#communicationScheduleType").addEventListener("change", (event) => {
    document.querySelector("#communicationScheduleTitle").value = event.target.value === "kpi_digest" ? "KPI-дайджест" : "Еженедельная сводка";
  });

  ui.communicationScopeType.addEventListener("change", () => {
    syncCommunicationScopeOptions();
  });

  ui.adminModuleKey.addEventListener("change", () => {
    syncAdminModuleForm();
  });

  ui.adminFieldEntity.addEventListener("change", () => {
    syncAdminFieldKeyOptions();
    syncAdminFieldSchemaForm();
  });

  ui.adminFieldKey.addEventListener("change", () => {
    syncAdminFieldSchemaForm();
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".utility-search")) {
      state.globalSearch.open = false;
      renderGlobalSearch();
    }

    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (!action) return;

    runTask(`Действие: ${action}`, async () => {
      if (action === "registry-tab") {
        state.activeRegistry = button.dataset.entity;
        state.registryEditingId = "";
        if (state.activeRegistry !== "counterparties") state.carrierProfile = { selectedCounterpartyId: "", data: null, loading: false };
        renderRegistry();
        return;
      }

      if (action === "registry-edit") {
        state.registryEditingId = button.dataset.id;
        renderRegistry();
        return;
      }

      if (action === "registry-archive") {
        await archiveRegistryRecord(button.dataset.id);
        return;
      }

      if (action === "carrier-profile-open") {
        await openCarrierProfile(button.dataset.id);
        return;
      }

      if (action === "carrier-quality-recalculate") {
        await recalculateCarrierQuality(button.dataset.id);
        return;
      }

      if (action === "global-search-open") {
        await openGlobalSearchResult({
          type: button.dataset.kind,
          recordId: button.dataset.id
        });
        return;
      }

      if (action === "role-workspace-refresh") {
        await refreshWorkspace({ preserveSelection: true });
        return;
      }

      if (action === "role-workspace-nav") {
        openRoleWorkspaceTarget(button.dataset.section, button.dataset.filter);
        return;
      }

      if (action === "crm-request-convert") {
        await convertCrmRequest(button.dataset.id);
        return;
      }

      if (action === "user-disable") {
        await disableUser(button.dataset.id);
        return;
      }

      if (action === "invitation-revoke") {
        await revokeInvitation(button.dataset.id);
        return;
      }

      if (action === "role-edit") {
        selectRoleForEditing(button.dataset.code);
        return;
      }

      if (action === "order-select") {
        await selectOrder(button.dataset.id);
        return;
      }

      if (action === "load-order-select") {
        await selectLoadOrder(button.dataset.id);
        return;
      }

      if (action === "load-response-select") {
        await selectLoadResponse(button.dataset.orderId, button.dataset.id);
        return;
      }

      if (action === "load-plan-select") {
        await selectLoadPlanCandidate(button.dataset.planId, button.dataset.candidateId, button.dataset.candidateType);
        return;
      }

      if (action === "load-open-internal-order") {
        await openConvertedInternalOrder(button.dataset.id);
        return;
      }

      if (action === "order-tab") {
        state.activeOrderTab = button.dataset.tab;
        renderOrderWorkspace();
        return;
      }

      if (action === "order-point-edit") {
        state.orderEditingPointId = button.dataset.id;
        renderOrderWorkspace();
        return;
      }

      if (action === "order-point-reset") {
        state.orderEditingPointId = "";
        renderOrderWorkspace();
        return;
      }

      if (action === "order-status-apply") {
        await updateSelectedOrderStatus();
        return;
      }

      if (action === "order-copy") {
        await postOrderCommand("copy");
        return;
      }

      if (action === "order-cancel") {
        await postOrderCommand("cancel", { reason: "Отменено из рабочего кабинета" });
        return;
      }

      if (action === "order-return-draft") {
        await postOrderCommand("return-to-draft");
        return;
      }

      if (action === "route-approve") {
        await approveRoute(button.dataset.id);
        return;
      }

      if (action === "execution-evaluate") {
        await evaluateExecution();
        return;
      }

      if (action === "tracking-simulate") {
        await simulateMobileTrackPoint();
        return;
      }

      if (action === "tracking-pull-provider") {
        await pullProviderTrack();
        return;
      }

      if (action === "monitoring-select-vehicle") {
        selectMonitoringVehicle(button.dataset.id);
        return;
      }

      if (action === "monitoring-open-order") {
        await openMonitoringOrder(button.dataset.id);
        return;
      }

      if (action === "planning-recommendation") {
        await decidePlanningRecommendation(button.dataset.id, button.dataset.decision);
        return;
      }

      if (action === "fms-service-complete") {
        await updateFmsServiceWorkStatus(button.dataset.id, "completed");
        return;
      }

      if (action === "fms-service-quality-check") {
        await updateFmsServiceWorkStatus(button.dataset.id, "quality_check");
        return;
      }

      if (action === "fms-service-release") {
        await updateFmsServiceWorkStatus(button.dataset.id, "released");
        return;
      }

      if (action === "notification-read") {
        await markNotificationRead(button.dataset.id);
        return;
      }

      if (action === "download-file") {
        await downloadFileContent(button.dataset.id);
        return;
      }

      if (action === "download-report-export") {
        await exportReport();
        return;
      }

      if (action === "integration-task-run") {
        await runExistingIntegrationTask(button.dataset.id);
        return;
      }

      if (action === "integration-task-retry") {
        await retryExistingIntegrationTask(button.dataset.id);
        return;
      }

      if (action === "integration-provider-test") {
        await testIntegrationProvider(button.dataset.id);
        return;
      }

      if (action === "integration-provider-send") {
        await sendIntegrationProvider(button.dataset.id);
        return;
      }

      if (action === "integration-dead-letter-replay") {
        await replayIntegrationDeadLetter(button.dataset.id, button.dataset.sourceType);
        return;
      }

      if (action === "communication-delivery-read") {
        await markCommunicationDeliveryRead(button.dataset.id);
        return;
      }

      if (action === "communication-task-close") {
        await closeCommunicationTask(button.dataset.id);
        return;
      }

      if (action === "communication-schedule-run") {
        await runCommunicationSchedule(button.dataset.id);
        return;
      }

      if (action === "communication-thread-open") {
        await openCommunicationThreadFromButton(button);
        return;
      }

      if (action === "admin-module-select") {
        ui.adminModuleKey.value = button.dataset.key || "";
        syncAdminModuleForm();
        return;
      }

      if (action === "admin-field-schema-select") {
        ui.adminFieldEntity.value = button.dataset.entity || "order";
        syncAdminFieldKeyOptions(button.dataset.key || "");
        syncAdminFieldSchemaForm();
        return;
      }

      if (action === "admin-service-user-rotate") {
        await rotateAdminServiceUser(button.dataset.id);
        return;
      }

      if (action === "admin-service-user-disable") {
        await disableAdminServiceUser(button.dataset.id);
      }
    });
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const kind = form.dataset.form;
    if (!kind) return;
    event.preventDefault();

    runTask(`Форма: ${kind}`, async () => {
      if (kind === "crm-card") {
        await createCrmCard(form);
        return;
      }

      if (kind === "crm-request") {
        await createCrmRequest(form);
        return;
      }

      if (kind === "crm-interaction") {
        await createCrmInteraction(form);
        return;
      }

      if (kind === "crm-claim") {
        await createCrmClaim(form);
        return;
      }

      if (kind === "order-point") {
        await saveOrderPoint(form);
        return;
      }

      if (kind === "order-assignment") {
        await createOrderAssignment(form);
        return;
      }

      if (kind === "order-comment") {
        await createOrderComment(form);
        return;
      }

      if (kind === "route-calculate") {
        await calculateOrderRoute(form);
        return;
      }

      if (kind === "route-template-create") {
        await createRouteTemplate(form);
        return;
      }

      if (kind === "route-template-calculate") {
        await calculateRouteTemplate(form);
        return;
      }

      if (kind === "tracking-connect") {
        await connectOrderVehicleProvider(form);
        return;
      }

      if (kind === "document-generate") {
        await generateOrderDocument(form);
        return;
      }

      if (kind === "document-upload") {
        await uploadOrderAttachment(form);
        return;
      }

      if (kind === "document-edo-connection") {
        await createEdoConnection(form);
        return;
      }

      if (kind === "document-certificate") {
        await createCertificate(form);
        return;
      }

      if (kind === "document-edo-send") {
        await sendDocumentToEdo(form);
        return;
      }

      if (kind === "document-edo-status") {
        await refreshDocumentEdoStatus(form);
        return;
      }

      if (kind === "document-original") {
        await createOriginalDelivery(form);
        return;
      }

      if (kind === "document-etrn") {
        await createOrderEtrn(form);
        return;
      }

      if (kind === "document-etrn-title-sign") {
        await signOrderEtrnTitle(form);
        return;
      }

      if (kind === "document-etrn-title-send") {
        await sendOrderEtrnTitle(form);
        return;
      }

      if (kind === "document-etrn-status") {
        await refreshOrderEtrnStatus(form);
        return;
      }

      if (kind === "finance-price") {
        await changeOrderPrice(form);
        return;
      }

      if (kind === "finance-expense") {
        await addOrderExpense(form);
        return;
      }

      if (kind === "finance-invoice") {
        await createOrderInvoice(form);
        return;
      }

      if (kind === "finance-payment") {
        await registerInvoicePayment(form);
      }
    });
  });
}

function setAuthMode(mode) {
  const showSignup = mode === "signup";
  ui.loginPanel.hidden = showSignup;
  ui.signupPanel.hidden = !showSignup;
  if (showSignup) {
    ui.signupOrganizationName.focus();
    return;
  }
  ui.loginForm.querySelector("#loginEmail").focus();
}

function bindCompanyRequisiteNormalization() {
  [
    [ui.signupInn, 12],
    [ui.signupKpp, 9],
    [ui.signupOgrn, 15]
  ].forEach(([input, maxLength]) => {
    input.addEventListener("input", () => {
      const normalized = digitsOnly(input.value).slice(0, maxLength);
      if (input.value !== normalized) input.value = normalized;
    });
  });
}

function validateSignupCompanyDetails(details) {
  if (!details.organizationName) throw new Error("Укажите полное название компании.");
  if (!details.legalAddress) throw new Error("Укажите юридический адрес компании.");
  if (!details.ownerPosition) throw new Error("Укажите должность руководителя.");
  if (!isValidInn(details.inn)) throw new Error("ИНН должен быть корректным: 10 цифр для юрлица или 12 цифр для ИП.");

  if (details.inn.length === 12) {
    if (details.kpp && !isValidKpp(details.kpp)) throw new Error("КПП должен содержать 9 цифр или быть пустым для ИП.");
    if (!isValidOgrnip(details.ogrn)) throw new Error("Для ИП укажите корректный ОГРНИП из 15 цифр.");
    return;
  }

  if (!isValidKpp(details.kpp)) throw new Error("КПП юрлица должен содержать 9 цифр и быть похожим на реальный КПП.");
  if (!isValidOgrn(details.ogrn)) throw new Error("ОГРН юрлица должен содержать 13 цифр с корректным контрольным числом.");
}

function isValidInn(value) {
  if (/^\d{10}$/.test(value)) {
    return checksumDigit(value, [2, 4, 10, 3, 5, 9, 4, 6, 8]) === Number(value[9]);
  }
  if (/^\d{12}$/.test(value)) {
    const digit11 = checksumDigit(value, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]);
    const digit12 = checksumDigit(value, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]);
    return digit11 === Number(value[10]) && digit12 === Number(value[11]);
  }
  return false;
}

function isValidKpp(value) {
  return /^\d{9}$/.test(value) && value.slice(0, 4) !== "0000" && value.slice(6, 9) !== "000";
}

function isValidOgrn(value) {
  return /^\d{13}$/.test(value) && Number((BigInt(value.slice(0, 12)) % 11n) % 10n) === Number(value[12]);
}

function isValidOgrnip(value) {
  return /^\d{15}$/.test(value) && Number((BigInt(value.slice(0, 14)) % 13n) % 10n) === Number(value[14]);
}

function checksumDigit(value, coefficients) {
  const sum = coefficients.reduce((total, coefficient, index) => total + coefficient * Number(value[index]), 0);
  return (sum % 11) % 10;
}

function digitsOnly(value) {
  return String(value ?? "").replaceAll(/\D/g, "");
}

function cleanFormText(value) {
  return String(value ?? "").replaceAll(/\s+/g, " ").trim();
}

function readSignupCompanyDetails() {
  return {
    organizationName: cleanFormText(ui.signupOrganizationName.value),
    legalName: cleanFormText(ui.signupOrganizationName.value),
    inn: digitsOnly(ui.signupInn.value),
    kpp: digitsOnly(ui.signupKpp.value),
    ogrn: digitsOnly(ui.signupOgrn.value),
    legalAddress: cleanFormText(ui.signupLegalAddress.value),
    ownerPosition: cleanFormText(ui.signupOwnerPosition.value)
  };
}

async function createCrmCard(form) {
  const specialRequirements = parseCsvList(readNamedFieldValue(form, "specialRequirements"));
  const body = {
    partyKind: readNamedFieldValue(form, "partyKind"),
    counterpartyName: cleanFormText(readNamedFieldValue(form, "name")),
    counterpartyInn: digitsOnly(readNamedFieldValue(form, "inn")) || undefined,
    managerUserId: readNamedFieldValue(form, "managerUserId") || undefined,
    status: readNamedFieldValue(form, "status") || "active",
    tags: parseCsvList(readNamedFieldValue(form, "tags")),
    terms: compactObject({
      agreementNumber: cleanFormText(readNamedFieldValue(form, "agreementNumber")),
      agreementStatus: readNamedFieldValue(form, "agreementStatus") || undefined,
      rateBasis: readNamedFieldValue(form, "rateBasis") || undefined,
      rateAmount: toNumber(readNamedFieldValue(form, "rateAmount")),
      rateCurrency: cleanFormText(readNamedFieldValue(form, "currency")) || "RUB",
      paymentTerms: cleanFormText(readNamedFieldValue(form, "paymentTerms")),
      paymentDelayDays: toNumber(readNamedFieldValue(form, "paymentDelayDays")),
      specialRequirements
    })
  };
  await request("/api/v1/commercial-office/cards", { method: "POST", body });
  form.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "CRM-карточка сохранена.");
}

async function createCrmRequest(form) {
  const plannedStartDate = toDateValue(readNamedFieldValue(form, "requiredDate"));
  const body = {
    customerName: cleanFormText(readNamedFieldValue(form, "customerName")),
    customerInn: digitsOnly(readNamedFieldValue(form, "customerInn")) || undefined,
    direction: {
      from: cleanFormText(readNamedFieldValue(form, "origin")),
      to: cleanFormText(readNamedFieldValue(form, "destination"))
    },
    cargo: compactObject({
      name: cleanFormText(readNamedFieldValue(form, "cargoName")),
      weightKg: toNumber(readNamedFieldValue(form, "cargoWeightKg"))
    }),
    targetPriceAmount: toNumber(readNamedFieldValue(form, "targetPriceAmount")),
    expectedCarrierCostAmount: toNumber(readNamedFieldValue(form, "expectedCarrierCostAmount")),
    specialRequirements: parseCsvList(readNamedFieldValue(form, "specialRequirements")),
    notes: cleanFormText(readNamedFieldValue(form, "cargoOwnerName")) ? `Грузовладелец: ${cleanFormText(readNamedFieldValue(form, "cargoOwnerName"))}` : undefined,
    plannedStartAt: plannedStartDate ? new Date(`${plannedStartDate}T09:00:00`).toISOString() : undefined
  };
  await request("/api/v1/commercial-office/client-requests", { method: "POST", body });
  form.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Входящий запрос создан.");
}

async function createCrmInteraction(form) {
  const cardId = readNamedFieldValue(form, "cardId");
  const subject = cleanFormText(readNamedFieldValue(form, "subject"));
  const summary = cleanFormText(readNamedFieldValue(form, "summary"));
  const body = {
    subjectType: lookupCommercialCardPartyKind(cardId),
    cardId,
    channel: readNamedFieldValue(form, "channel") || "call",
    direction: "inbound",
    summary: compactText(subject, summary),
    outcome: cleanFormText(readNamedFieldValue(form, "outcome")),
    nextActionAt: toIsoValue(readNamedFieldValue(form, "nextActionAt"))
  };
  await request("/api/v1/commercial-office/interactions", { method: "POST", body });
  form.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Взаимодействие добавлено.");
}

async function createCrmClaim(form) {
  const cardId = readNamedFieldValue(form, "cardId");
  const orderId = readNamedFieldValue(form, "orderId");
  const title = cleanFormText(readNamedFieldValue(form, "subject"));
  const description = cleanFormText(readNamedFieldValue(form, "description"));
  const body = {
    subjectType: orderId ? "order" : lookupCommercialCardPartyKind(cardId),
    cardId: orderId ? undefined : cardId,
    orderId: orderId || undefined,
    title,
    description: description || title,
    severity: readNamedFieldValue(form, "severity") || "medium"
  };
  await request("/api/v1/commercial-office/claims", { method: "POST", body });
  form.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Claim зарегистрирован.");
}

async function convertCrmRequest(requestId) {
  if (!requestId) return;
  const payload = await request(`/api/v1/commercial-office/client-requests/${requestId}/convert`, {
    method: "POST",
    body: {
      note: "Создано из CRM pre-order."
    }
  });
  const orderId = payload?.order?.order?.id || payload?.order?.id || payload?.request?.convertedOrderId;
  if (orderId) {
    state.selectedOrderId = orderId;
    window.localStorage.setItem(storageKeys.selectedOrderId, orderId);
  }
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Pre-order преобразован в заявку.");
}

async function login() {
  const payload = await request("/api/v1/auth/login", {
    method: "POST",
    body: {
      email: ui.loginForm.querySelector("#loginEmail").value,
      password: ui.loginForm.querySelector("#loginPassword").value
    }
  });

  setSession(payload);
  await refreshWorkspace({ preserveSelection: true, silent: true });
  navigateToWorkspace();
  setBanner("success", `Активна сессия ${payload.user.fullName} в организации ${payload.organization.name}.`);
}

async function signup() {
  const companyDetails = readSignupCompanyDetails();
  validateSignupCompanyDetails(companyDetails);
  const adminEmail = cleanFormText(document.querySelector("#signupAdminEmail").value);
  const adminFullName = cleanFormText(document.querySelector("#signupAdminFullName").value);
  const adminPassword = document.querySelector("#signupAdminPassword").value;
  if (!adminEmail) throw new Error("Укажите почту руководителя.");
  if (!adminFullName) throw new Error("Укажите ФИО руководителя.");
  if (adminPassword.length < 8) throw new Error("Пароль должен быть не короче 8 символов.");

  const payload = await request("/api/v1/organizations", {
    method: "POST",
    body: {
      ...companyDetails,
      adminEmail,
      adminFullName,
      adminPassword,
      timezone: document.querySelector("#signupTimezone").value
    }
  });

  setSession(payload);
  await refreshWorkspace({ preserveSelection: false, silent: true });
  navigateToWorkspace();
  setBanner("success", `Создана организация ${payload.organization.name}.`);
}

async function logout() {
  if (state.sessionActive) {
    try {
      await request("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Ignore logout transport errors and clear local session state anyway.
    }
  }

  clearSession();
  setAuthMode("login");
  renderAll();
}

function setSession(payload) {
  state.sessionActive = true;
  state.me = payload.user ?? null;
  state.organization = payload.organization ?? null;
  state.permissions = payload.permissions ?? [];
  window.localStorage.setItem(storageKeys.sessionHint, "1");
}

function clearSession() {
  state.sessionActive = false;
  state.me = null;
  state.organization = null;
  state.permissions = [];
  state.roles = [];
  state.users = [];
  state.invitations = [];
  state.issuedCredentials = [];
  state.notifications = [];
  state.featureFlags = [];
  state.auditLogs = [];
  state.receivables = [];
  state.documentsConnections = [];
  state.certificates = [];
  state.routeTemplates = [];
  state.routeTemplatePreview = null;
  state.start = createEmptyStartState();
  state.mapConfig = { ...defaultMapConfig };
  state.monitoring = {
    connections: [],
    diagnostics: [],
    locations: [],
    selectedVehicleId: "",
    filters: {
      logistId: "",
      vehicleId: "",
      vehicleType: "",
      trailerType: "",
      onlyMine: false,
      roadDrying: true
    }
  };
  state.adminPlatform = createEmptyAdminPlatformState();
  state.commercialOffice = createEmptyCommercialOfficeState();
  state.masterData = { vehicles: [], trailers: [], drivers: [], counterparties: [], addresses: [] };
  state.carrierProfile = { selectedCounterpartyId: "", data: null, loading: false };
  state.orders = [];
  state.selectedOrderId = "";
  state.selectedLoadOrderId = "";
  state.loads = createEmptyLoadsState();
  state.fms = createEmptyFmsState();
  state.reports = { result: null, lastJob: null };
  state.globalSearch = { query: "", results: [], open: false };
  state.integrations = createEmptyIntegrationsState();
  state.communications = {
    inbox: [],
    settings: [],
    rules: [],
    tasks: [],
    schedules: [],
    runs: [],
    threads: [],
    activeThreadId: "",
    activeThread: null,
    messages: []
  };
  state.orderWorkspace = createEmptyOrderWorkspace();
  state.planning = { board: null, events: [], recommendations: [], loaded: false };
  state.support = createEmptySupportState();
  state.workspaceStatus = { loading: false, error: "", partialErrors: [] };
  window.localStorage.removeItem(storageKeys.selectedOrderId);
  window.localStorage.removeItem(storageKeys.selectedLoadOrderId);
  window.localStorage.removeItem(storageKeys.sessionHint);
  destroyMonitoringMap();
}

async function refreshWorkspace({ preserveSelection = true, silent = false } = {}) {
  const hasSessionHint = window.localStorage.getItem(storageKeys.sessionHint) === "1";
  if (!state.sessionActive && !state.me && !hasSessionHint) {
    renderAll();
    return;
  }

  state.workspaceStatus = { loading: true, error: "", partialErrors: [] };
  renderAll();

  if (!state.sessionActive && !state.me) {
    try {
      const mePayload = await request("/api/v1/me");
      state.sessionActive = true;
      state.me = mePayload.user;
      state.organization = mePayload.organization;
      state.permissions = mePayload.permissions;
    } catch (error) {
      if (error?.status === 401) {
        clearSession();
        renderAll();
        return;
      }
      state.workspaceStatus = { loading: false, error: localizeInterfaceError(error), partialErrors: [] };
      renderAll();
      throw error;
    }
  }

  if (!state.sessionActive) {
    state.workspaceStatus = { loading: false, error: "", partialErrors: [] };
    renderAll();
    return;
  }

  let mePayload;
  try {
    mePayload = await request("/api/v1/me");
  } catch (error) {
    state.workspaceStatus = { loading: false, error: localizeInterfaceError(error), partialErrors: [] };
    renderAll();
    throw error;
  }
  state.sessionActive = true;
  state.me = mePayload.user;
  state.organization = mePayload.organization;
  state.permissions = mePayload.permissions;
  const canReadTracking = hasPermission("tracking.read");

  const [
    roles,
    rolePermissionCatalog,
    notifications,
    featureFlags,
    users,
    invitations,
    vehicles,
    trailers,
    drivers,
    counterparties,
    addresses,
    orders,
    startWorkspace,
    startAddresses,
    startFinanceDashboard,
    loadOrders,
    loadPartners,
    loadOffers,
    loadWatchedOrders,
    receivables,
    auditLogs,
    systems,
    tasks,
    logs,
    mappings,
    deliveryProviders,
    deliveryAttempts,
    deadLetters,
    operatorFeed,
    integrationAlerts,
    integrationMonitoring,
    mapConfig,
    monitoringLocations,
    monitoringConnections,
    monitoringDiagnostics,
    edoConnections,
    certificates,
    routeTemplates,
    fmsWorkspace,
    adminWorkspace,
    commercialOfficeWorkspace,
    communicationInbox,
    communicationSettings,
    communicationRules,
    communicationTasks,
    communicationSchedules,
    communicationRuns,
    communicationThreads,
    supportWorkspace
  ] = await Promise.all([
    loadResource("/api/v1/roles", []),
    loadRolePermissionCatalog(),
    loadResource("/api/v1/notifications", []),
    loadResource("/api/v1/feature-flags", []),
    loadResource("/api/v1/users", []),
    loadResource("/api/v1/invitations", []),
    loadResource("/api/v1/master-data/vehicles", []),
    loadResource("/api/v1/master-data/trailers", []),
    loadResource("/api/v1/master-data/drivers", []),
    loadResource("/api/v1/master-data/counterparties", []),
    loadResource("/api/v1/master-data/addresses", []),
    loadResource("/api/v1/orders", []),
    loadDirect("/api/v1/start/workspace", createEmptyStartState().workspace),
    loadResource("/api/v1/start/addresses", []),
    loadDirect("/api/v1/start/finance-dashboard", createEmptyStartState().finance),
    loadResource("/api/v1/loads/orders", []),
    loadResource("/api/v1/loads/partners", []),
    loadResource("/api/v1/loads/offers", []),
    loadResource("/api/v1/loads/watched-orders", []),
    loadResource("/api/v1/finance/receivables", []),
    loadResource("/api/v1/audit-logs", []),
    loadResource("/api/v1/integrations/systems", []),
    loadResource("/api/v1/integrations/tasks", []),
    loadResource("/api/v1/integrations/logs", []),
    loadResource("/api/v1/integrations/mappings", []),
    loadResource("/api/v1/integrations/delivery/providers", []),
    loadResource("/api/v1/integrations/delivery/attempts", []),
    loadResource("/api/v1/integrations/dead-letters", []),
    loadResource("/api/v1/integrations/operator-feed?limit=20", []),
    loadResource("/api/v1/integrations/alerts?limit=12", []),
    loadResource("/api/v1/integrations/monitoring?limit=12", {
      totals: {
        activeSystems: 0,
        queuedTasks: 0,
        failedTasks: 0,
        openDeadLetters: 0,
        activeDeliveryProviders: 0,
        failingDeliveryProviders: 0,
        alerts: 0
      },
      alerts: [],
      latest: []
    }),
    canReadTracking
      ? loadDirect("/api/v1/maps/config", { ...defaultMapConfig })
      : { ...defaultMapConfig },
    canReadTracking
      ? loadResource("/api/v1/tracking/fleet-locations", [])
      : [],
    loadResource("/api/v1/tracking/provider-connections", []),
    loadResource("/api/v1/tracking/diagnostics", []),
    loadResource("/api/v1/documents/edo/connections", []),
    loadResource("/api/v1/documents/certificates", []),
    loadResource("/api/v1/route-templates", []),
    hasPermission("fms.read")
      ? loadDirect("/api/v1/fms/workspace", createEmptyFmsState())
      : createEmptyFmsState(),
    hasPermission("admin_platform.read")
      ? loadDirect("/api/v1/admin-platform/workspace", createEmptyAdminPlatformState())
      : createEmptyAdminPlatformState(),
    hasPermission("crm.read")
      ? loadDirect("/api/v1/commercial-office/workspace", createEmptyCommercialOfficeState())
      : createEmptyCommercialOfficeState(),
    loadResource("/api/v1/communications/inbox", []),
    loadResource("/api/v1/communications/settings", []),
    loadResource("/api/v1/communications/rules", []),
    loadResource("/api/v1/communications/tasks", []),
    loadResource("/api/v1/communications/schedules", []),
    loadResource("/api/v1/communications/digest-runs", []),
    loadResource("/api/v1/communications/threads", []),
    hasPermission("support.read")
      ? loadDirect("/api/v1/support/workspace?limit=20", createEmptySupportState())
      : createEmptySupportState()
  ]);

  state.roles = roles;
  state.rolePermissionCatalog = rolePermissionCatalog;
  state.notifications = notifications;
  state.featureFlags = featureFlags;
  state.users = users;
  state.invitations = invitations;
  state.masterData = { vehicles, trailers, drivers, counterparties, addresses };
  if (state.carrierProfile.selectedCounterpartyId && !counterparties.some((item) => item.id === state.carrierProfile.selectedCounterpartyId)) {
    state.carrierProfile = { selectedCounterpartyId: "", data: null, loading: false };
  }
  state.orders = orders;
  state.start = normalizeStartState({
    workspace: startWorkspace,
    addresses: startAddresses,
    finance: startFinanceDashboard,
    returnLoads: state.start.returnLoads
  });
  state.mapConfig = normalizeMapConfig(mapConfig);
  state.monitoring.connections = monitoringConnections;
  state.monitoring.diagnostics = monitoringDiagnostics;
  state.monitoring.locations = normalizeMonitoringLocations(monitoringLocations);
  state.loads = {
    orders: loadOrders,
    partners: loadPartners,
    offers: loadOffers,
    watched: loadWatchedOrders,
    detail: state.loads.detail
  };
  state.receivables = receivables;
  state.auditLogs = auditLogs;
  state.documentsConnections = edoConnections;
  state.certificates = certificates;
  state.routeTemplates = routeTemplates;
  state.fms = normalizeFmsState(fmsWorkspace);
  state.adminPlatform = normalizeAdminPlatformState(adminWorkspace, {
    previousIssuedCredentials: state.adminPlatform?.issuedCredentials ?? null
  });
  state.commercialOffice = normalizeCommercialOfficeState(commercialOfficeWorkspace);
  state.integrations = {
    systems,
    tasks,
    logs,
    mappings,
    deliveryProviders,
    deliveryAttempts,
    deadLetters,
    operatorFeed,
    alerts: integrationAlerts,
    monitoring: integrationMonitoring
  };
  state.communications = {
    inbox: communicationInbox,
    settings: communicationSettings,
    rules: communicationRules,
    tasks: communicationTasks,
    schedules: communicationSchedules,
    runs: communicationRuns,
    threads: communicationThreads,
    activeThreadId: state.communications.activeThreadId,
    activeThread: state.communications.activeThread,
    messages: state.communications.messages
  };
  state.support = normalizeSupportState(supportWorkspace);
  syncRoleEditorState();

  syncSelectOptions();

  const nextOrderId = preserveSelection
    ? state.orders.find((order) => order.id === state.selectedOrderId)?.id ?? ""
    : "";

  state.selectedOrderId = nextOrderId;
  if (state.selectedOrderId) {
    await loadSelectedOrderWorkspace(state.selectedOrderId);
  } else {
    state.orderWorkspace = createEmptyOrderWorkspace();
  }

  const nextLoadOrderId = preserveSelection
    ? state.loads.orders.find((order) => order.id === state.selectedLoadOrderId)?.id ?? ""
    : "";

  state.selectedLoadOrderId = nextLoadOrderId;
  if (state.selectedLoadOrderId) {
    await loadSelectedLoadOrder(state.selectedLoadOrderId);
  } else {
    state.loads.detail = null;
    window.localStorage.removeItem(storageKeys.selectedLoadOrderId);
  }

  const nextThread = state.communications.threads.find((thread) => thread.id === state.communications.activeThreadId) || null;
  state.communications.activeThread = nextThread;
  if (nextThread) {
    state.communications.messages = await loadResource(`/api/v1/communications/threads/${nextThread.id}/messages`, []);
  } else {
    state.communications.activeThreadId = "";
    state.communications.messages = [];
  }

  state.monitoring.selectedVehicleId = resolveMonitoringSelectedVehicleId(
    preserveSelection ? state.monitoring.selectedVehicleId : ""
  );

  if (hasPermission("planning.read")) {
    await loadPlanningBoard({ silent: true });
  }

  state.workspaceStatus = {
    loading: false,
    error: "",
    partialErrors: state.workspaceStatus.partialErrors || []
  };
  renderAll();
  if (!silent) setBanner("success", "Кабинет обновлен.");
}

async function loadSelectedLoadOrder(orderId) {
  if (!orderId) {
    state.loads.detail = null;
    return;
  }
  state.selectedLoadOrderId = orderId;
  window.localStorage.setItem(storageKeys.selectedLoadOrderId, orderId);
  state.loads.detail = await loadDirect(`/api/v1/loads/orders/${orderId}`, null);
}

async function loadSelectedOrderWorkspace(orderId) {
  if (!orderId) {
    state.orderWorkspace = createEmptyOrderWorkspace();
    return;
  }

  state.selectedOrderId = orderId;
  window.localStorage.setItem(storageKeys.selectedOrderId, orderId);

  const [
    detail,
    routes,
    geofences,
    executionSummary,
    executionEvents,
    etaHistory,
    incidents,
    documents,
    files,
    originals,
    etrns,
    finance,
    track,
    providerConnections,
    diagnostics
  ] = await Promise.all([
    loadDirect(`/api/v1/orders/${orderId}`, null),
    loadResource(`/api/v1/orders/${orderId}/routes`, []),
    loadResource(`/api/v1/orders/${orderId}/geofences`, []),
    loadDirect(`/api/v1/execution/orders/${orderId}/summary`, null),
    loadResource(`/api/v1/execution/orders/${orderId}/events`, []),
    loadResource(`/api/v1/execution/orders/${orderId}/eta-history`, []),
    loadResource(`/api/v1/execution/incidents?orderId=${encodeURIComponent(orderId)}`, []),
    loadResource(`/api/v1/documents/orders/${orderId}`, []),
    loadResource(`/api/v1/documents/orders/${orderId}/files`, []),
    loadResource(`/api/v1/documents/orders/${orderId}/originals`, []),
    loadResource(`/api/v1/documents/orders/${orderId}/etrn`, []),
    loadDirect(`/api/v1/orders/${orderId}/finance`, null),
    loadResource(`/api/v1/tracking/orders/${orderId}/track`, []),
    loadResource(`/api/v1/tracking/provider-connections`, []),
    loadResource(`/api/v1/tracking/diagnostics`, [])
  ]);

  const [edoSnapshots, etrnSnapshots] = await Promise.all([
    Promise.all(documents.map(async (document) => ({
      documentId: document.id,
      sends: await loadResource(`/api/v1/documents/${document.id}/edo`, []),
      history: await loadResource(`/api/v1/documents/${document.id}/edo/history`, [])
    }))),
    Promise.all(etrns.map(async (etrn) => ({
      etrnId: etrn.id,
      titles: await loadResource(`/api/v1/documents/etrn/${etrn.id}/titles`, []),
      events: await loadResource(`/api/v1/documents/etrn/${etrn.id}/events`, []),
      sends: await loadResource(`/api/v1/documents/etrn/${etrn.id}/sends`, [])
    })))
  ]);

  const vehicleId = detail?.assignments?.find((assignment) => assignment.vehicleId)?.vehicleId;
  const vehicleStatus = vehicleId
    ? await loadDirect(`/api/v1/tracking/vehicles/${vehicleId}/connection-status`, null)
    : null;

  state.orderWorkspace = {
    detail,
    routes,
    geofences,
    executionSummary,
    executionEvents,
    etaHistory,
    incidents,
    documents,
    files,
    originals,
    etrns,
    etrnTitles: etrnSnapshots.flatMap((item) => item.titles),
    etrnEvents: etrnSnapshots.flatMap((item) => item.events),
    etrnSends: etrnSnapshots.flatMap((item) => item.sends),
    edoSends: edoSnapshots.flatMap((item) => item.sends),
    edoHistory: edoSnapshots.flatMap((item) => item.history),
    finance,
    track,
    providerConnections,
    diagnostics,
    vehicleStatus
  };
}

async function loadPlanningBoard({ silent = false } = {}) {
  if (!state.sessionActive || !hasPermission("planning.read")) return;

  const query = buildQuery({
    from: toIsoValue(ui.planningFrom.value),
    to: toIsoValue(ui.planningTo.value),
    city: ui.planningCity.value.trim() || undefined
  });
  const board = await request(`/api/v1/planning/board${query}`);
  const recommendations = await loadResource(`/api/v1/planning/recommendations${query}`, []);
  state.planning.board = board;
  state.planning.recommendations = recommendations;
  state.planning.loaded = true;

  if (!silent) {
    const updates = await request(`/api/v1/planning/events?sinceRevision=0`);
    state.planning.events = Array.isArray(updates) ? updates : updates.data ?? [];
  }

  renderPlanning();
}

async function loadPlanningEvents() {
  const revision = state.planning.board?.revision ?? 0;
  const updates = await request(`/api/v1/planning/events?sinceRevision=${revision > 0 ? revision - 1 : 0}`);
  state.planning.events = Array.isArray(updates) ? updates : updates.data ?? [];
  renderPlanning();
}

async function createPlanningServiceWindow() {
  await request("/api/v1/planning/service-windows", {
    method: "POST",
    body: {
      vehicleId: ui.planningVehicleId.value || undefined,
      type: document.querySelector("#planningWindowType").value,
      city: document.querySelector("#planningWindowCity").value || undefined,
      startsAt: toIsoValue(document.querySelector("#planningWindowStart").value),
      endsAt: toIsoValue(document.querySelector("#planningWindowEnd").value),
      reason: document.querySelector("#planningWindowReason").value
    }
  });

  await loadPlanningBoard({ silent: true });
  await loadPlanningEvents();
  setBanner("success", "Сервисное окно добавлено.");
}

async function createPlanningComment() {
  const vehicleId = ui.planningCommentVehicleId.value;
  await request(`/api/v1/planning/vehicles/${vehicleId}/comments`, {
    method: "POST",
    body: {
      body: document.querySelector("#planningCommentBody").value
    }
  });

  await loadPlanningEvents();
  setBanner("success", "Комментарий к машине сохранен.");
}

async function generatePlanningRecommendations() {
  const payload = await request("/api/v1/planning/recommendations/generate", {
    method: "POST",
    body: {
      from: toIsoValue(ui.planningFrom.value),
      to: toIsoValue(ui.planningTo.value),
      city: ui.planningCity.value.trim() || undefined,
      limit: toNumber(document.querySelector("#planningRecommendationLimit").value)
    }
  });

  state.planning.recommendations = payload.data ?? [];
  await loadPlanningEvents();
  renderPlanning();
  setBanner("success", `Сгенерировано рекомендаций: ${state.planning.recommendations.length}.`);
}

async function decidePlanningRecommendation(id, decision) {
  await request(`/api/v1/planning/recommendations/${id}/${decision}`, {
    method: "POST",
    body: {
      reason: decision === "accept" ? "Принято из рабочего кабинета" : "Отклонено из рабочего кабинета"
    }
  });

  await loadPlanningBoard({ silent: true });
  await loadPlanningEvents();
  setBanner("success", `Рекомендация ${decision === "accept" ? "принята" : "отклонена"}.`);
}

async function createFmsMaintenancePlan() {
  await request("/api/v1/fms/maintenance-plans", {
    method: "POST",
    body: {
      vehicleId: ui.fmsMaintenanceVehicleId.value || undefined,
      type: document.querySelector("#fmsMaintenanceType").value,
      city: document.querySelector("#fmsMaintenanceCity").value.trim() || undefined,
      startsAt: toIsoValue(document.querySelector("#fmsMaintenanceStart").value),
      endsAt: toIsoValue(document.querySelector("#fmsMaintenanceEnd").value),
      reason: document.querySelector("#fmsMaintenanceReason").value.trim()
    }
  });

  ui.fmsMaintenancePlanForm.reset();
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "План ТО создан.");
}

async function createFmsServiceWork() {
  await request("/api/v1/fms/service-works", {
    method: "POST",
    body: {
      vehicleId: ui.fmsServiceVehicleId.value || undefined,
      maintenancePlanId: ui.fmsServicePlanId.value || undefined,
      type: document.querySelector("#fmsServiceType").value,
      servicePoint: document.querySelector("#fmsServicePoint").value.trim() || undefined,
      startsAt: toIsoValue(document.querySelector("#fmsServiceStart").value),
      endsAt: toIsoValue(document.querySelector("#fmsServiceEnd").value),
      notes: document.querySelector("#fmsServiceNotes").value.trim() || undefined
    }
  });

  ui.fmsServiceWorkForm.reset();
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Сервисная работа создана.");
}

async function createFmsInspectionRecord() {
  await request("/api/v1/fms/inspections", {
    method: "POST",
    body: {
      vehicleId: ui.fmsInspectionVehicleId.value || undefined,
      serviceWorkId: ui.fmsInspectionServiceWorkId.value || undefined,
      inspectionType: document.querySelector("#fmsInspectionType").value,
      verdict: document.querySelector("#fmsInspectionVerdict").value,
      summary: document.querySelector("#fmsInspectionSummary").value.trim() || undefined
    }
  });

  ui.fmsInspectionForm.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Осмотр сохранен.");
}

async function applyFmsReleaseReadiness() {
  const vehicleId = ui.fmsReleaseVehicleId.value;
  if (!vehicleId) throw new Error("Выберите машину.");
  await request(`/api/v1/fms/vehicles/${vehicleId}/release-readiness`, {
    method: "POST",
    body: {
      status: document.querySelector("#fmsReleaseStatus").value,
      serviceWorkId: ui.fmsReleaseServiceWorkId.value || undefined,
      reason: document.querySelector("#fmsReleaseReason").value.trim() || undefined,
      validUntil: toIsoValue(document.querySelector("#fmsReleaseValidUntil").value),
      source: "manual_release"
    }
  });

  ui.fmsReleaseForm.reset();
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Готовность к выпуску обновлена.");
}

async function updateFmsServiceWorkStatus(serviceWorkId, status) {
  await request(`/api/v1/fms/service-works/${serviceWorkId}`, {
    method: "PATCH",
    body: { status }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Сервисная работа переведена в статус «${displayLabel(status)}».`);
}

async function updateOrganization() {
  await request("/api/v1/organizations/current", {
    method: "PATCH",
    body: {
      name: ui.organizationName.value,
      timezone: ui.organizationTimezone.value
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Организация обновлена.");
}

async function createUser() {
  const email = document.querySelector("#userEmail").value.trim();
  const fullName = document.querySelector("#userFullName").value.trim();
  const phone = document.querySelector("#userPhone").value.trim();
  const passwordInput = document.querySelector("#userPassword");
  const password = passwordInput.value.trim() || generateEmployeePassword();
  passwordInput.value = password;
  const roleCode = ui.userRole.value;

  const payload = await request("/api/v1/users", {
    method: "POST",
    body: {
      email,
      fullName,
      phone: phone || undefined,
      password,
      roleCodes: [roleCode]
    }
  });

  const createdUser = payload?.user ?? payload;
  const issued = payload?.issuedCredentials ?? {
    login: createdUser?.email ?? email,
    password
  };
  rememberIssuedCredentials({
    userId: createdUser?.id ?? "",
    fullName: createdUser?.fullName ?? fullName,
    login: issued.login ?? email,
    password: issued.password ?? password,
    roleCodes: createdUser?.roleCodes ?? [roleCode],
    createdAt: new Date().toISOString()
  });

  ui.userForm.reset();
  syncSelectOptions();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderIssuedCredentials();
  setBanner("success", "Сотрудник создан. Логин и пароль показаны в блоке «Выданные доступы».");
}

async function createInvitation() {
  await request("/api/v1/invitations", {
    method: "POST",
    body: {
      email: document.querySelector("#inviteEmail").value,
      roleCodes: [ui.inviteRole.value]
    }
  });

  ui.inviteForm.reset();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Приглашение отправлено.");
}

async function disableUser(userId) {
  await request(`/api/v1/users/${userId}/disable`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Пользователь отключен.");
}

async function revokeInvitation(invitationId) {
  await request(`/api/v1/invitations/${invitationId}/revoke`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Инвайт отозван.");
}

async function saveRole() {
  syncRoleEditorDraftFromForm();
  const draft = state.roleEditor;
  const name = draft.name.trim();
  const description = draft.description.trim();
  const permissions = Array.from(new Set(draft.permissions));

  if (!name) throw new Error("Укажите название должности.");
  if (!permissions.length) throw new Error("Выберите хотя бы одно право.");

  const payload = draft.code
    ? await request(`/api/v1/roles/${encodeURIComponent(draft.code)}`, {
        method: "PATCH",
        body: {
          name,
          description,
          permissions
        }
      })
    : await request("/api/v1/roles", {
        method: "POST",
        body: {
          name,
          description: description || undefined,
          permissions
        }
      });

  state.roleEditor = roleToEditorDraft(payload.data ?? payload);
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", draft.code ? "Должность обновлена." : "Должность создана.");
}

async function updateRoleStatus(roleCode, status) {
  const payload = await request(`/api/v1/roles/${encodeURIComponent(roleCode)}`, {
    method: "PATCH",
    body: { status }
  });
  state.roleEditor = roleToEditorDraft(payload.data ?? payload);
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", status === "archived" ? "Должность переведена в архив." : "Должность возвращена в работу.");
}

async function saveAdminModule() {
  const key = ui.adminModuleKey.value;
  if (!key) throw new Error("Выберите модуль.");
  await request(`/api/v1/admin-platform/modules/${encodeURIComponent(key)}`, {
    method: "PATCH",
    body: {
      minimumEdition: ui.adminModuleEdition.value,
      enabled: ui.adminModuleEnabled.checked,
      earlyAccessEnabled: ui.adminModuleEarlyAccess.checked
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  syncAdminModuleForm();
  setBanner("success", "Модуль обновлен.");
}

async function saveAdminFieldSchema() {
  const entityType = ui.adminFieldEntity.value;
  const fieldKey = ui.adminFieldKey.value;
  if (!entityType || !fieldKey) throw new Error("Выберите раздел и поле.");
  await request(`/api/v1/admin-platform/field-schemas/${encodeURIComponent(entityType)}/${encodeURIComponent(fieldKey)}`, {
    method: "PATCH",
    body: {
      visible: ui.adminFieldVisible.checked,
      required: ui.adminFieldRequired.checked,
      helpText: ui.adminFieldHelpText.value || undefined
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  syncAdminFieldSchemaForm();
  setBanner("success", "Настройка поля сохранена.");
}

async function createAdminServiceUser() {
  const payload = await request("/api/v1/admin-platform/service-users", {
    method: "POST",
    body: {
      name: document.querySelector("#adminServiceUserName").value,
      email: document.querySelector("#adminServiceUserEmail").value || undefined,
      systemId: ui.adminServiceUserSystemId.value || undefined,
      scopes: parseCsvList(document.querySelector("#adminServiceUserScopes").value)
    }
  });
  state.adminPlatform.issuedCredentials = payload.credentials ?? null;
  ui.adminServiceUserForm.reset();
  syncSelectOptions();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  state.adminPlatform.issuedCredentials = payload.credentials ?? null;
  renderAdminPlatform();
  setBanner("success", "Сервисный пользователь создан.");
}

async function rotateAdminServiceUser(serviceUserId) {
  const payload = await request(`/api/v1/admin-platform/service-users/${serviceUserId}/rotate`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  state.adminPlatform.issuedCredentials = payload.credentials ?? null;
  renderAdminPlatform();
  setBanner("success", "Пароль сервисного пользователя обновлен.");
}

async function disableAdminServiceUser(serviceUserId) {
  await request(`/api/v1/admin-platform/service-users/${serviceUserId}/disable`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Сервисный пользователь отключен.");
}

async function saveAdminBillingAccount() {
  await request("/api/v1/admin-platform/billing/account", {
    method: "PATCH",
    body: {
      edition: ui.adminBillingEdition.value,
      licenseStatus: ui.adminBillingStatus.value,
      licenseFrom: toDateValue(ui.adminBillingFrom.value),
      licenseTo: toDateValue(ui.adminBillingTo.value),
      seatsIncluded: toNumber(ui.adminBillingSeats.value),
      autoRenew: ui.adminBillingAutoRenew.checked,
      comment: ui.adminBillingComment.value || undefined
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderAdminPlatform();
  setBanner("success", "Служебные настройки обновлены.");
}

async function createAdminBillingDocument() {
  await request("/api/v1/admin-platform/billing/documents", {
    method: "POST",
    body: {
      kind: document.querySelector("#adminBillingDocumentKind").value,
      amount: toNumber(document.querySelector("#adminBillingDocumentAmount").value),
      periodFrom: toDateValue(document.querySelector("#adminBillingDocumentFrom").value),
      periodTo: toDateValue(document.querySelector("#adminBillingDocumentTo").value)
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderAdminPlatform();
  setBanner("success", "Расчетный документ создан.");
}

async function createAdminBillingPayment() {
  const documentId = ui.adminBillingPaymentDocumentId.value;
  if (!documentId) throw new Error("Выберите расчетный документ.");
  await request("/api/v1/admin-platform/billing/payments", {
    method: "POST",
    body: {
      documentId,
      amount: toNumber(document.querySelector("#adminBillingPaymentAmount").value),
      method: document.querySelector("#adminBillingPaymentMethod").value
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderAdminPlatform();
  setBanner("success", "Платеж сохранен.");
}

async function createAdminBillingWriteOff() {
  const documentId = ui.adminBillingWriteOffDocumentId.value;
  if (!documentId) throw new Error("Выберите расчетный документ.");
  await request("/api/v1/admin-platform/billing/write-offs", {
    method: "POST",
    body: {
      documentId,
      amount: toNumber(document.querySelector("#adminBillingWriteOffAmount").value),
      reason: document.querySelector("#adminBillingWriteOffReason").value || undefined
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderAdminPlatform();
  setBanner("success", "Списание сохранено.");
}

async function saveRegistryRecord() {
  const config = registryConfigs[state.activeRegistry];
  const body = readConfiguredForm(ui.registryForm, config.fields);
  if (state.registryEditingId && config.editable) {
    await request(`/api/v1/master-data/${state.activeRegistry}/${state.registryEditingId}`, {
      method: "PATCH",
      body
    });
  } else {
    await request(`/api/v1/master-data/${state.activeRegistry}`, {
      method: "POST",
      body
    });
  }

  state.registryEditingId = "";
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `${config.title} сохранены.`);
}

async function archiveRegistryRecord(id) {
  await request(`/api/v1/master-data/${state.activeRegistry}/${id}/archive`, {
    method: "POST",
    body: {}
  });

  if (state.registryEditingId === id) state.registryEditingId = "";
  if (state.carrierProfile.selectedCounterpartyId === id) state.carrierProfile = { selectedCounterpartyId: "", data: null, loading: false };
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Запись переведена в архив.");
}

async function openCarrierProfile(counterpartyId) {
  if (!counterpartyId) return;
  state.carrierProfile = { selectedCounterpartyId: counterpartyId, data: null, loading: true };
  renderRegistry();
  const data = await request(`/api/v1/carriers/${counterpartyId}/profile`);
  state.carrierProfile = { selectedCounterpartyId: counterpartyId, data, loading: false };
  renderRegistry();
}

async function recalculateCarrierQuality(counterpartyId) {
  if (!counterpartyId) return;
  const data = await request(`/api/v1/carriers/${counterpartyId}/quality/recalculate`, {
    method: "POST",
    body: {}
  });
  state.carrierProfile = { selectedCounterpartyId: counterpartyId, data, loading: false };
  renderRegistry();
  setBanner("success", "Качество перевозчика пересчитано.");
}

async function exportCurrentRegistry() {
  const rows = await request(`/api/v1/master-data/${state.activeRegistry}/export`);
  downloadTextFile(`${state.activeRegistry}.json`, "application/json", JSON.stringify(rows, null, 2));
  setBanner("success", "Экспорт справочника готов.");
}

async function createOrder() {
  const cargo = compactObject({
    name: readDynamicTextValue("cargo", "name", document.querySelector("#orderCargoName").value),
    weightKg: readDynamicNumberValue("cargo", "weightKg", document.querySelector("#orderCargoWeightKg").value),
    volumeM3: readDynamicNumberValue("cargo", "volumeM3", document.querySelector("#orderCargoVolumeM3").value),
    places: readDynamicNumberValue("cargo", "places", document.querySelector("#orderCargoPlaces").value),
    temperatureMode: readDynamicTextValue("cargo", "temperatureMode", document.querySelector("#orderCargoTemperatureMode").value),
    hazardClass: readDynamicTextValue("cargo", "hazardClass", document.querySelector("#orderCargoHazardClass").value)
  });
  const points = [
    { type: "loading", addressText: document.querySelector("#orderLoadingAddress").value.trim() },
    { type: "unloading", addressText: document.querySelector("#orderUnloadingAddress").value.trim() }
  ].filter((point) => point.addressText);
  const payload = await request("/api/v1/orders", {
    method: "POST",
    body: {
      number: readDynamicTextValue("order", "number", document.querySelector("#orderNumber").value),
      customerId: readDynamicTextValue("order", "customerId", ui.orderCustomerId.value),
      responsibleUserId: readDynamicTextValue("order", "responsibleUserId", ui.orderResponsibleUserId.value),
      plannedStartAt: readDynamicDateTimeValue("order", "plannedStartAt", document.querySelector("#orderPlannedStartAt").value),
      plannedEndAt: readDynamicDateTimeValue("order", "plannedEndAt", document.querySelector("#orderPlannedEndAt").value),
      priceAmount: readDynamicNumberValue("order", "priceAmount", document.querySelector("#orderPriceAmount").value),
      cargo: cargo ?? undefined,
      points
    }
  });

  ui.orderForm.reset();
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: false, silent: true });
  await selectOrder(payload.order.id);
  setBanner("success", `Заявка ${payload.order.number} создана.`);
}

async function selectOrder(orderId) {
  await loadSelectedOrderWorkspace(orderId);
  renderOrdersTable();
  renderSelectedOrder();
  renderOrderWorkspace();
  renderLoads();
}

async function openGlobalSearchResult(result) {
  const type = result?.type;
  const recordId = result?.recordId;
  if (!type || !recordId) return;

  if (type === "order") {
    state.activeOrderTab = "summary";
    window.location.hash = "#orders";
    await selectOrder(recordId);
  }

  if (type === "vehicle") {
    state.monitoring.filters.vehicleId = recordId;
    state.monitoring.selectedVehicleId = recordId;
    syncMonitoringFilterControls();
    window.location.hash = "#monitoring";
    renderMonitoring();
  }

  if (type === "driver") {
    state.activeRegistry = "drivers";
    state.registryEditingId = recordId;
    window.location.hash = "#directories";
    renderRegistry();
  }

  if (type === "counterparty") {
    state.activeRegistry = "counterparties";
    state.registryEditingId = recordId;
    window.location.hash = "#directories";
    renderRegistry();
  }

  state.globalSearch.open = false;
  renderGlobalSearch();
}

async function createLoadOrder() {
  const payload = await request("/api/v1/loads/orders", {
    method: "POST",
    body: compactObject({
      title: document.querySelector("#loadOrderTitle").value.trim(),
      contour: document.querySelector("#loadOrderContour").value,
      priceMode: ui.loadOrderPriceMode.value,
      priceAmount: toNumber(document.querySelector("#loadOrderPriceAmount").value),
      auctionStepAmount: ui.loadOrderPriceMode.value === "auction" ? toNumber(ui.loadOrderAuctionStep.value) : undefined,
      availableFrom: toIsoValue(document.querySelector("#loadOrderAvailableFrom").value),
      availableTo: toIsoValue(document.querySelector("#loadOrderAvailableTo").value),
      contactMasked: document.querySelector("#loadOrderContactMasked").value.trim() || undefined,
      notes: document.querySelector("#loadOrderNotes").value.trim() || undefined,
      cargo: compactObject({
        name: document.querySelector("#loadOrderCargoName").value.trim() || undefined,
        weightKg: toNumber(document.querySelector("#loadOrderCargoWeightKg").value)
      }),
      points: [
        {
          type: "loading",
          addressText: document.querySelector("#loadOrderLoadingAddress").value.trim()
        },
        {
          type: "unloading",
          addressText: document.querySelector("#loadOrderUnloadingAddress").value.trim()
        }
      ].filter((point) => point.addressText)
    })
  });

  ui.loadOrderForm.reset();
  document.querySelector("#loadOrderContour").value = "private_network";
  ui.loadOrderPriceMode.value = "fixed";
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: false, silent: true });
  await selectLoadOrder(payload.order.id);
  setBanner("success", `Внешний заказ ${payload.order.number} создан.`);
}

async function createLoadPartner() {
  const partner = await request("/api/v1/loads/partners", {
    method: "POST",
    body: compactObject({
      name: document.querySelector("#loadPartnerName").value.trim(),
      contour: document.querySelector("#loadPartnerContour").value,
      rating: toNumber(document.querySelector("#loadPartnerRating").value),
      contactName: document.querySelector("#loadPartnerContact").value.trim() || undefined,
      contactPhoneMasked: document.querySelector("#loadPartnerPhoneMasked").value.trim() || undefined
    })
  });

  ui.loadPartnerForm.reset();
  document.querySelector("#loadPartnerContour").value = "private_network";
  document.querySelector("#loadPartnerRating").value = "4.5";
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderLoads();
  setBanner("success", `Партнер ${partner.name} добавлен.`);
}

async function createLoadOffer() {
  const offer = await request("/api/v1/loads/offers", {
    method: "POST",
    body: compactObject({
      partnerOrganizationId: ui.loadOfferPartnerId.value || undefined,
      vehiclePlateNumber: document.querySelector("#loadOfferVehicle").value.trim() || undefined,
      driverName: document.querySelector("#loadOfferDriver").value.trim() || undefined,
      loadingCity: document.querySelector("#loadOfferLoadingCity").value.trim() || undefined,
      unloadingCity: document.querySelector("#loadOfferUnloadingCity").value.trim() || undefined,
      availableFrom: toIsoValue(document.querySelector("#loadOfferAvailableFrom").value),
      availableTo: toIsoValue(document.querySelector("#loadOfferAvailableTo").value),
      askAmount: toNumber(document.querySelector("#loadOfferAmount").value),
      trackingAvailable: document.querySelector("#loadOfferTrackingAvailable").checked
    })
  });

  ui.loadOfferForm.reset();
  setDefaultDateInputs();
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderLoads();
  setBanner("success", `Доступный транспорт ${lookupLoadOfferLabel(offer.id) || offer.id} добавлен.`);
}

async function selectLoadOrder(orderId) {
  await loadSelectedLoadOrder(orderId);
  renderLoads();
}

async function createLoadResponse() {
  if (!state.selectedLoadOrderId) throw new Error("Сначала выберите внешний заказ.");
  const responseKind = document.querySelector("#loadResponseKind").value;
  const response = await request(`/api/v1/loads/orders/${state.selectedLoadOrderId}/responses`, {
    method: "POST",
    body: compactObject({
      partnerOrganizationId: ui.loadResponsePartnerId.value || undefined,
      availableTransportOfferId: ui.loadResponseOfferId.value || undefined,
      kind: responseKind,
      priceAmount: toNumber(document.querySelector("#loadResponsePriceAmount").value),
      message: document.querySelector("#loadResponseMessage").value.trim() || undefined,
      trackingAvailable: document.querySelector("#loadResponseTrackingAvailable").checked
    })
  });

  ui.loadResponseForm.reset();
  document.querySelector("#loadResponseTrackingAvailable").checked = true;
  await refreshWorkspace({ preserveSelection: true, silent: true });
  await selectLoadOrder(state.selectedLoadOrderId);
  setBanner("success", `Отклик ${response.carrierName} создан.`);
}

async function watchSelectedLoadOrder() {
  if (!state.selectedLoadOrderId) throw new Error("Сначала выберите внешний заказ.");
  await request(`/api/v1/loads/orders/${state.selectedLoadOrderId}/watch`, {
    method: "POST",
    body: { note: "Добавлено из рабочего места загрузок" }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  renderLoads();
  setBanner("success", "Внешний заказ добавлен в избранные загрузки.");
}

async function generateLoadSelectionPlan() {
  if (!state.selectedLoadOrderId) throw new Error("Сначала выберите внешний заказ.");
  await request(`/api/v1/loads/orders/${state.selectedLoadOrderId}/selection-plans`, {
    method: "POST",
    body: { notes: "Подбор создан из рабочего места загрузок" }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  await selectLoadOrder(state.selectedLoadOrderId);
  setBanner("success", "Подбор перевозчика построен.");
}

async function selectLoadResponse(orderId, responseId) {
  await request(`/api/v1/loads/orders/${orderId}/select-response/${responseId}`, {
    method: "POST",
    body: { note: "Выбрано из рабочего места загрузок" }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  await selectLoadOrder(orderId);
  setBanner("success", "Перевозчик выбран.");
}

async function selectLoadPlanCandidate(planId, candidateId, candidateType) {
  await request(`/api/v1/loads/selection-plans/${planId}/select`, {
    method: "POST",
    body: {
      candidateId,
      candidateType,
      note: "Выбрано из рабочего места загрузок"
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  if (state.selectedLoadOrderId) await selectLoadOrder(state.selectedLoadOrderId);
  setBanner("success", "Кандидат в подборе выбран.");
}

async function convertSelectedLoadOrder() {
  const detail = state.loads.detail;
  if (!detail) throw new Error("Сначала выберите внешний заказ.");
  if (detail.order.convertedOrderId) {
    await openConvertedInternalOrder(detail.order.convertedOrderId);
    return;
  }
  const converted = await request(`/api/v1/loads/orders/${detail.order.id}/convert`, {
    method: "POST",
    body: { note: "Перенесено из рабочего места загрузок" }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  await selectLoadOrder(detail.order.id);
  setBanner("success", `Внешний заказ перенесен во внутреннюю заявку ${converted.internalOrder.order.number}.`);
}

async function openConvertedInternalOrder(orderId) {
  if (!orderId) throw new Error("Внутренняя заявка еще не создана.");
  window.location.hash = "#orders";
  await selectOrder(orderId);
  setBanner("success", `Открыта внутренняя заявка ${lookupOrderNumber(orderId) || orderId}.`);
}

async function saveOrderPoint(form) {
  const detail = requireSelectedOrderDetail();
  const body = compactObject({
    type: readDynamicTextValue("order_point", "type", readNamedFieldValue(form, "type")),
    addressText: readDynamicTextValue("order_point", "addressText", readNamedFieldValue(form, "addressText")),
    plannedArrivalFrom: readDynamicDateTimeValue("order_point", "plannedArrivalFrom", readNamedFieldValue(form, "plannedArrivalFrom")),
    plannedArrivalTo: readDynamicDateTimeValue("order_point", "plannedArrivalTo", readNamedFieldValue(form, "plannedArrivalTo")),
    contactName: readDynamicTextValue("order_point", "contactName", readNamedFieldValue(form, "contactName")),
    contactPhone: readDynamicTextValue("order_point", "contactPhone", readNamedFieldValue(form, "contactPhone"))
  });

  if (state.orderEditingPointId) {
    await request(`/api/v1/orders/${detail.order.id}/points/${state.orderEditingPointId}`, {
      method: "PATCH",
      body
    });
  } else {
    await request(`/api/v1/orders/${detail.order.id}/points`, {
      method: "POST",
      body
    });
  }

  state.orderEditingPointId = "";
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Точка маршрута сохранена.");
}

async function createOrderAssignment(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/assignments`, {
    method: "POST",
    body: {
      vehicleId: form.querySelector("[name='vehicleId']").value || undefined,
      trailerId: form.querySelector("[name='trailerId']").value || undefined,
      driverId: form.querySelector("[name='driverId']").value || undefined,
      validFrom: toIsoValue(form.querySelector("[name='validFrom']").value),
      validTo: toIsoValue(form.querySelector("[name='validTo']").value)
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Назначение создано.");
}

async function createOrderComment(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/comments`, {
    method: "POST",
    body: {
      body: form.querySelector("[name='body']").value
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Комментарий добавлен.");
}

async function updateSelectedOrderStatus() {
  const detail = requireSelectedOrderDetail();
  const select = document.querySelector("#selectedOrderStatus");
  await request(`/api/v1/orders/${detail.order.id}/status`, {
    method: "POST",
    body: {
      status: select.value
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Статус заявки обновлен.");
}

async function postOrderCommand(command, body = {}) {
  const detail = requireSelectedOrderDetail();
  const payload = await request(`/api/v1/orders/${detail.order.id}/${command}`, {
    method: "POST",
    body
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Действие выполнено для ${payload.order.number}.`);
}

async function calculateOrderRoute(form) {
  const detail = requireSelectedOrderDetail();
  const body = {
    profile: {
      vehicleType: form.querySelector("[name='vehicleType']").value || undefined,
      grossWeightKg: toNumber(form.querySelector("[name='grossWeightKg']").value),
      avoidTolls: form.querySelector("[name='avoidTolls']").checked
    }
  };

  await request(`/api/v1/orders/${detail.order.id}/routes/calculate`, {
    method: "POST",
    body
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Маршрут рассчитан.");
}

async function createRouteTemplate(form) {
  const detail = requireSelectedOrderDetail();
  const name = form.querySelector("[name='name']").value.trim();
  if (!name) throw new Error("Нужно указать название шаблона.");

  await request("/api/v1/route-templates", {
    method: "POST",
    body: {
      name,
      pointAddresses: detail.points.map((point) => ({
        type: point.type,
        addressText: point.addressText,
        lat: point.lat,
        lon: point.lon
      })),
      profile: {
        vehicleType: form.querySelector("[name='vehicleType']").value || undefined,
        grossWeightKg: toNumber(form.querySelector("[name='grossWeightKg']").value)
      }
    }
  });

  state.routeTemplates = await loadResource("/api/v1/route-templates", []);
  state.routeTemplatePreview = null;
  renderOrderWorkspace();
  setBanner("success", "Шаблон маршрута сохранен.");
}

async function calculateRouteTemplate(form) {
  const templateId = form.querySelector("[name='templateId']").value;
  if (!templateId) throw new Error("Выберите шаблон маршрута.");

  state.routeTemplatePreview = await request(`/api/v1/route-templates/${templateId}/calculate`, {
    method: "POST",
    body: {
      profile: {
        vehicleType: form.querySelector("[name='vehicleType']").value || undefined,
        grossWeightKg: toNumber(form.querySelector("[name='grossWeightKg']").value)
      }
    }
  });

  renderOrderWorkspace();
  setBanner("success", "Маршрут по шаблону рассчитан.");
}

async function approveRoute(routeId) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/routes/${routeId}/approve`, {
    method: "POST",
    body: {}
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Версия маршрута утверждена.");
}

async function connectOrderVehicleProvider(form) {
  const detail = requireSelectedOrderDetail();
  const assignment = detail.assignments.find((item) => item.vehicleId);
  if (!assignment?.vehicleId) throw new Error("Сначала назначьте автомобиль на заявку.");

  const connection = await request("/api/v1/tracking/provider-connections", {
    method: "POST",
    body: {
      provider: form.querySelector("[name='provider']").value,
      name: form.querySelector("[name='name']").value,
      username: form.querySelector("[name='username']").value,
      password: form.querySelector("[name='password']").value
    }
  });

  await request(`/api/v1/tracking/provider-connections/${connection.id}/test`, {
    method: "POST",
    body: {}
  });

  await request(`/api/v1/tracking/vehicles/${assignment.vehicleId}/connect-provider`, {
    method: "POST",
    body: {
      providerConnectionId: connection.id,
      externalTrackerId: form.querySelector("[name='externalTrackerId']").value,
      label: `${detail.order.number} tracker`
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Провайдер мониторинга подключен к машине.");
}

async function simulateMobileTrackPoint() {
  const detail = requireSelectedOrderDetail();
  const assignment = detail.assignments.find((item) => item.vehicleId);
  if (!assignment?.vehicleId) throw new Error("Для симуляции нужна assigned машина.");

  const firstPoint = detail.points.find((point) => typeof point.lat === "number" && typeof point.lon === "number");
  const routePoint = state.orderWorkspace.routes[0]?.geometry?.[0];
  const lat = routePoint?.lat ?? firstPoint?.lat ?? 55.751244;
  const lon = routePoint?.lon ?? firstPoint?.lon ?? 37.618423;

  await request("/api/v1/tracking/mobile", {
    method: "POST",
    body: {
      vehicleId: assignment.vehicleId,
      orderId: detail.order.id,
      lat,
      lon,
      speedKmh: 62,
      capturedAt: new Date().toISOString(),
      sensors: {
        ignition: true,
        speed: 62
      }
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Смоделирована мобильная координата.");
}

async function pullProviderTrack() {
  const detail = requireSelectedOrderDetail();
  const vehicleStatus = state.orderWorkspace.vehicleStatus;
  if (!vehicleStatus?.providerConnectionId) throw new Error("У машины нет подключенной системы мониторинга.");

  await request(`/api/v1/tracking/provider-connections/${vehicleStatus.providerConnectionId}/pull`, {
    method: "POST",
    body: {
      trackerId: vehicleStatus.trackerId,
      vehicleId: vehicleStatus.vehicleId,
      from: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
      to: new Date().toISOString()
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Координаты по заявке ${detail.order.number} обновлены.`);
}

async function evaluateExecution() {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/execution/orders/${detail.order.id}/evaluate`, {
    method: "POST",
    body: {
      at: new Date().toISOString()
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Контур исполнения пересчитан.");
}

async function generateOrderDocument(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/documents/orders/${detail.order.id}/generate`, {
    method: "POST",
    body: {
      type: form.querySelector("[name='type']").value,
      title: form.querySelector("[name='title']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Документ сформирован.");
}

async function uploadOrderAttachment(form) {
  const detail = requireSelectedOrderDetail();
  const fileInput = form.querySelector("[name='file']");
  const file = fileInput.files?.[0];
  if (!file) throw new Error("Нужно выбрать файл.");

  const base64 = await readFileAsBase64(file);
  const uploaded = await request("/api/v1/files", {
    method: "POST",
    body: {
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      byteSize: file.size,
      entityType: "order",
      entityId: detail.order.id,
      base64
    }
  });

  await request(`/api/v1/documents/orders/${detail.order.id}/attachments`, {
    method: "POST",
    body: {
      fileId: uploaded.id,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      byteSize: file.size,
      title: form.querySelector("[name='title']").value || file.name,
      type: "attachment"
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Файл загружен и привязан к заявке.");
}

async function createEdoConnection(form) {
  const connection = await request("/api/v1/documents/edo/connections", {
    method: "POST",
    body: {
      provider: form.querySelector("[name='provider']").value,
      name: form.querySelector("[name='name']").value,
      boxId: form.querySelector("[name='boxId']").value,
      login: form.querySelector("[name='login']").value,
      password: form.querySelector("[name='password']").value
    }
  });

  await request(`/api/v1/documents/edo/connections/${connection.id}/test`, {
    method: "POST",
    body: {}
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Подключение ЭДО создано и проверено.");
}

async function createCertificate(form) {
  const certificate = await request("/api/v1/documents/certificates", {
    method: "POST",
    body: {
      subjectName: form.querySelector("[name='subjectName']").value,
      thumbprint: form.querySelector("[name='thumbprint']").value,
      pin: form.querySelector("[name='pin']").value
    }
  });

  await request(`/api/v1/documents/certificates/${certificate.id}/check`, {
    method: "POST",
    body: {}
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Сертификат создан и проверен.");
}

async function sendDocumentToEdo(form) {
  const documentId = form.querySelector("[name='documentId']").value;
  const connectionId = form.querySelector("[name='connectionId']").value;
  if (!documentId) throw new Error("Выберите документ для отправки.");
  if (!connectionId) throw new Error("Выберите подключение ЭДО.");

  await request(`/api/v1/documents/${documentId}/edo/send`, {
    method: "POST",
    body: {
      connectionId,
      recipientInn: form.querySelector("[name='recipientInn']").value || undefined,
      recipientBoxId: form.querySelector("[name='recipientBoxId']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Документ отправлен в ЭДО.");
}

async function refreshDocumentEdoStatus(form) {
  const documentId = form.querySelector("[name='documentId']").value;
  if (!documentId) throw new Error("Выберите документ для обновления статуса.");

  await request(`/api/v1/documents/${documentId}/edo/status`, {
    method: "POST",
    body: {
      sendId: form.querySelector("[name='sendId']").value || undefined,
      providerStatus: form.querySelector("[name='providerStatus']").value
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Статус ЭДО обновлен.");
}

async function createOriginalDelivery(form) {
  const documentId = form.querySelector("[name='documentId']").value;
  if (!documentId) throw new Error("Для оригинала нужен исходный документ.");

  await request(`/api/v1/documents/${documentId}/originals`, {
    method: "POST",
    body: {
      provider: form.querySelector("[name='provider']").value,
      trackingNumber: form.querySelector("[name='trackingNumber']").value,
      plannedDeliveryDate: form.querySelector("[name='plannedDeliveryDate']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Отправка оригинала зарегистрирована.");
}

async function createOrderEtrn(form) {
  const detail = requireSelectedOrderDetail();
  const sourceDocumentId = form.querySelector("[name='sourceDocumentId']").value;
  if (!sourceDocumentId) throw new Error("Сначала создайте документ-источник.");

  await request(`/api/v1/documents/orders/${detail.order.id}/etrn`, {
    method: "POST",
    body: {
      sourceDocumentId,
      number: form.querySelector("[name='number']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "ЭТрН создан.");
}

async function signOrderEtrnTitle(form) {
  const title = findEtrnTitle(form.querySelector("[name='titleId']").value);
  const certificateId = form.querySelector("[name='certificateId']").value;
  if (!title) throw new Error("Выберите титул ЭТрН.");
  if (!certificateId) throw new Error("Выберите сертификат.");

  await request(`/api/v1/documents/etrn/${title.etrnId}/titles/${title.id}/sign`, {
    method: "POST",
    body: {
      certificateId
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Титул ЭТрН подписан.");
}

async function sendOrderEtrnTitle(form) {
  const title = findEtrnTitle(form.querySelector("[name='titleId']").value);
  const connectionId = form.querySelector("[name='connectionId']").value;
  if (!title) throw new Error("Выберите титул ЭТрН.");
  if (!connectionId) throw new Error("Выберите подключение ЭДО.");

  await request(`/api/v1/documents/etrn/${title.etrnId}/titles/${title.id}/send`, {
    method: "POST",
    body: {
      connectionId
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Титул ЭТрН отправлен оператору.");
}

async function refreshOrderEtrnStatus(form) {
  const etrnId = form.querySelector("[name='etrnId']").value;
  if (!etrnId) throw new Error("Выберите ЭТрН.");

  await request(`/api/v1/documents/etrn/${etrnId}/status`, {
    method: "POST",
    body: {
      sendId: form.querySelector("[name='sendId']").value || undefined,
      providerStatus: form.querySelector("[name='providerStatus']").value
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Статус ЭТрН обновлен.");
}

async function changeOrderPrice(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/price`, {
    method: "PATCH",
    body: {
      priceAmount: toNumber(form.querySelector("[name='priceAmount']").value),
      priceCurrency: form.querySelector("[name='priceCurrency']").value || "RUB",
      reason: "manual_update",
      comment: form.querySelector("[name='comment']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Цена заявки обновлена.");
}

async function addOrderExpense(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/expenses`, {
    method: "POST",
    body: {
      category: form.querySelector("[name='category']").value,
      amount: toNumber(form.querySelector("[name='amount']").value),
      currency: form.querySelector("[name='currency']").value || "RUB",
      description: form.querySelector("[name='description']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Расход добавлен.");
}

async function createOrderInvoice(form) {
  const detail = requireSelectedOrderDetail();
  await request(`/api/v1/orders/${detail.order.id}/invoices`, {
    method: "POST",
    body: {
      number: form.querySelector("[name='number']").value || undefined,
      amount: toNumber(form.querySelector("[name='amount']").value),
      currency: form.querySelector("[name='currency']").value || "RUB",
      dueAt: form.querySelector("[name='dueAt']").value || undefined
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Счет создан.");
}

async function registerInvoicePayment(form) {
  const invoiceId = form.querySelector("[name='invoiceId']").value;
  if (!invoiceId) throw new Error("Нет выбранного счета для оплаты.");

  await request(`/api/v1/invoices/${invoiceId}/payments`, {
    method: "POST",
    body: {
      amount: toNumber(form.querySelector("[name='amount']").value),
      currency: form.querySelector("[name='currency']").value || "RUB",
      paidAt: toIsoValue(form.querySelector("[name='paidAt']").value) || new Date().toISOString(),
      source: "manual"
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Платеж зарегистрирован.");
}

async function buildReportOnline() {
  const type = document.querySelector("#reportType").value.replace("-", "_");
  const query = buildQuery({
    from: document.querySelector("#reportFrom").value || undefined,
    to: document.querySelector("#reportTo").value || undefined
  });
  state.reports.result = await request(`/api/v1/reports/${reportPathMap[type]}${query}`);
  renderReports();
  setBanner("success", "Онлайн-отчет построен.");
}

async function queueReportJob() {
  const type = document.querySelector("#reportType").value.replace("-", "_");
  const job = await request("/api/v1/reports/jobs", {
    method: "POST",
    body: {
      type,
      from: document.querySelector("#reportFrom").value || undefined,
      to: document.querySelector("#reportTo").value || undefined
    }
  });

  state.reports.lastJob = await request(`/api/v1/reports/jobs/${job.id}/run`, {
    method: "POST",
    body: {}
  });
  renderReports();
  setBanner("success", "Очередной отчет выполнен.");
}

async function exportReport() {
  const type = document.querySelector("#reportType").value.replace("-", "_");
  const query = buildQuery({
    from: document.querySelector("#reportFrom").value || undefined,
    to: document.querySelector("#reportTo").value || undefined
  });
  const payload = await request(`/api/v1/reports/${reportPathMap[type]}/export${query}`);
  downloadBase64File(payload.filename, payload.contentType, payload.base64);
  setBanner("success", "XLS выгрузка подготовлена.");
}

async function createIntegrationSystem() {
  await request("/api/v1/integrations/systems", {
    method: "POST",
    body: {
      code: document.querySelector("#integrationCode").value,
      name: document.querySelector("#integrationName").value,
      type: document.querySelector("#integrationType").value,
      transport: document.querySelector("#integrationTransport").value,
      baseUrl: document.querySelector("#integrationBaseUrl").value || undefined,
      authType: document.querySelector("#integrationAuthType").value,
      settings: {
        source: "web_admin_platform"
      }
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Интеграционная система создана.");
}

async function createIntegrationProvider() {
  await request("/api/v1/integrations/delivery/providers", {
    method: "POST",
    body: {
      code: document.querySelector("#integrationProviderCode").value,
      name: document.querySelector("#integrationProviderName").value,
      channel: document.querySelector("#integrationProviderChannel").value,
      transport: "api",
      baseUrl: document.querySelector("#integrationProviderBaseUrl").value || undefined,
      authType: document.querySelector("#integrationProviderAuthType").value,
      secret: document.querySelector("#integrationProviderSecret")?.value || "change-me",
      status: "active",
      settings: {
        source: "web_integrations_workspace"
      }
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Канал отправки создан.");
}

async function runImportTask() {
  const system = requireIntegrationSystem();
  const sampleOrder = state.orders[0];
  const rows = sampleOrder
    ? [
        {
          externalId: `ext-${sampleOrder.id}`,
          number: `${sampleOrder.number}-EXT`,
          customerName: lookupCounterpartyName(sampleOrder.customerId) || "Импортированный заказчик",
          priceAmount: sampleOrder.priceAmount,
          priceCurrency: sampleOrder.priceCurrency,
          points: state.orderWorkspace.detail?.order?.id === sampleOrder.id
            ? state.orderWorkspace.detail.points.map((point) => ({
                type: point.type,
                addressText: point.addressText
              }))
            : [
                { type: "loading", addressText: "Москва, склад" },
                { type: "unloading", addressText: "Казань, терминал" }
              ]
        }
      ]
    : [
        {
          externalId: `ext-${Date.now()}`,
          number: `EXT-${Date.now()}`,
          customerName: "Импортированный заказчик",
          priceAmount: 54000,
          priceCurrency: "RUB",
          points: [
            { type: "loading", addressText: "Москва, склад" },
            { type: "unloading", addressText: "Нижний Новгород, терминал" }
          ]
        }
      ];

  const task = await request(`/api/v1/integrations/systems/${system.id}/import/orders`, {
    method: "POST",
    body: { rows }
  });
  await request(`/api/v1/integrations/tasks/${task.id}/run`, { method: "POST", body: {} });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Импорт заявок выполнен.");
}

async function runExportTask() {
  const system = requireIntegrationSystem();
  const orderId = state.selectedOrderId || state.orders[0]?.id;
  const task = await request(`/api/v1/integrations/systems/${system.id}/export/order_statuses`, {
    method: "POST",
    body: {
      orderIds: orderId ? [orderId] : undefined
    }
  });
  await request(`/api/v1/integrations/tasks/${task.id}/run`, { method: "POST", body: {} });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Экспорт статусов заявок выполнен.");
}

async function runExistingIntegrationTask(taskId) {
  await request(`/api/v1/integrations/tasks/${taskId}/run`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Задача интеграции запущена.");
}

async function retryExistingIntegrationTask(taskId) {
  await request(`/api/v1/integrations/tasks/${taskId}/retry`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Retry создан для задачи интеграции.");
}

async function testIntegrationProvider(providerId) {
  await request(`/api/v1/integrations/delivery/providers/${providerId}/test`, {
    method: "POST",
    body: {
      recipient: state.me?.email || "ops@company.local",
      title: "Проверка канала Лайнер CRM",
      subject: "Проверка канала Лайнер CRM",
      body: "Operator health check"
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Проверка канала выполнена.");
}

async function sendIntegrationProvider(providerId) {
  await request(`/api/v1/integrations/delivery/providers/${providerId}/send`, {
    method: "POST",
    body: {
      recipient: state.me?.email || "ops@company.local",
      title: "Сообщение оператора",
      subject: "Сообщение оператора",
      body: "Operator delivery send",
      idempotencyKey: `web-send:${providerId}:${Date.now()}`
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Сообщение отправлено через канал.");
}

async function replayIntegrationDeadLetter(deadLetterId, sourceType) {
  const payload = await request(`/api/v1/integrations/dead-letters/${deadLetterId}/replay`, {
    method: "POST",
    body: sourceType === "delivery_attempt"
      ? {
          recipient: state.me?.email || "ops@company.local",
          idempotencyKey: `web-replay:${deadLetterId}:${Date.now()}`
        }
      : {
          idempotencyKey: `web-replay:${deadLetterId}:${Date.now()}`
        }
  });
  if (payload.task?.id) {
    await request(`/api/v1/integrations/tasks/${payload.task.id}/run`, {
      method: "POST",
      body: {}
    });
  }
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Ошибка обмена отправлена на повторную обработку.");
}

async function saveCommunicationSettings() {
  const topic = ui.communicationSettingsTopic.value;
  await request(`/api/v1/communications/settings/${topic}`, {
    method: "PATCH",
    body: {
      browserEnabled: document.querySelector("#communicationBrowserEnabled").checked,
      mobileEnabled: document.querySelector("#communicationMobileEnabled").checked,
      emailEnabled: document.querySelector("#communicationEmailEnabled").checked,
      pushEnabled: document.querySelector("#communicationPushEnabled").checked,
      quietHoursEnabled: document.querySelector("#communicationQuietHoursEnabled").checked,
      quietHoursFrom: document.querySelector("#communicationQuietHoursFrom").value,
      quietHoursTo: document.querySelector("#communicationQuietHoursTo").value
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Настройки topic ${topic} сохранены.`);
}

async function saveCommunicationRule() {
  const code = document.querySelector("#communicationRuleCode").value;
  await request(`/api/v1/communications/rules/${code}`, {
    method: "PATCH",
    body: {
      enabled: document.querySelector("#communicationRuleEnabled").checked,
      channels: parseCsvList(document.querySelector("#communicationRuleChannels").value),
      assignRoleCodes: parseCsvList(document.querySelector("#communicationRuleRoles").value),
      assignUserIds: parseCsvList(document.querySelector("#communicationRuleUsers").value),
      delayThresholdMin: Number(document.querySelector("#communicationRuleDelayThreshold").value || 0),
      overdueGraceMin: Number(document.querySelector("#communicationRuleOverdueGrace").value || 0)
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Rule ${code} обновлено.`);
}

async function createCommunicationSchedule() {
  const title = document.querySelector("#communicationScheduleTitle").value;
  await request("/api/v1/communications/schedules", {
    method: "POST",
    body: {
      type: document.querySelector("#communicationScheduleType").value,
      title,
      recipientUserIds: [ui.communicationScheduleRecipient.value].filter(Boolean),
      channels: parseCsvList(document.querySelector("#communicationScheduleChannels").value),
      weekday: Number(document.querySelector("#communicationScheduleWeekday").value || 0),
      hour: Number(document.querySelector("#communicationScheduleHour").value || 0),
      minute: Number(document.querySelector("#communicationScheduleMinute").value || 0)
    }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Schedule ${title || "assistant"} создан.`);
}

async function runCommunicationSchedule(scheduleId) {
  await request(`/api/v1/communications/schedules/${scheduleId}/run`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Assistant schedule выполнен.");
}

async function openCommunicationThread() {
  const thread = await request("/api/v1/communications/threads/ensure", {
    method: "POST",
    body: {
      scopeType: ui.communicationScopeType.value,
      scopeId: ui.communicationScopeId.value,
      title: document.querySelector("#communicationThreadTitle").value || undefined
    }
  });
  state.communications.threads = await loadResource("/api/v1/communications/threads", []);
  state.communications.activeThreadId = thread.id;
  state.communications.activeThread = thread;
  state.communications.messages = await loadResource(`/api/v1/communications/threads/${thread.id}/messages`, []);
  renderCommunications();
  setBanner("success", `Чат «${thread.title}» открыт.`);
}

async function openCommunicationThreadFromButton(button) {
  ui.communicationScopeType.value = button.dataset.scopeType || "order";
  syncCommunicationScopeOptions();
  ui.communicationScopeId.value = button.dataset.scopeId || "";
  await openCommunicationThread();
}

async function sendCommunicationMessage() {
  if (!state.communications.activeThreadId) {
    throw new Error("Сначала откройте чат.");
  }
  const filename = document.querySelector("#communicationAttachmentFilename").value.trim();
  const attachments = filename
    ? [{
        filename,
        contentType: document.querySelector("#communicationAttachmentType").value || "text/plain",
        byteSize: Number(document.querySelector("#communicationAttachmentSize").value || 0)
      }]
    : [];
  await request(`/api/v1/communications/threads/${state.communications.activeThreadId}/messages`, {
    method: "POST",
    body: {
      body: document.querySelector("#communicationMessageBody").value,
      attachments
    }
  });
  state.communications.messages = await loadResource(`/api/v1/communications/threads/${state.communications.activeThreadId}/messages`, []);
  state.communications.inbox = await loadResource("/api/v1/communications/inbox", []);
  document.querySelector("#communicationMessageBody").value = "";
  document.querySelector("#communicationAttachmentFilename").value = "";
  renderCommunications();
  setBanner("success", "Сообщение отправлено в чат.");
}

async function markCommunicationDeliveryRead(deliveryId) {
  await request(`/api/v1/communications/inbox/${deliveryId}/read`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
}

async function closeCommunicationTask(taskId) {
  await request(`/api/v1/communications/tasks/${taskId}/close`, {
    method: "POST",
    body: { reason: "Закрыто из рабочего кабинета" }
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Rule task закрыт.");
}

async function markNotificationRead(notificationId) {
  await request(`/api/v1/notifications/${notificationId}/read`, {
    method: "POST",
    body: {}
  });
  await refreshWorkspace({ preserveSelection: true, silent: true });
}

async function searchSupportAudit() {
  if (!hasPermission("support.read")) throw new Error("Недостаточно прав для журнала поддержки.");
  const query = new URLSearchParams();
  if (ui.supportAuditAction.value.trim()) query.set("action", ui.supportAuditAction.value.trim());
  if (ui.supportAuditEntityType.value.trim()) query.set("entityType", ui.supportAuditEntityType.value.trim());
  if (ui.supportAuditEntityId.value.trim()) query.set("entityId", ui.supportAuditEntityId.value.trim());
  if (ui.supportAuditActorUserId.value.trim()) query.set("actorUserId", ui.supportAuditActorUserId.value.trim());
  query.set("limit", "30");
  state.support.audit = await loadDirect(`/api/v1/support/audit?${query.toString()}`, createEmptySupportState().audit);
  renderSupport();
}

async function createStartQuickSetup() {
  await request("/api/v1/start/quick-setup", {
    method: "POST",
    body: compactObject({
      vehicle: compactObject({
        plateNumber: document.querySelector("#startVehiclePlate").value.trim(),
        brand: document.querySelector("#startVehicleBrand").value.trim(),
        model: document.querySelector("#startVehicleModel").value.trim()
      }),
      driver: compactObject({
        fullName: document.querySelector("#startDriverName").value.trim(),
        phone: document.querySelector("#startDriverPhone").value.trim()
      }),
      customer: compactObject({
        name: document.querySelector("#startCustomerName").value.trim(),
        inn: document.querySelector("#startCustomerInn").value.trim()
      }),
      addresses: [
        { label: "Загрузка", addressText: document.querySelector("#startAddressLoading").value.trim(), usage: "loading" },
        { label: "Выгрузка", addressText: document.querySelector("#startAddressUnloading").value.trim(), usage: "unloading" }
      ].filter((item) => item.addressText)
    })
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Быстрый старт заполнен: машина, водитель, клиент и адреса синхронизированы.");
}

async function createStartFirstOrder() {
  const payload = await request("/api/v1/start/first-order", {
    method: "POST",
    body: compactObject({
      customerName: document.querySelector("#startOrderCustomerName").value.trim(),
      cargoName: document.querySelector("#startOrderCargoName").value.trim(),
      loadingAddress: document.querySelector("#startOrderLoadingAddress").value.trim(),
      unloadingAddress: document.querySelector("#startOrderUnloadingAddress").value.trim(),
      priceAmount: toNumber(document.querySelector("#startOrderPriceAmount").value),
      vehicleId: ui.startOrderVehicleId.value || undefined,
      driverId: ui.startOrderDriverId.value || undefined,
      saveAddresses: document.querySelector("#startOrderSaveAddresses").checked
    })
  });

  state.selectedOrderId = payload.order.order.id;
  window.localStorage.setItem(storageKeys.selectedOrderId, state.selectedOrderId);
  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", `Первая заявка ${payload.order.order.number} создана.`);
}

async function createStartDocument() {
  const orderId = ui.startDocumentOrderId.value;
  if (!orderId) throw new Error("Выберите заявку для документа.");
  await request(`/api/v1/start/orders/${orderId}/document`, {
    method: "POST",
    body: {
      type: document.querySelector("#startDocumentType").value,
      createInvoice: document.querySelector("#startDocumentCreateInvoice").checked
    }
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Документ и финансовая сводка CR Start обновлены.");
}

async function loadStartReturnLoads() {
  const orderId = ui.startReturnOrderId.value;
  if (!orderId) throw new Error("Выберите заявку для подбора возврата.");
  state.start.returnLoads = await loadResource(`/api/v1/start/orders/${orderId}/return-loads`, []);
  renderStart();
}

async function createMonitoringProviderConnection() {
  const provider = ui.monitoringProvider.value;
  const metadata = monitoringProviderCatalog.find((item) => item.code === provider);
  if (metadata && !metadata.supported) {
    throw new Error(`${metadata.label} есть в каталоге подключений, но сейчас доступно только подключение Wialon.`);
  }

  const authType = ui.monitoringProviderAuthType.value;
  const tokenAuth = authType === "api_token";

  const connection = await request("/api/v1/tracking/provider-connections", {
    method: "POST",
    body: compactObject({
      provider,
      name: document.querySelector("#monitoringProviderName").value.trim(),
      authType,
      baseUrl: ui.monitoringProviderUrl.value.trim(),
      username: tokenAuth ? undefined : ui.monitoringProviderUsername.value.trim(),
      password: tokenAuth ? undefined : ui.monitoringProviderPassword.value,
      token: tokenAuth ? ui.monitoringProviderToken.value.trim() : undefined
    })
  });

  await request(`/api/v1/tracking/provider-connections/${connection.id}/test`, {
    method: "POST",
    body: {}
  });

  await refreshWorkspace({ preserveSelection: true, silent: true });
  setBanner("success", "Система мониторинга подключена и проверена.");
}

function syncMonitoringFilters() {
  state.monitoring.filters = {
    logistId: ui.monitoringLogistFilter.value,
    vehicleId: ui.monitoringVehicleFilter.value,
    vehicleType: ui.monitoringVehicleTypeFilter.value.trim(),
    trailerType: ui.monitoringTrailerTypeFilter.value.trim(),
    onlyMine: ui.monitoringOnlyMine.checked,
    roadDrying: ui.monitoringRoadDrying.checked
  };
  renderMonitoring();
}

async function downloadFileContent(fileId) {
  const payload = await request(`/api/v1/files/${fileId}/content`);
  downloadBase64File(payload.file.filename, payload.file.contentType, payload.base64);
}

async function loadRolePermissionCatalog() {
  if (!hasPermission("roles.manage")) return createEmptyRolePermissionCatalog();
  const payload = await loadDirect("/api/v1/permissions", createEmptyRolePermissionCatalog());
  const permissions = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];
  return {
    permissions: Array.from(new Set(permissions.filter(Boolean))),
    blocks: Array.isArray(payload?.blocks) ? payload.blocks : []
  };
}

async function loadResource(path, fallback) {
  const payload = await loadDirect(path, null);
  if (!payload) return fallback;
  if (Array.isArray(payload)) return payload;
  if ("data" in payload && Array.isArray(payload.data)) return payload.data;
  return payload.data ?? fallback;
}

async function loadDirect(path, fallback) {
  try {
    return await request(path);
  } catch (error) {
    if (state.workspaceStatus.loading && Number(error?.status || 0) !== 403) {
      state.workspaceStatus.partialErrors = [
        ...(state.workspaceStatus.partialErrors || []),
        {
          path,
          message: localizeInterfaceError(error)
        }
      ];
    }
    return fallback;
  }
}

async function request(path, { method = "GET", body } = {}) {
  return sessionClient.request(path, { method, body });
}

async function runTask(label, task) {
  try {
    await task();
  } catch (error) {
    const message = localizeInterfaceError(error);
    setBanner("error", `${label}: ${message}`);
  }
}

function localizeInterfaceError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const payloadCode = error?.payload?.error?.code ?? "";
  const status = Number(error?.status || error?.payload?.error?.statusCode || 0);
  const normalized = message.trim();
  const codeMessages = {
    AUTH_FAILED: "Неверный логин или пароль.",
    RATE_LIMITED: "Слишком много попыток. Подождите и попробуйте еще раз.",
    MODULE_DISABLED: "Этот раздел сейчас отключен.",
    START_ORGANIZATION_NAME_REQUIRED: "Укажите название организации.",
    START_ADMIN_EMAIL_REQUIRED: "Укажите почту руководителя.",
    START_ADMIN_NAME_REQUIRED: "Укажите ФИО руководителя.",
    START_ADMIN_PASSWORD_REQUIRED: "Укажите пароль руководителя.",
    START_ADDRESS_TEXT_REQUIRED: "Укажите адрес.",
    START_LOADING_ADDRESS_REQUIRED: "Укажите адрес погрузки.",
    START_UNLOADING_ADDRESS_REQUIRED: "Укажите адрес выгрузки.",
    START_RETURN_CITY_UNKNOWN: "Для подбора обратной загрузки укажите город выгрузки.",
    START_ORDER_NOT_FOUND: "Заявка не найдена.",
    START_COMPANY_REGISTRY_MISMATCH: "Проверьте реквизиты компании по данным ФНС.",
    DYNAMIC_FIELD_REQUIRED: "Заполните обязательное поле формы."
  };
  const exactMessages = {
    "Invalid credentials": "Неверный логин или пароль.",
    "email and password are required": "Укажите логин и пароль.",
    "organizationName, legalName, inn, ogrn, legalAddress, adminEmail, adminFullName and adminPassword are required": "Заполните название компании, ИНН, ОГРН, юридический адрес, почту, ФИО и пароль руководителя.",
    "inn must be a valid 10-digit legal INN or 12-digit individual entrepreneur INN": "ИНН должен быть корректным: 10 цифр для юрлица или 12 цифр для ИП.",
    "ogrn must be a valid 13-digit OGRN for legal entities or 15-digit OGRNIP for individual entrepreneurs": "ОГРН должен быть корректным: 13 цифр для юрлица или 15 цифр для ИП.",
    "inn and ogrn must describe the same organization type": "ИНН и ОГРН должны относиться к одному типу компании: юрлицо или ИП.",
    "kpp must be a valid 9-digit KPP for legal entities": "КПП юрлица должен содержать 9 цифр и быть похожим на реальный КПП.",
    "kpp must be empty for individual entrepreneurs": "Для ИП поле КПП должно быть пустым.",
    "official FNS EGRUL/EGRIP verification is not configured": "Проверка ФНС не настроена.",
    "inn or ogrn is required for official FNS EGRUL/EGRIP verification": "Для проверки ФНС нужен ИНН или ОГРН.",
    "official FNS EGRUL/EGRIP registry is unavailable; try again later": "Реестр ФНС сейчас недоступен. Попробуйте позже.",
    "company requisites were not found in official FNS EGRUL/EGRIP registry": "Компания с такими реквизитами не найдена в реестре ФНС.",
    "official FNS EGRUL/EGRIP registry marks this company as inactive": "По данным ФНС компания не действует.",
    "kpp does not match official FNS EGRUL data for this INN/OGRN": "КПП не совпадает с данными ФНС для этого ИНН/ОГРН.",
    "legalName does not match official FNS EGRUL/EGRIP data for this INN/OGRN": "Название компании не совпадает с данными ФНС для этого ИНН/ОГРН."
  };

  if (codeMessages[payloadCode]) return codeMessages[payloadCode];
  if (exactMessages[normalized]) return exactMessages[normalized];
  if (/missing permission|permission|forbidden|not allowed/i.test(normalized)) return "Недостаточно прав для этого действия.";
  if (/invalid credentials|auth failed/i.test(normalized)) return "Неверный логин или пароль.";
  if (/not found/i.test(normalized)) return "Нужная запись не найдена.";
  if (/already exists|duplicate/i.test(normalized)) return "Такая запись уже есть.";
  if (/expired|revoked/i.test(normalized)) return "Срок действия истек. Повторите вход или создайте новый доступ.";
  if (/disabled|blocked|suspended/i.test(normalized)) return "Действие сейчас недоступно.";
  if (/(^|\s)([\w.]+\s+)?is required|must be|required|invalid|cannot|should|failed/i.test(normalized)) {
    return "Проверьте заполненные поля и повторите действие.";
  }
  if (/^HTTP\s+\d{3}$/i.test(normalized)) return "Сервер не смог выполнить запрос. Попробуйте еще раз.";
  if (status === 400) return "Проверьте заполненные поля и повторите действие.";
  if (status === 401) return "Войдите в систему заново.";
  if (status === 403) return "Недостаточно прав для этого действия.";
  if (status === 404) return "Нужная запись не найдена.";
  if (status === 409) return "Действие конфликтует с текущими данными. Обновите экран и попробуйте еще раз.";
  if (status === 429) return "Слишком много попыток. Подождите и попробуйте еще раз.";
  if (status >= 500) return "Сервер не смог выполнить запрос. Попробуйте еще раз.";
  if (!/[а-яё]/i.test(normalized) && /[a-z]/i.test(normalized)) return "Не удалось выполнить действие. Проверьте данные и попробуйте еще раз.";
  return normalized;
}

function renderAll() {
  syncNavigationVisibility();
  renderSession();
  renderTopbarCounters();
  renderGlobalSearch();
  renderStart();
  renderRoleWorkspace();
  renderOverview();
  renderCommercialOffice();
  renderMonitoring();
  renderTeam();
  renderAdminPlatform();
  renderRegistry();
  renderPlanning();
  renderFms();
  renderOrdersTable();
  renderSelectedOrder();
  renderOrderWorkspace();
  renderLoads();
  renderReports();
  renderIntegrations();
  renderCommunications();
  renderSupport();
  renderActivity();
  syncPermissionBoundControls();
  syncNavigationVisibility();
}

function renderSession() {
  ui.sidebarSession.textContent = state.me
    ? `${state.me.fullName}\n${state.organization?.name ?? "Организация"}`
    : "Войдите в рабочее пространство.";

  if (!state.me) {
    ui.sessionSummary.hidden = true;
    ui.sessionSummary.innerHTML = "";
    return;
  }

  ui.sessionSummary.hidden = false;
  const organizationDetails = [
    state.organization?.name,
    state.organization?.inn ? `ИНН ${state.organization.inn}` : "",
    state.organization?.kpp ? `КПП ${state.organization.kpp}` : "",
    state.organization?.ogrn ? `ОГРН ${state.organization.ogrn}` : "",
    state.organization?.timezone,
    formatRoleCodes(state.me.roleCodes || [])
  ].filter(Boolean);
  ui.sessionSummary.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>${escapeHtml(state.me.fullName)}</strong>
        ${renderStatusBadge(state.me.status, statusTone(state.me.status))}
      </div>
      <p>${escapeHtml(state.me.email)}</p>
      <div class="meta-line">
        ${organizationDetails.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
      </div>
    </div>
  `;
}

function renderTopbarCounters() {
  const unread = state.communications.inbox.filter((item) => !item.readAt).length;
  const openTasks = state.communications.tasks.filter((item) => item.status === "open").length;
  const openSupportAlerts = state.support.alerts.length;
  ui.topbarCounters.textContent = state.me
    ? `Заявки: ${state.orders.length} · Уведомления: ${unread} · Задачи: ${openTasks} · Поддержка: ${openSupportAlerts}`
    : "Показатели рабочего пространства появятся после входа.";
}

function renderGlobalSearch() {
  ui.globalSearchInput.value = state.globalSearch.query;
  state.globalSearch.results = buildGlobalSearchResults(state.globalSearch.query);
  const shouldShow = Boolean(state.me && state.globalSearch.open && state.globalSearch.query.trim());
  ui.globalSearchResults.hidden = !shouldShow;
  if (!shouldShow) {
    ui.globalSearchResults.innerHTML = "";
    return;
  }

  ui.globalSearchResults.innerHTML = state.globalSearch.results.length
    ? state.globalSearch.results.map((result) => `
        <button
          type="button"
          class="search-result"
          data-action="global-search-open"
          data-kind="${escapeAttribute(result.type)}"
          data-id="${escapeAttribute(result.recordId)}"
        >
          <span class="search-result-badge">${escapeHtml(result.badge)}</span>
          <strong>${escapeHtml(result.title)}</strong>
          <span>${escapeHtml(result.meta)}</span>
        </button>
      `).join("")
    : `<div class="search-empty">Совпадений в текущем рабочем состоянии нет.</div>`;
}

function buildGlobalSearchResults(rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!state.me || !query) return [];
  const results = [];

  state.orders.forEach((order) => {
    const score = scoreSearchMatch(query, [
      order.number,
      order.cargo?.name,
      lookupCounterpartyName(order.customerId),
      displayLabel(order.status)
    ], [order.number, order.cargo?.name]);
    if (!score) return;
    results.push({
      type: "order",
      recordId: order.id,
      badge: "Рейс",
      title: order.number || "Без номера",
      meta: compactText(order.cargo?.name || "Без груза", "·", lookupCounterpartyName(order.customerId) || "Без контрагента"),
      score
    });
  });

  state.masterData.drivers.forEach((driver) => {
    const location = state.monitoring.locations.find((item) => item.driver?.id === driver.id);
    const score = scoreSearchMatch(query, [
      driver.fullName,
      driver.phone,
      location?.vehicle?.plateNumber,
      location?.activeOrder?.number
    ], [driver.fullName, driver.phone]);
    if (!score) return;
    results.push({
      type: "driver",
      recordId: driver.id,
      badge: "Водитель",
      title: driver.fullName || "Без имени",
      meta: compactText(driver.phone || "Телефон не указан", "·", location?.vehicle?.plateNumber || "Без машины"),
      score
    });
  });

  state.masterData.counterparties.forEach((counterparty) => {
    const typeLabel = displayLabel(counterparty.type || "counterparty");
    const score = scoreSearchMatch(query, [
      counterparty.name,
      counterparty.inn,
      counterparty.kpp,
      typeLabel,
      counterparty.contactName,
      counterparty.contactPhone
    ], [counterparty.name, counterparty.inn]);
    if (!score) return;
    results.push({
      type: "counterparty",
      recordId: counterparty.id,
      badge: counterparty.type === "carrier" ? "Перевозчик" : "Контрагент",
      title: counterparty.name || "Без названия",
      meta: compactText(typeLabel, "·", counterparty.inn ? `ИНН ${counterparty.inn}` : "ИНН не указан"),
      score
    });
  });

  state.masterData.vehicles.forEach((vehicle) => {
    const location = getMonitoringLocationByVehicleId(vehicle.id);
    const score = scoreSearchMatch(query, [
      vehicle.plateNumber,
      vehicle.brand,
      vehicle.model,
      vehicle.vehicleType,
      location?.connectionStatus?.provider,
      location?.tracker?.label,
      location?.driver?.fullName,
      location?.activeOrder?.number,
      location?.activeOrder?.cargoName,
      location?.destination?.addressText
    ], [vehicle.plateNumber, compactText(vehicle.brand, vehicle.model)]);
    if (!score) return;
    results.push({
      type: "vehicle",
      recordId: vehicle.id,
      badge: location?.latestPoint ? "На карте" : "Машина",
      title: vehicle.plateNumber || "Без номера",
      meta: compactText(
        compactText(vehicle.brand, vehicle.model) || "Машина",
        "·",
        location?.activeOrder?.number || location?.destination?.addressText || displayLabel(vehicle.status)
      ),
      score: score + (location?.latestPoint ? 2 : 0)
    });
  });

  return results
    .sort((left, right) => right.score - left.score || left.title.localeCompare(right.title, "ru"))
    .slice(0, 10);
}

function normalizeSearchText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function scoreSearchMatch(query, haystackParts, priorityParts = []) {
  const tokens = query.split(" ").filter(Boolean);
  if (!tokens.length) return 0;
  const haystack = normalizeSearchText(haystackParts.filter(Boolean).join(" "));
  if (!haystack) return 0;
  if (!tokens.every((token) => haystack.includes(token))) return 0;

  const primary = normalizeSearchText(priorityParts.filter(Boolean).join(" "));
  return tokens.reduce((score, token) => {
    if (primary.startsWith(token)) return score + 8;
    if (primary.includes(token)) return score + 5;
    return score + 2;
  }, 0);
}

function renderStart() {
  if (!state.me) {
    ui.startSummary.innerHTML = "";
    ui.startSteps.innerHTML = `<div class="empty-state">Войдите в кабинет, чтобы пройти быстрый старт.</div>`;
    ui.startFinanceDashboard.innerHTML = "";
    ui.startSavedAddresses.innerHTML = "";
    ui.startReturnLoads.innerHTML = "";
    return;
  }

  const workspace = state.start.workspace;
  const finance = state.start.finance;
  const completed = Object.values(workspace.completedSteps || {}).filter(Boolean).length;
  ui.startSummary.innerHTML = [
    renderMetricCard("Рабочее место", "Активно", "Кабинет готов к работе"),
    renderMetricCard("Шаги", `${completed}/4`, "Регистрация, справочники, заявка, документ"),
    renderMetricCard("Заявки", `${workspace.usage.orders}`, "Создано в организации"),
    renderMetricCard("Техника", `${workspace.usage.vehicles}`, "Грузовики в организации"),
    renderMetricCard("Документы", `${workspace.usage.documents}`, "Подготовлено документов"),
    renderMetricCard("Адреса", `${workspace.usage.savedAddresses}`, "Сохраненные точки")
  ].join("");

  ui.startSteps.innerHTML = [
    ["onboarded", "Аккаунт готов", "Создана организация и рабочая сессия"],
    ["quickSetup", "Минимальные справочники", "Машина, водитель, клиент, адреса"],
    ["firstOrder", "Первая заявка", "Рейс с маршрутом и стоимостью"],
    ["firstDocument", "Первый документ", "Путевой лист или заявка-договор"]
  ].map(([key, title, caption]) => `
    <div class="step-card ${workspace.completedSteps?.[key] ? "is-complete" : ""}">
      <strong>${escapeHtml(title)}</strong>
      ${renderStatusBadge(workspace.completedSteps?.[key] ? "готово" : "ожидает", workspace.completedSteps?.[key] ? "success" : "warning")}
      <p>${escapeHtml(caption)}</p>
    </div>
  `).join("");

  ui.startFinanceDashboard.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>Маржа</strong>
        ${renderStatusBadge(formatMoney(finance.totals.marginAmount, finance.totals.currency), finance.totals.marginAmount >= 0 ? "success" : "danger")}
      </div>
      <p>${finance.totals.orders} заявок, ${formatMoney(finance.totals.receivableAmount, finance.totals.currency)} дебиторки.</p>
      <div class="meta-line">
        <span>Выручка: ${formatMoney(finance.totals.priceAmount, finance.totals.currency)}</span>
        <span>Оплачено: ${formatMoney(finance.totals.paidAmount, finance.totals.currency)}</span>
      </div>
    </div>
    ${finance.rows.slice(0, 5).map((row) => `
      <div class="list-item">
        <div class="list-item-head">
          <strong>${escapeHtml(row.orderNumber)}</strong>
          ${renderStatusBadge(formatMoney(row.receivableAmount, row.currency), row.receivableAmount > 0 ? "warning" : "success")}
        </div>
        <div class="meta-line">
          <span>Цена: ${formatMoney(row.priceAmount, row.currency)}</span>
          <span>Маржа: ${formatMoney(row.marginAmount, row.currency)}</span>
        </div>
      </div>
    `).join("") || `<div class="empty-state">Финансовых строк пока нет.</div>`}
  `;

  ui.startSavedAddresses.innerHTML = state.start.addresses.length
    ? state.start.addresses.slice(0, 8).map((address) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(address.label)}</strong>
            ${renderStatusBadge(address.usage, "info")}
          </div>
          <p>${escapeHtml(address.normalizedText || address.originalText)}</p>
          <div class="meta-line">
            <span>${escapeHtml(address.city || "город не определен")}</span>
            <span>Точность: ${address.confidence ?? "—"}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Сохраненные адреса появятся после быстрого заполнения или первой заявки.</div>`;

  ui.startReturnLoads.innerHTML = state.start.returnLoads.length
    ? state.start.returnLoads.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(`${item.loadingCity || "—"} → ${item.unloadingCity || "—"}`)}</strong>
            ${renderStatusBadge(`${item.score}%`, item.score >= 70 ? "success" : "warning")}
          </div>
          <p>${escapeHtml(item.reasons.join(" · "))}</p>
          <div class="meta-line">
            <span>${escapeHtml(item.source)}</span>
        <span>${escapeHtml(item.candidateOrderId ? lookupOrderNumber(item.candidateOrderId) || item.candidateOrderId : "рыночная подсказка")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Выберите заявку и запустите поиск обратной загрузки.</div>`;
}

function renderRoleWorkspace() {
  if (!ui.roleWorkspace) return;

  if (!state.me) {
    ui.roleWorkspace.innerHTML = renderWorkspaceState(
      "empty",
      "Рабочее место роли появится после входа.",
      "Войдите в кабинет, чтобы увидеть очереди, фильтры и действия своей роли."
    );
    return;
  }

  if (state.workspaceStatus.error) {
    ui.roleWorkspace.innerHTML = renderWorkspaceState(
      "error",
      "Не удалось обновить рабочее место.",
      state.workspaceStatus.error,
      `<button type="button" class="ghost-button" data-action="role-workspace-refresh">Повторить</button>`
    );
    return;
  }

  if (state.workspaceStatus.loading && !hasRoleWorkspaceData()) {
    ui.roleWorkspace.innerHTML = renderWorkspaceState(
      "loading",
      "Рабочее место загружается.",
      "Собираю очереди, метрики, фильтры и доступные действия для текущей роли."
    );
    return;
  }

  const profile = resolveRoleWorkspaceProfile();
  const dashboard = buildRoleWorkspaceDashboard(profile);
  const loadingBadge = state.workspaceStatus.loading ? renderStatusBadge("обновление", "info") : "";
  const partialErrors = state.workspaceStatus.partialErrors || [];
  const degradedState = partialErrors.length
    ? `
      <div class="workspace-state is-error" role="status">
        <strong>Часть данных временно недоступна.</strong>
        <p>${escapeHtml(partialErrors.slice(0, 3).map((item) => item.path).join(", "))}</p>
      </div>
    `
    : "";
  const actions = dashboard.actions
    .filter((item) => !item.permission || hasPermission(item.permission))
    .filter((item) => !item.section || canAccessSection(item.section));

  ui.roleWorkspace.innerHTML = `
    <article class="role-workspace-card">
      <div class="role-workspace-head">
        <div>
          <p class="eyebrow">${escapeHtml(profile.label)}</p>
          <h3>${escapeHtml(profile.heading)}</h3>
          <p>${escapeHtml(profile.description)}</p>
        </div>
        <div class="role-workspace-actions">
          ${loadingBadge}
          ${actions.map((item) => `
            <button type="button" class="${item.primary ? "" : "ghost-button"}" data-action="role-workspace-nav" data-section="${escapeAttribute(item.section)}" data-filter="${escapeAttribute(item.filter || "")}">
              ${escapeHtml(item.label)}
            </button>
          `).join("")}
        </div>
      </div>
      <div class="role-filter-strip" aria-label="Фильтры роли">
        ${profile.filters.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
      </div>
      ${degradedState}
      <div class="role-workspace-metrics">
        ${dashboard.metrics.map((item) => renderMetricCard(item.label, item.value, item.caption)).join("")}
      </div>
      <div class="role-workspace-queue">
        <div class="card-head">
          <h3>Очередь задач</h3>
          <p>${escapeHtml(dashboard.queueHint)}</p>
        </div>
        <div class="list-stack">
          ${dashboard.tasks.length
            ? dashboard.tasks.map(renderWorkspaceQueueItem).join("")
            : `<div class="workspace-state is-empty">Очередь пуста по текущим фильтрам.</div>`}
        </div>
      </div>
    </article>
  `;
}

function hasRoleWorkspaceData() {
  return Boolean(
    state.users.length ||
    state.orders.length ||
    state.notifications.length ||
    state.masterData.counterparties.length ||
    state.commercialOffice.cards.length ||
    state.fms.readiness.length ||
    state.integrations.systems.length ||
    state.support.alerts.length
  );
}

function renderWorkspaceState(type, title, body, action = "") {
  return `
    <article class="role-workspace-card">
      <div class="workspace-state is-${escapeAttribute(type)}">
        <strong>${escapeHtml(title)}</strong>
        <p>${escapeHtml(body)}</p>
        ${action ? `<div class="table-actions">${action}</div>` : ""}
      </div>
    </article>
  `;
}

function renderWorkspaceQueueItem(item) {
  const action = item.section && canAccessSection(item.section)
    ? `
      <div class="table-actions">
        <button type="button" class="ghost-button" data-action="role-workspace-nav" data-section="${escapeAttribute(item.section)}" data-filter="${escapeAttribute(item.filter || "")}">
          ${escapeHtml(item.actionLabel || "Открыть")}
        </button>
      </div>
    `
    : "";
  return `
    <div class="list-item">
      <div class="list-item-head">
        <strong>${escapeHtml(item.title)}</strong>
        ${renderStatusBadge(item.count, item.tone)}
      </div>
      <p>${escapeHtml(item.body)}</p>
      <div class="meta-line">
        ${(item.meta || []).map((value) => `<span>${escapeHtml(value)}</span>`).join("")}
      </div>
      ${action}
    </div>
  `;
}

function resolveRoleWorkspaceProfile() {
  const roleCodes = state.me?.roleCodes || [];
  const exactMatch = roleWorkspaceOrder
    .map((key) => roleWorkspaceProfiles[key])
    .find((profile) => profile.roleCodes.some((roleCode) => roleCodes.includes(roleCode)));
  if (exactMatch) return exactMatch;

  const roleText = roleCodes
    .flatMap((roleCode) => [roleCode, roleLabel(roleCode), roleDescription(roleCode)])
    .join(" ")
    .toLowerCase();

  if (/accounting[_\s-]?assistant|finance[_\s-]?assistant|помощник.*бух|младш.*бух/.test(roleText)) return roleWorkspaceProfiles.accounting_assistant;
  if (/mechanic|fleet[_\s-]?mechanic|механик|ремонт|сервис/.test(roleText)) return roleWorkspaceProfiles.mechanic;
  if (/executive|director|директор|руководител|собственник/.test(roleText)) return roleWorkspaceProfiles.executive_director;

  const permissionMatch = roleWorkspacePermissionFallbackOrder
    .map((key) => roleWorkspaceProfiles[key])
    .find((profile) => profile.fallbackPermissions.some((permission) => hasPermission(permission)));
  return permissionMatch || roleWorkspaceProfiles.logistician;
}

function buildRoleWorkspaceDashboard(profile) {
  const counts = buildWorkspaceCounts(profile);
  const commonActions = [
    { label: "Открыть рабочий раздел", section: profile.primarySection, filter: "default", permission: firstReadablePermissionForSection(profile.primarySection), primary: true },
    { label: "Заявки", section: "orders", filter: "active", permission: "orders.read" },
    { label: "Коммуникации", section: "communications", filter: "open", permission: "communications.read" },
    { label: "Отчеты", section: "reports", filter: "default", permission: "reports.read" }
  ];

  const dashboards = {
    organization_admin: {
      queueHint: "Доступы, сотрудники и технические исключения.",
      metrics: [
        { label: "Сотрудники", value: counts.activeUsers, caption: "Активные пользователи" },
        { label: "Инвайты", value: counts.pendingInvitations, caption: "Ожидают принятия" },
        { label: "Ошибки обмена", value: counts.failedIntegrationTasks, caption: "Задачи с ошибкой" },
        { label: "Алерты", value: counts.supportAlerts, caption: "Поддержка и безопасность" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Инвайты ждут реакции", counts.pendingInvitations, "Проверьте приглашения и доступы новых сотрудников.", "team", "invites", ["Команда", "Доступы"], "warning"),
        workspaceTask("Ошибки интеграций", counts.failedIntegrationTasks, "Разберите задачи обмена, чтобы не копить ручные сверки.", "integrations", "failed", ["Интеграции"], "danger"),
        workspaceTask("Сигналы поддержки", counts.supportAlerts, "Посмотрите алерты и журнал сопровождения.", "support", "alerts", ["Поддержка"], "warning")
      ]),
      actions: [
        { label: "Команда", section: "team", filter: "users", permission: "users.read", primary: true },
        { label: "Платформа", section: "admin", filter: "modules", permission: "admin_platform.read" },
        { label: "Поддержка", section: "support", filter: "alerts", permission: "support.read" }
      ]
    },
    executive_director: {
      queueHint: "Деньги, исполнение и управленческие исключения.",
      metrics: [
        { label: "Активные заявки", value: counts.activeOrders, caption: "Не завершены" },
        { label: "Дебиторка", value: formatMoney(counts.unpaidAmount, "RUB"), caption: `${counts.overdueReceivables} просроченных` },
        { label: "Инциденты", value: counts.openIncidents, caption: "По выбранной заявке" },
        { label: "Парк", value: counts.blockedVehicles, caption: "ТС с ограничениями" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Просроченная дебиторка", counts.overdueReceivables, "Проверьте счета, которые требуют управленческого внимания.", "reports", "receivables", ["Финансы"], "warning"),
        workspaceTask("Ремонтные ограничения", counts.blockedVehicles, "Посмотрите парк, который влияет на доступность рейсов.", "fms", "blocked", ["Автопарк"], "warning"),
        workspaceTask("Открытые операционные задачи", counts.openCommunicationTasks, "Проверьте задачи правил и коммуникаций.", "communications", "open", ["Коммуникации"], "warning")
      ]),
      actions: commonActions
    },
    manager: {
      queueHint: "Клиенты, pre-order, claims и проблемные рейсы.",
      metrics: [
        { label: "Pre-order", value: counts.crmOpenRequests, caption: "Входящие запросы" },
        { label: "CRM-карточки", value: counts.crmCards, caption: "Клиенты, перевозчики, партнеры" },
        { label: "Claims", value: counts.crmOpenClaims, caption: "Открытые претензии" },
        { label: "Маржа", value: formatMoney(counts.crmMarginAmount, "RUB"), caption: "По коммерческим запросам" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Входящие pre-order", counts.crmOpenRequests, "Квалифицируйте запросы и создайте заявки, когда условия подтверждены.", "crm", "pre-orders", ["CRM"], "warning"),
        workspaceTask("Открытые claims", counts.crmOpenClaims, "Разберите претензии по клиентам, перевозчикам и рейсам.", "crm", "claims", ["Claims"], "warning"),
        workspaceTask("Проблемные рейсы", counts.crmProblemTrips, "Проверьте рейсы с открытыми инцидентами по клиентскому контуру.", "crm", "problem-trips", ["Контроль"], "danger")
      ]),
      actions: [
        { label: "CRM", section: "crm", filter: "pre-orders", permission: "crm.read", primary: true },
        { label: "Заявки", section: "orders", filter: "active", permission: "orders.read" },
        { label: "Отчеты", section: "crm", filter: "reports", permission: "crm.reports" }
      ]
    },
    senior_logistician: {
      queueHint: "Планирование, смена, инциденты и готовность транспорта.",
      metrics: [
        { label: "Активные рейсы", value: counts.activeOrders, caption: "В работе и на маршруте" },
        { label: "Задачи правил", value: counts.openCommunicationTasks, caption: "Открытые" },
        { label: "Блокеры парка", value: counts.blockedVehicles, caption: "ТС не готовы" },
        { label: "Сервис", value: counts.activeServiceWorks, caption: "Работы в процессе" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Открытые задачи смены", counts.openCommunicationTasks, "Разберите задачи правил по рейсам и ответственным.", "communications", "open", ["Смена"], "warning"),
        workspaceTask("ТС с блокерами", counts.blockedVehicles, "Проверьте готовность перед назначениями.", "fms", "blocked", ["Автопарк"], "warning"),
        workspaceTask("Планирование требует обновления", counts.activeOrders, "Сверьте доску и рекомендации для активных рейсов.", "planning", "default", ["Планирование"], "info")
      ]),
      actions: [
        { label: "Планирование", section: "planning", filter: "default", permission: "planning.read", primary: true },
        { label: "Заявки", section: "orders", filter: "active", permission: "orders.read" },
        { label: "Эксплуатация", section: "fms", filter: "blocked", permission: "fms.read" }
      ]
    },
    logistician: {
      queueHint: "Рейсы в работе, назначение транспорта и коммуникационные задачи.",
      metrics: [
        { label: "Мои заявки", value: counts.myOrders, caption: "По ответственному" },
        { label: "Активные", value: counts.activeOrders, caption: "Не завершены" },
        { label: "Связь", value: counts.offlineVehicles, caption: "ТС с риском" },
        { label: "Задачи", value: counts.roleCommunicationTasks, caption: "Назначены роли" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Мои заявки в работе", counts.myOrders, "Откройте текущие рейсы и проверьте маршрут, документы, мониторинг.", "orders", "mine", ["Заявки"], "info"),
        workspaceTask("Сигналы мониторинга", counts.offlineVehicles, "Проверьте машины без свежей связи или с degraded-статусом.", "monitoring", "risk", ["Мониторинг"], "warning"),
        workspaceTask("Задачи логиста", counts.roleCommunicationTasks, "Закройте задачи правил после обработки инцидентов.", "communications", "open", ["Коммуникации"], "warning")
      ]),
      actions: [
        { label: "Заявки", section: "orders", filter: "active", permission: "orders.read", primary: true },
        { label: "Мониторинг", section: "monitoring", filter: "risk", permission: "tracking.read" },
        { label: "Планирование", section: "planning", filter: "default", permission: "planning.read" }
      ]
    },
    accountant: {
      queueHint: "Оплаты, счета, документы и финансовые отчеты.",
      metrics: [
        { label: "Дебиторка", value: formatMoney(counts.unpaidAmount, "RUB"), caption: "Открытый остаток" },
        { label: "Просрочено", value: counts.overdueReceivables, caption: "Счетов" },
        { label: "Документы", value: counts.documents, caption: "В выбранной заявке" },
        { label: "Финстроки", value: counts.financeRows, caption: "В стартовом дашборде" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Просроченная дебиторка", counts.overdueReceivables, "Проверьте оплаты и свяжите поступления со счетами.", "reports", "receivables", ["Финансы"], "warning"),
        workspaceTask("Документы выбранной заявки", counts.documents, "Сверьте закрывающие документы перед отправкой.", "orders", "documents", ["Документы"], "info"),
        workspaceTask("Финансовые строки", counts.financeRows, "Проверьте маржу, счета и оплаты по последним заявкам.", "reports", "finance", ["Отчеты"], "info")
      ]),
      actions: [
        { label: "Финансы", section: "reports", filter: "receivables", permission: "reports.read", primary: true },
        { label: "Документы", section: "orders", filter: "documents", permission: "documents.read" },
        { label: "Заявки", section: "orders", filter: "active", permission: "orders.read" }
      ]
    },
    accounting_assistant: {
      queueHint: "Первичная проверка документов и финансовых строк.",
      metrics: [
        { label: "Документы", value: counts.documents, caption: "По выбранной заявке" },
        { label: "Финстроки", value: counts.financeRows, caption: "Доступны к проверке" },
        { label: "Просрочено", value: counts.overdueReceivables, caption: "Требует бухгалтера" },
        { label: "Выгрузка", value: hasPermission("finance.export") ? "доступна" : "просмотр", caption: "По серверным правам" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Документы к проверке", counts.documents, "Откройте карточку заявки и проверьте комплект документов.", "orders", "documents", ["Документы"], "info"),
        workspaceTask("Строки финансовой сверки", counts.financeRows, "Проверьте суммы и передайте бухгалтеру спорные строки.", "reports", "finance", ["Финансы"], "info"),
        workspaceTask("Просрочки без проведения", counts.overdueReceivables, "Подготовьте список просроченных счетов без изменения оплат.", "reports", "receivables", ["Контроль"], "warning")
      ]),
      actions: [
        { label: "Документы", section: "orders", filter: "documents", permission: "documents.read", primary: true },
        { label: "Отчеты", section: "reports", filter: "receivables", permission: "reports.read" }
      ]
    },
    mechanic: {
      queueHint: "Готовность транспорта, сервисные работы и выпуск.",
      metrics: [
        { label: "Заблокировано", value: counts.blockedVehicles, caption: "ТС не готовы" },
        { label: "Сервис", value: counts.activeServiceWorks, caption: "В работе" },
        { label: "Запросы", value: counts.driverRequests, caption: "От водителей" },
        { label: "Выпуск", value: counts.releaseBlocked, caption: "Закрыт" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("ТС не готовы", counts.blockedVehicles, "Проверьте причины блокировки и состояние выпуска.", "fms", "blocked", ["Готовность"], "warning"),
        workspaceTask("Сервисные работы", counts.activeServiceWorks, "Обновите статус работ и результаты проверки.", "fms", "service", ["Сервис"], "info"),
        workspaceTask("Запросы водителей", counts.driverRequests, "Разберите новые обращения по технике.", "fms", "requests", ["Запросы"], "warning")
      ]),
      actions: [
        { label: "Эксплуатация", section: "fms", filter: "blocked", permission: "fms.read", primary: true },
        { label: "Мониторинг", section: "monitoring", filter: "risk", permission: "tracking.read" }
      ]
    },
    support: {
      queueHint: "Пользовательские обращения, безопасность, резервные копии и интеграции.",
      metrics: [
        { label: "Алерты", value: counts.supportAlerts, caption: "Открытые" },
        { label: "Сессии", value: counts.activeSessions, caption: "Активные" },
        { label: "Ошибки обмена", value: counts.failedIntegrationTasks, caption: "Задачи" },
        { label: "Запросы", value: counts.requestLogs, caption: "Последние" }
      ],
      tasks: activeWorkspaceTasks([
        workspaceTask("Открытые предупреждения", counts.supportAlerts, "Проверьте состояние поддержки и интеграций.", "support", "alerts", ["Поддержка"], "warning"),
        workspaceTask("Ошибки интеграций", counts.failedIntegrationTasks, "Разберите задачи обмена с ошибкой.", "integrations", "failed", ["Интеграции"], "danger"),
        workspaceTask("Активные сессии", counts.activeSessions, "Проверьте безопасность входов и сбросов пароля.", "support", "security", ["Безопасность"], "info")
      ]),
      actions: [
        { label: "Поддержка", section: "support", filter: "alerts", permission: "support.read", primary: true },
        { label: "Интеграции", section: "integrations", filter: "failed", permission: "integrations.manage" },
        { label: "Активность", section: "activity", filter: "audit", permission: "audit.read" }
      ]
    }
  };

  return dashboards[profile.key] || dashboards.logistician;
}

function buildWorkspaceCounts(profile) {
  const activeOrders = state.orders.filter((order) => !["completed", "cancelled"].includes(order.status));
  const draftOrders = state.orders.filter((order) => order.status === "draft").length;
  const readyOrders = state.orders.filter((order) => order.status === "ready").length;
  const myOrders = state.me
    ? activeOrders.filter((order) => order.responsibleUserId === state.me.id).length
    : 0;
  const roleCodes = profile.roleCodes || [];
  const openCommunicationTasks = state.communications.tasks.filter((item) => item.status === "open");
  const roleCommunicationTasks = openCommunicationTasks.filter((item) => (
    item.assignedUserId === state.me?.id || roleCodes.includes(item.assignedRoleCode)
  )).length;
  const overdueReceivables = state.receivables.filter((item) => item.overdueDays > 0);
  const unpaidAmount = state.receivables.reduce((sum, item) => sum + (item.outstandingAmount || 0), 0);
  const fmsSummary = state.fms.summary || createEmptyFmsState().summary;
  const commercialMetrics = state.commercialOffice.metrics || createEmptyCommercialOfficeState().metrics;
  const offlineVehicles = state.monitoring.locations.filter((item) => {
    const status = item.connectionStatus?.status || item.status || item.vehicle?.status || "";
    return ["offline", "degraded", "long_stop"].includes(status);
  }).length;

  return {
    activeUsers: state.users.filter((user) => user.status === "active").length,
    pendingInvitations: state.invitations.filter((item) => item.status === "pending").length,
    activeOrders: activeOrders.length,
    draftOrders,
    readyOrders,
    myOrders,
    counterparties: state.masterData.counterparties.length,
    openCommunicationTasks: openCommunicationTasks.length,
    roleCommunicationTasks,
    failedIntegrationTasks: state.integrations.tasks.filter((item) => item.status === "failed").length,
    supportAlerts: state.support.alerts.length,
    activeSessions: state.support.security?.sessions?.active || 0,
    requestLogs: state.support.requestLogs.length,
    blockedVehicles: fmsSummary.blockedVehicles || 0,
    activeServiceWorks: fmsSummary.activeServiceWorks || 0,
    driverRequests: fmsSummary.openDriverRequests || 0,
    releaseBlocked: fmsSummary.releaseBlocked || 0,
    offlineVehicles,
    openIncidents: state.orderWorkspace.incidents.filter((item) => item.status === "open").length,
    crmCards: commercialMetrics.cards || 0,
    crmOpenRequests: commercialMetrics.openRequests || 0,
    crmOpenClaims: commercialMetrics.openClaims || 0,
    crmProblemTrips: commercialMetrics.problemTrips || 0,
    crmMarginAmount: commercialMetrics.marginAmount || 0,
    overdueReceivables: overdueReceivables.length,
    unpaidAmount,
    documents: state.orderWorkspace.documents.length,
    financeRows: state.start.finance.rows.length
  };
}

function workspaceTask(title, count, body, section, filter, meta, tone) {
  return { title, count, body, section, filter, meta, tone, actionLabel: "Открыть" };
}

function activeWorkspaceTasks(tasks) {
  return tasks.filter((item) => Number(item.count) > 0);
}

function firstReadablePermissionForSection(sectionId) {
  const permissions = sectionAccessRules[sectionId] || [];
  return permissions[0] || "";
}

function openRoleWorkspaceTarget(sectionId, filter = "") {
  if (!sectionId || !canAccessSection(sectionId)) {
    setBanner("error", "Раздел недоступен для текущей роли.");
    return;
  }

  applyRoleWorkspaceFilter(sectionId, filter);
  window.location.hash = `#${sectionId}`;
  syncNavigationVisibility();
}

function applyRoleWorkspaceFilter(sectionId, filter) {
  if (sectionId === "orders") {
    if (filter === "active" || filter === "mine") {
      state.orderFilters.status = "all";
    } else if (["draft", "ready", "in_work", "completed", "cancelled"].includes(filter)) {
      state.orderFilters.status = filter;
    } else if (filter === "documents") {
      state.activeOrderTab = "documents";
      state.orderFilters.status = "all";
    } else if (filter === "finance") {
      state.activeOrderTab = "finance";
      state.orderFilters.status = "all";
    } else {
      state.orderFilters.status = "all";
    }
    state.orderFilters.search = filter === "mine" ? "__mine__" : "";
    ui.ordersStatusFilter.value = state.orderFilters.status;
    ui.ordersSearch.value = state.orderFilters.search === "__mine__" ? "" : state.orderFilters.search;
    renderOrdersTable();
    renderOrderWorkspace();
  }

  if (sectionId === "monitoring") {
    state.monitoring.filters.onlyMine = filter === "mine";
    state.monitoring.filters.vehicleId = "";
    state.monitoring.filters.vehicleType = filter === "risk" ? "" : state.monitoring.filters.vehicleType;
    ui.monitoringOnlyMine.checked = state.monitoring.filters.onlyMine;
    renderMonitoring();
  }

  if (sectionId === "directories" && filter === "counterparties") {
    state.activeRegistry = "counterparties";
    renderRegistry();
  }

  if (sectionId === "crm") {
    document.querySelector("#crm")?.setAttribute("data-role-filter", filter || "default");
    renderCommercialOffice();
  }

  if (sectionId === "reports") {
    const reportType = document.querySelector("#reportType");
    if (reportType instanceof HTMLSelectElement) {
      reportType.value = {
        receivables: "receivables",
        finance: "receivables",
        orders: "orders",
        drivers: "drivers",
        counterparties: "counterparties",
        logisticians: "logisticians"
      }[filter] || reportType.value || "orders";
    }
    document.querySelector("#reports")?.setAttribute("data-role-filter", filter || "default");
    renderReports();
  }

  if (sectionId === "fms") {
    document.querySelector("#fms")?.setAttribute("data-role-filter", filter || "default");
    renderFms();
  }

  if (sectionId === "integrations") {
    document.querySelector("#integrations")?.setAttribute("data-role-filter", filter || "default");
    renderIntegrations();
  }

  if (sectionId === "support") {
    document.querySelector("#support")?.setAttribute("data-role-filter", filter || "default");
    if (filter === "security") {
      state.support.audit.query = {
        ...state.support.audit.query,
        action: "",
        entityType: "security_event"
      };
    } else if (filter === "alerts") {
      state.support.audit.query = {
        ...state.support.audit.query,
        action: "",
        entityType: ""
      };
    }
    renderSupport();
  }

  if (sectionId === "activity") {
    document.querySelector("#activity")?.setAttribute("data-role-filter", filter || "audit");
    renderActivity();
  }
}

function renderMonitoring() {
  if (!state.me) {
    ui.monitoringSummary.innerHTML = "";
    ui.monitoringMapToolbar.hidden = true;
    ui.monitoringMapCaption.hidden = true;
    ui.monitoringMapStage.innerHTML = `<div class="map-empty">Войдите, чтобы увидеть карту транспорта.</div>`;
    ui.monitoringSelectedVehicle.innerHTML = `<div class="empty-state">Детали машины появятся после выбора на карте.</div>`;
    ui.monitoringConnections.innerHTML = "";
    ui.monitoringDiagnostics.innerHTML = "";
    destroyMonitoringMap();
    return;
  }

  const vehicles = getFilteredMonitoringVehicles();
  const locations = getFilteredMonitoringLocations();
  state.monitoring.selectedVehicleId = resolveMonitoringSelectedVehicleId(state.monitoring.selectedVehicleId, locations);
  const selectedLocation = getSelectedMonitoringLocation(locations);
  const activeConnections = state.monitoring.connections.filter((item) => item.status === "active").length;
  const freshLocations = locations.filter((item) => item.latestPoint).length;
  const offlineLocations = locations.filter((item) => ["offline", "degraded"].includes(item.connectionStatus?.status)).length;
  ui.monitoringSummary.innerHTML = [
    renderMetricCard("Транспорт", vehicles.length, "После фильтров мониторинга"),
    renderMetricCard("На карте", freshLocations, "Есть координаты и связь"),
    renderMetricCard("Подключения", state.monitoring.connections.length, `${activeConnections} активных`),
    renderMetricCard("Диагностика", state.monitoring.diagnostics.length, "Системы, треки и мобильный резерв"),
    renderMetricCard("Связь", offlineLocations ? `${offlineLocations} с риском` : "норма", offlineLocations ? "Есть offline/degraded машины" : "Offline не обнаружен"),
    renderMetricCard("Карта", state.mapConfig.enabled && state.mapConfig.apiKey ? "Yandex" : "Fallback", ui.monitoringRoadDrying.checked ? "Без геолокации браузера" : "Локальный обзор без браузера")
  ].join("");

  ui.monitoringMapToolbar.hidden = false;
  ui.monitoringMapToolbar.innerHTML = `
    <span>Карта транспорта</span>
    <span>${ui.monitoringRoadDrying.checked ? "Операционный слой включен" : "Операционный слой скрыт"}</span>
    <span>${locations.length} ед. в выборке</span>
  `;
  if (selectedLocation?.latestPoint?.capturedAt) {
    ui.monitoringMapCaption.hidden = false;
    ui.monitoringMapCaption.textContent = `Последняя точка: ${formatDateTime(selectedLocation.latestPoint.capturedAt) || "—"}`;
  } else {
    ui.monitoringMapCaption.hidden = true;
    ui.monitoringMapCaption.textContent = "";
  }
  renderMonitoringSelectedVehicle(selectedLocation);
  syncMonitoringMap(locations, selectedLocation);

  ui.monitoringConnections.innerHTML = state.monitoring.connections.length
    ? state.monitoring.connections.map((connection) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(connection.name)}</strong>
            ${renderStatusBadge(connection.status, statusTone(connection.status))}
          </div>
          <p>${escapeHtml(`${displayLabel(connection.provider)} · ${connection.baseUrl || "адрес не указан"}`)}</p>
          <div class="meta-line">
            <span>${escapeHtml(connection.username || "без логина")}</span>
            <span>${escapeHtml(connection.lastCheckedAt ? formatDateTime(connection.lastCheckedAt) : "не проверялось")}</span>
          </div>
          ${connection.lastError ? `<p>${escapeHtml(cleanOperationalText(connection.lastError))}</p>` : ""}
        </div>
      `).join("")
    : `<div class="empty-state">Нет подключенных систем. Форма слева создаст подключение Wialon.</div>`;

  ui.monitoringDiagnostics.innerHTML = state.monitoring.diagnostics.length
    ? state.monitoring.diagnostics.slice(0, 10).map((entry) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(displayLabel(entry.type))}</strong>
            ${renderStatusBadge(entry.severity, statusTone(entry.severity))}
          </div>
          <p>${escapeHtml(cleanOperationalText(entry.message))}</p>
          <div class="meta-line">
            <span>${escapeHtml(entry.provider || "канал не указан")}</span>
            <span>${escapeHtml(formatDateTime(entry.createdAt) || "—")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Диагностических событий нет.</div>`;
}

function renderMonitoringSelectedVehicle(location) {
  if (!location) {
    ui.monitoringSelectedVehicle.innerHTML = `<div class="empty-state">Выберите машину на карте или через поиск, чтобы увидеть детали рейса и телеметрии.</div>`;
    return;
  }

  const connectionStatus = location.connectionStatus || {};
  const movement = location.movement || {};
  const activeOrder = location.activeOrder || null;
  const sensors = Array.isArray(location.sensors) ? location.sensors.slice(0, 6) : [];
  const provider = connectionStatus.provider || location.tracker?.provider || "—";
  const source = location.latestPoint?.source || movement.source || "unknown";
  ui.monitoringSelectedVehicle.innerHTML = `
    <div class="list-item-head">
      <strong>${escapeHtml(location.vehicle?.plateNumber || "Машина без номера")}</strong>
      ${renderStatusBadge(connectionStatus.status || location.vehicle?.status || "unknown", statusTone(connectionStatus.status || location.vehicle?.status || "unknown"))}
    </div>
    <p>${escapeHtml(compactText(location.vehicle?.brand, location.vehicle?.model) || "Карточка транспорта")}</p>
    <div class="meta-line">
      <span>${escapeHtml(provider)}</span>
      <span>${escapeHtml(displayLabel(source))}</span>
      <span>${escapeHtml(formatDateTime(connectionStatus.lastSeenAt || location.latestPoint?.capturedAt) || "нет сигнала")}</span>
    </div>
    <div class="monitoring-detail-grid">
      <div class="monitoring-detail-stat">
        <span>Водитель</span>
        <strong>${escapeHtml(location.driver?.fullName || "Не назначен")}</strong>
      </div>
      <div class="monitoring-detail-stat">
        <span>Скорость</span>
        <strong>${escapeHtml(movement.speedKmh != null ? `${movement.speedKmh} км/ч` : "—")}</strong>
      </div>
      <div class="monitoring-detail-stat">
        <span>Рейс</span>
        <strong>${escapeHtml(activeOrder?.number || "Нет активного рейса")}</strong>
      </div>
      <div class="monitoring-detail-stat">
        <span>ETA</span>
        <strong>${escapeHtml(formatDateTime(movement.etaAt) || "—")}</strong>
      </div>
      <div class="monitoring-detail-stat">
        <span>Осталось</span>
        <strong>${escapeHtml(movement.remainingKm != null ? `${movement.remainingKm} км` : "—")}</strong>
      </div>
      <div class="monitoring-detail-stat">
        <span>Осталось, мин</span>
        <strong>${escapeHtml(movement.remainingMin != null ? `${movement.remainingMin}` : "—")}</strong>
      </div>
    </div>
    <div class="list-stack bordered-top">
      <div class="list-item">
        <strong>Точка назначения</strong>
        <p>${escapeHtml(location.destination?.addressText || "Не определена")}</p>
      </div>
      <div class="list-item">
        <strong>Топливо</strong>
        <div class="meta-line">
          <span>${escapeHtml(movement.fuelPercent != null ? `${movement.fuelPercent}%` : "нет данных")}</span>
          ${movement.fuelEnough == null ? "" : `<span>${escapeHtml(movement.fuelEnough ? "Запаса хватит" : "Нужен контроль топлива")}</span>`}
          ${location.trailer?.plateNumber ? `<span>${escapeHtml(`${location.trailer.plateNumber}${location.trailer.trailerType ? ` · ${location.trailer.trailerType}` : ""}`)}</span>` : ""}
        </div>
      </div>
      ${activeOrder
        ? `
            <div class="list-item">
              <strong>Текущий рейс</strong>
              <p>${escapeHtml(compactText(activeOrder.cargoName || "Без груза", "·", displayLabel(activeOrder.status)))}</p>
              <div class="table-actions">
                <button type="button" class="ghost-button" data-action="monitoring-open-order" data-id="${escapeAttribute(activeOrder.id)}">Открыть рейс</button>
              </div>
            </div>
          `
        : ""}
      <div class="list-item">
        <strong>Датчики</strong>
        <div class="monitoring-sensor-grid">
          ${sensors.length
            ? sensors.map((sensor) => `
                <div class="monitoring-sensor-chip">
                  <span>${escapeHtml(sensor.label || sensor.key)}</span>
                  <strong>${escapeHtml(formatMonitoringSensorValue(sensor.value))}</strong>
                </div>
              `).join("")
            : `<span class="empty-inline">Датчики еще не синхронизированы.</span>`}
        </div>
      </div>
    </div>
  `;
}

function syncMonitoringMap(locations, selectedLocation) {
  const points = locations.filter(hasMonitoringCoordinates);
  const requestId = ++monitoringMapRuntime.requestId;
  if (!points.length) {
    destroyMonitoringMap();
    ui.monitoringMapStage.innerHTML = `<div class="map-empty">Нет координат по выбранным фильтрам. Проверьте fleet locations или снимите фильтры.</div>`;
    return;
  }

  if (!isYandexMapAvailable(state.mapConfig)) {
    destroyMonitoringMapInstance();
    renderFallbackMonitoringMap(points, selectedLocation, requestId);
    return;
  }

  loadYandexMapsApi(state.mapConfig)
    .then((ymaps3) => {
      if (requestId !== monitoringMapRuntime.requestId) return;
      renderYandexMonitoringMap(ymaps3, points, selectedLocation);
    })
    .catch(() => {
      if (requestId !== monitoringMapRuntime.requestId) return;
      destroyMonitoringMapInstance();
      renderFallbackMonitoringMap(points, selectedLocation, requestId);
    });
}

function renderFallbackMonitoringMap(locations, selectedLocation, requestId) {
  if (requestId !== monitoringMapRuntime.requestId) return;
  const bounds = buildMonitoringBounds(locations);
  const markerOffsets = buildMonitoringMarkerOffsets(locations);
  ui.monitoringMapStage.innerHTML = locations.map((location) => {
    const { left, top } = projectMonitoringPoint(location.latestPoint, bounds);
    const offset = markerOffsets.get(location.vehicle?.id) || { x: 0, y: 0 };
    return `
      <button
        type="button"
        class="monitoring-map-marker ${location.vehicle?.id === selectedLocation?.vehicle?.id ? "is-selected" : ""}"
        data-action="monitoring-select-vehicle"
        data-id="${escapeAttribute(location.vehicle?.id || "")}"
        style="left:${left}%;top:${top}%;--marker-offset-x:${offset.x}px;--marker-offset-y:${offset.y}px"
      >
        <span class="monitoring-map-marker-plate">${escapeHtml(location.vehicle?.plateNumber || "—")}</span>
      </button>
    `;
  }).join("");
}

async function loadYandexMapsApi(config) {
  if (window.ymaps3?.ready) {
    await window.ymaps3.ready;
    return window.ymaps3;
  }

  const scriptUrl = buildYandexMapsScriptUrl(config);
  if (monitoringMapRuntime.scriptPromise && monitoringMapRuntime.scriptKey === scriptUrl) {
    return monitoringMapRuntime.scriptPromise;
  }

  monitoringMapRuntime.scriptKey = scriptUrl;
  monitoringMapRuntime.scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-yandex-maps='true']");
    if (existing) {
      existing.addEventListener("load", () => {
        window.ymaps3?.ready?.then(() => resolve(window.ymaps3)).catch(reject);
      }, { once: true });
      existing.addEventListener("error", () => reject(new Error("Yandex Maps loader failed")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.dataset.yandexMaps = "true";
    script.onload = () => {
      window.ymaps3?.ready?.then(() => resolve(window.ymaps3)).catch(reject);
    };
    script.onerror = () => {
      monitoringMapRuntime.scriptPromise = null;
      reject(new Error("Yandex Maps loader failed"));
    };
    document.head.appendChild(script);
  });

  return monitoringMapRuntime.scriptPromise;
}

function renderYandexMonitoringMap(ymaps3, locations, selectedLocation) {
  const { YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapMarker } = ymaps3;
  if (monitoringMapRuntime.container !== ui.monitoringMapStage) {
    destroyMonitoringMapInstance();
    ui.monitoringMapStage.innerHTML = "";
    monitoringMapRuntime.map = new YMap(ui.monitoringMapStage, {
      location: buildMonitoringViewport(locations, selectedLocation)
    });
    monitoringMapRuntime.map
      .addChild(new YMapDefaultSchemeLayer())
      .addChild(new YMapDefaultFeaturesLayer());
    monitoringMapRuntime.container = ui.monitoringMapStage;
  }

  const viewport = buildMonitoringViewport(locations, selectedLocation);
  if (typeof monitoringMapRuntime.map.setLocation === "function") {
    monitoringMapRuntime.map.setLocation(viewport);
  } else if (typeof monitoringMapRuntime.map.update === "function") {
    monitoringMapRuntime.map.update({ location: viewport });
  }

  monitoringMapRuntime.markers.forEach((marker) => {
    monitoringMapRuntime.map.removeChild(marker);
  });
  const markerOffsets = buildMonitoringMarkerOffsets(locations);
  monitoringMapRuntime.markers = locations.map((location) => {
    const markerContent = document.createElement("button");
    markerContent.type = "button";
    markerContent.className = `monitoring-map-marker ${location.vehicle?.id === selectedLocation?.vehicle?.id ? "is-selected" : ""}`;
    const offset = markerOffsets.get(location.vehicle?.id) || { x: 0, y: 0 };
    markerContent.style.setProperty("--marker-offset-x", `${offset.x}px`);
    markerContent.style.setProperty("--marker-offset-y", `${offset.y}px`);
    markerContent.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      selectMonitoringVehicle(location.vehicle?.id);
    });
    const plate = document.createElement("span");
    plate.className = "monitoring-map-marker-plate";
    plate.textContent = location.vehicle?.plateNumber || "—";
    markerContent.append(plate);
    const marker = new YMapMarker({
      coordinates: [location.latestPoint.lon, location.latestPoint.lat]
    }, markerContent);
    monitoringMapRuntime.map.addChild(marker);
    return marker;
  });
}

function destroyMonitoringMapInstance() {
  if (monitoringMapRuntime.map && typeof monitoringMapRuntime.map.destroy === "function") {
    monitoringMapRuntime.map.destroy();
  }
  monitoringMapRuntime.map = null;
  monitoringMapRuntime.container = null;
  monitoringMapRuntime.markers = [];
}

function destroyMonitoringMap() {
  monitoringMapRuntime.requestId += 1;
  destroyMonitoringMapInstance();
  if (ui.monitoringMapStage) {
    ui.monitoringMapStage.innerHTML = "";
  }
}

function buildYandexMapsScriptUrl(config) {
  const url = new URL(config.scriptUrl || defaultMapConfig.scriptUrl);
  url.searchParams.set("apikey", config.apiKey);
  url.searchParams.set("lang", config.lang || defaultMapConfig.lang);
  if (config.csp && /\/2\.1(?:\/|$)/.test(url.pathname)) {
    url.searchParams.set("csp", "true");
  }
  return url.toString();
}

function buildMonitoringViewport(locations, selectedLocation) {
  const selectedPoint = selectedLocation?.latestPoint;
  if (selectedPoint?.lat != null && selectedPoint?.lon != null) {
    return {
      center: [selectedPoint.lon, selectedPoint.lat],
      zoom: 10,
      duration: 240
    };
  }

  if (locations.length === 1) {
    const point = locations[0].latestPoint;
    return {
      center: [point.lon, point.lat],
      zoom: 9,
      duration: 240
    };
  }

  const bounds = buildMonitoringBounds(locations);
  return {
    bounds: [
      [bounds.minLon, bounds.minLat],
      [bounds.maxLon, bounds.maxLat]
    ],
    duration: 240
  };
}

function buildMonitoringBounds(locations) {
  const latitudes = locations.map((item) => item.latestPoint.lat);
  const longitudes = locations.map((item) => item.latestPoint.lon);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLon = Math.min(...longitudes);
  const maxLon = Math.max(...longitudes);
  const latPadding = Math.max((maxLat - minLat) * 0.15, 0.08);
  const lonPadding = Math.max((maxLon - minLon) * 0.15, 0.12);
  return {
    minLat: minLat - latPadding,
    maxLat: maxLat + latPadding,
    minLon: minLon - lonPadding,
    maxLon: maxLon + lonPadding
  };
}

function projectMonitoringPoint(point, bounds) {
  const lonRange = bounds.maxLon - bounds.minLon || 1;
  const latRange = bounds.maxLat - bounds.minLat || 1;
  const left = ((point.lon - bounds.minLon) / lonRange) * 76 + 12;
  const top = ((bounds.maxLat - point.lat) / latRange) * 68 + 14;
  return {
    left: left.toFixed(2),
    top: top.toFixed(2)
  };
}

function buildMonitoringMarkerOffsets(locations) {
  const groups = new Map();
  for (const location of locations) {
    const point = location.latestPoint;
    const vehicleId = location.vehicle?.id;
    if (!point || !vehicleId) continue;
    const key = `${point.lat.toFixed(4)}:${point.lon.toFixed(4)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(vehicleId);
  }
  const offsets = new Map();
  for (const vehicleIds of groups.values()) {
    if (vehicleIds.length === 1) {
      offsets.set(vehicleIds[0], { x: 0, y: 0 });
      continue;
    }
    const columns = Math.ceil(Math.sqrt(vehicleIds.length));
    const rows = Math.ceil(vehicleIds.length / columns);
    vehicleIds.forEach((vehicleId, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      offsets.set(vehicleId, {
        x: Math.round((column - (columns - 1) / 2) * 78),
        y: Math.round((row - (rows - 1) / 2) * 36)
      });
    });
  }
  return offsets;
}

function hasMonitoringCoordinates(location) {
  return Number.isFinite(location?.latestPoint?.lat) && Number.isFinite(location?.latestPoint?.lon);
}

function isYandexMapAvailable(config) {
  return config?.provider === "yandex_maps" && Boolean(config.enabled && config.apiKey);
}

function normalizeMapConfig(payload) {
  if (!payload || typeof payload !== "object") return { ...defaultMapConfig };
  return {
    provider: typeof payload.provider === "string" ? payload.provider : defaultMapConfig.provider,
    enabled: Boolean(payload.enabled),
    apiKey: typeof payload.apiKey === "string" ? payload.apiKey : defaultMapConfig.apiKey,
    lang: typeof payload.lang === "string" ? payload.lang : defaultMapConfig.lang,
    scriptUrl: typeof payload.scriptUrl === "string" ? payload.scriptUrl : defaultMapConfig.scriptUrl,
    csp: payload.csp !== false
  };
}

function normalizeMonitoringLocations(payload) {
  return Array.isArray(payload) ? payload.filter((item) => item?.vehicle?.id) : [];
}

function getMonitoringLocationByVehicleId(vehicleId) {
  return state.monitoring.locations.find((item) => item.vehicle?.id === vehicleId) || null;
}

function getFilteredMonitoringLocations() {
  const vehicleIds = new Set(getFilteredMonitoringVehicles().map((vehicle) => vehicle.id));
  return state.monitoring.locations.filter((item) => vehicleIds.has(item.vehicle?.id));
}

function resolveMonitoringSelectedVehicleId(preferredVehicleId = "", locations = getFilteredMonitoringLocations()) {
  const availableVehicleIds = new Set(locations.map((item) => item.vehicle?.id).filter(Boolean));
  if (preferredVehicleId && availableVehicleIds.has(preferredVehicleId)) return preferredVehicleId;
  if (state.monitoring.filters.vehicleId && availableVehicleIds.has(state.monitoring.filters.vehicleId)) {
    return state.monitoring.filters.vehicleId;
  }
  const orderVehicleId = state.orderWorkspace.detail?.assignments.find((assignment) => availableVehicleIds.has(assignment.vehicleId))?.vehicleId;
  if (orderVehicleId) return orderVehicleId;
  return locations[0]?.vehicle?.id || "";
}

function getSelectedMonitoringLocation(locations = getFilteredMonitoringLocations()) {
  return locations.find((item) => item.vehicle?.id === state.monitoring.selectedVehicleId) || null;
}

function selectMonitoringVehicle(vehicleId) {
  if (!vehicleId) return;
  state.monitoring.selectedVehicleId = vehicleId;
  window.location.hash = "#monitoring";
  renderMonitoring();
}

async function openMonitoringOrder(orderId) {
  if (!orderId) return;
  state.activeOrderTab = "monitoring";
  window.location.hash = "#orders";
  await selectOrder(orderId);
}

function formatMonitoringSensorValue(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  return String(value);
}

function formatMonitoringAuthType(authType) {
  if (authType === "api_token") return "API токен";
  if (authType === "login_password") return "Логин и пароль";
  if (authType === "oauth") return "OAuth";
  return authType || "Авторизация";
}

function renderOverview() {
  const activeOrders = state.orders.filter((order) => !["completed", "cancelled"].includes(order.status));
  const openIncidents = state.selectedOrderId
    ? state.orderWorkspace.incidents.filter((incident) => incident.status === "open").length
    : 0;
  const overdueReceivables = state.receivables.filter((item) => item.overdueDays > 0);
  const unpaidAmount = state.receivables.reduce((sum, item) => sum + (item.outstandingAmount || 0), 0);
  const fmsSummary = state.fms.summary || createEmptyFmsState().summary;

  ui.overviewMetrics.innerHTML = [
    renderMetricCard("Заявки", state.orders.length, "Всего в организации"),
    renderMetricCard("Активные", activeOrders.length, "Черновики и рейсы в работе"),
    renderMetricCard("Машины", state.masterData.vehicles.length, "Ресурсная база"),
    renderMetricCard("Водители", state.masterData.drivers.length, "Назначаемый персонал"),
    renderMetricCard("Ремонтные ограничения", fmsSummary.blockedVehicles, "Машины не готовы к назначению"),
    renderMetricCard("Сервисные работы", fmsSummary.activeServiceWorks, "В работе и на проверке"),
    renderMetricCard("Инциденты", openIncidents, "По выбранной заявке"),
    renderMetricCard("Дебиторка", formatMoney(unpaidAmount, "RUB"), `${overdueReceivables.length} просроченных счетов`)
  ].join("");

  const focusCard = state.orderWorkspace.detail
    ? `
      <article class="card">
        <div class="card-head">
          <h3>Текущий фокус</h3>
          <p>Единый контекст выбранной заявки.</p>
        </div>
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(state.orderWorkspace.detail.order.number)}</strong>
            ${renderStatusBadge(state.orderWorkspace.detail.order.status, statusTone(state.orderWorkspace.detail.order.status))}
          </div>
          <p>${escapeHtml(state.orderWorkspace.detail.order.cargo?.name ?? "Без описания груза")}</p>
          <div class="meta-line">
            <span>Точек: ${state.orderWorkspace.detail.points.length}</span>
            <span>Назначений: ${state.orderWorkspace.detail.assignments.length}</span>
            <span>Документов: ${state.orderWorkspace.documents.length}</span>
            <span>Инцидентов: ${state.orderWorkspace.incidents.filter((item) => item.status === "open").length}</span>
          </div>
        </div>
      </article>
    `
    : `
      <article class="card">
        <div class="card-head">
          <h3>Текущий фокус</h3>
          <p>Выберите заявку, чтобы получить единый рабочий контекст.</p>
        </div>
        <div class="empty-state">Выберите заявку в реестре, чтобы увидеть маршрут, документы, финансы и контроль исполнения.</div>
      </article>
    `;

  ui.overviewRail.innerHTML = `
    <article class="card">
      <div class="card-head">
        <h3>Рабочие очереди</h3>
        <p>Необработанные сигналы и операционные хвосты.</p>
      </div>
      <div class="list-stack">
        <div class="list-item">
          <div class="list-item-head">
            <strong>Уведомления</strong>
            ${renderStatusBadge(state.notifications.filter((item) => !item.readAt).length, state.notifications.some((item) => !item.readAt) ? "warning" : "success")}
          </div>
          <p>Непрочитанные уведомления в организации.</p>
        </div>
        <div class="list-item">
          <div class="list-item-head">
            <strong>Инвайты</strong>
            ${renderStatusBadge(state.invitations.filter((item) => item.status === "pending").length, state.invitations.some((item) => item.status === "pending") ? "warning" : "success")}
          </div>
          <p>Ожидающие приглашения пользователей.</p>
        </div>
        <div class="list-item">
          <div class="list-item-head">
            <strong>Интеграции</strong>
            ${renderStatusBadge(state.integrations.tasks.filter((item) => item.status === "failed").length, state.integrations.tasks.some((item) => item.status === "failed") ? "danger" : "success")}
          </div>
          <p>Ошибки обмена и статусы внешних систем.</p>
        </div>
        <div class="list-item">
          <div class="list-item-head">
            <strong>Задачи по правилам</strong>
            ${renderStatusBadge(state.communications.tasks.filter((item) => item.status === "open").length, state.communications.tasks.some((item) => item.status === "open") ? "warning" : "success")}
          </div>
          <p>Открытые задачи из правил сообщений.</p>
        </div>
      </div>
    </article>
    ${focusCard}
  `;
}

function renderCommercialOffice() {
  if (!ui.crmSummary) return;

  if (!state.sessionActive || !state.me) {
    ui.crmSummary.innerHTML = "";
    ui.crmState.innerHTML = renderWorkspaceState(
      "empty",
      "CRM появится после входа.",
      "Войдите в кабинет менеджера, чтобы увидеть pre-order, договоренности и claims."
    );
    clearCommercialOfficeLists();
    return;
  }

  if (!hasPermission("crm.read")) {
    ui.crmSummary.innerHTML = "";
    ui.crmState.innerHTML = renderWorkspaceState(
      "empty",
      "CRM недоступен для текущей роли.",
      "Сервер не выдал право crm.read; раздел скрыт в навигации и недоступен через API."
    );
    clearCommercialOfficeLists();
    return;
  }

  const workspace = state.commercialOffice || createEmptyCommercialOfficeState();
  const metrics = workspace.metrics || createEmptyCommercialOfficeState().metrics;
  const openRequests = (workspace.requests || []).filter((item) => item.status !== "converted" && item.status !== "lost");
  const openClaims = (workspace.claims || []).filter((item) => item.status === "open" || item.status === "in_review");
  const canManageCrm = hasPermission("crm.manage");

  ui.crmSummary.innerHTML = [
    renderMetricCard("CRM-карточки", metrics.cards, "Клиенты, перевозчики и партнеры"),
    renderMetricCard("Активные клиенты", metrics.activeClients, "Карточки client в работе"),
    renderMetricCard("Pre-order", metrics.openRequests, "Входящие запросы без заявки"),
    renderMetricCard("Claims", metrics.openClaims, "Открытые претензии"),
    renderMetricCard("Проблемные рейсы", metrics.problemTrips, "Открытые операционные сигналы"),
    renderMetricCard("Маржа", formatMoney(metrics.marginAmount, "RUB"), `${metrics.marginPercent || 0}% по pre-order`)
  ].join("");

  ui.crmState.innerHTML = state.workspaceStatus.loading
    ? renderWorkspaceState("loading", "CRM обновляется.", "Загружаю карточки, очереди, interactions и отчеты.")
    : state.workspaceStatus.error
      ? renderWorkspaceState(
          "error",
          "CRM workspace не обновился.",
          state.workspaceStatus.error,
          `<button type="button" class="ghost-button" data-action="role-workspace-refresh">Повторить</button>`
        )
      : (workspace.cards || []).length || openRequests.length || openClaims.length
        ? ""
        : renderWorkspaceState(
            "empty",
            "Коммерческий контур пуст.",
            "Создайте CRM-карточку или входящий запрос, чтобы появились очереди менеджера."
          );

  ui.crmRequestQueue.innerHTML = openRequests.length
    ? openRequests.slice(0, 12).map((request) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(request.number || request.id)}</strong>
            ${renderStatusBadge(request.status, statusTone(request.status))}
          </div>
          <p>${escapeHtml(request.title || formatCommercialDirection(request))}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatCommercialDirection(request))}</span>
            <span>${escapeHtml(lookupCounterpartyName(request.customerCounterpartyId) || "Клиент не выбран")}</span>
            <span>${escapeHtml(formatMoney(request.targetPriceAmount, "RUB"))}</span>
            <span>Маржа: ${escapeHtml(formatMoney(request.marginAmount, "RUB"))}</span>
          </div>
          ${canManageCrm
            ? `<div class="table-actions"><button type="button" data-action="crm-request-convert" data-id="${escapeAttribute(request.id)}">Создать заявку</button></div>`
            : ""}
        </div>
      `).join("")
    : `<div class="empty-state">Открытых pre-order нет.</div>`;

  ui.crmProblemQueue.innerHTML = (workspace.problemTrips || []).length
    ? workspace.problemTrips.slice(0, 10).map((trip) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(trip.orderNumber || trip.orderId)}</strong>
            ${renderStatusBadge(`${trip.openIncidents} инцид.`, trip.openIncidents ? "warning" : "success")}
          </div>
          <p>${escapeHtml(trip.customerName || "Клиент не указан")}</p>
          <div class="meta-line">
            <span>Менеджер: ${escapeHtml(lookupUserName(trip.managerUserId) || "не назначен")}</span>
            <span>Заявка: ${escapeHtml(lookupOrderNumber(trip.orderId) || trip.orderId)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Проблемных рейсов по CRM-клиентам нет.</div>`;

  ui.crmInteractions.innerHTML = (workspace.interactions || []).length
    ? workspace.interactions.slice(0, 10).map((interaction) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(displayLabel(interaction.channel))}</strong>
            ${renderStatusBadge(interaction.direction || "inbound", "info")}
          </div>
          <p>${escapeHtml(interaction.summary)}</p>
          <div class="meta-line">
            <span>${escapeHtml(lookupCommercialSubject(interaction))}</span>
            <span>${escapeHtml(formatDateTime(interaction.createdAt))}</span>
            ${interaction.nextActionAt ? `<span>След.: ${escapeHtml(formatDateTime(interaction.nextActionAt))}</span>` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Истории взаимодействий пока нет.</div>`;

  ui.crmClaims.innerHTML = openClaims.length
    ? openClaims.slice(0, 12).map((claim) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(claim.title)}</strong>
            ${renderStatusBadge(claim.severity, claim.severity === "high" ? "danger" : "warning")}
          </div>
          <p>${escapeHtml(claim.description)}</p>
          <div class="meta-line">
            <span>${renderStatusBadge(claim.status, statusTone(claim.status))}</span>
            <span>${escapeHtml(lookupCommercialClaimSubject(claim))}</span>
            <span>${escapeHtml(formatDateTime(claim.createdAt))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Открытых claims нет.</div>`;

  ui.crmReports.innerHTML = [
    renderCommercialReportTable("Клиенты", workspace.reports?.byClient),
    renderCommercialReportTable("Направления", workspace.reports?.byDirection),
    renderCommercialReportTable("Перевозчики", workspace.reports?.byCarrier),
    renderCommercialReportTable("Менеджеры", workspace.reports?.byManager),
    renderCommercialReportTable("Маржинальность", workspace.reports?.byMargin)
  ].join("");
}

function clearCommercialOfficeLists() {
  [
    ui.crmRequestQueue,
    ui.crmProblemQueue,
    ui.crmInteractions,
    ui.crmClaims,
    ui.crmReports
  ].forEach((node) => {
    if (node) node.innerHTML = "";
  });
}

function renderCommercialReportTable(title, report) {
  const rows = report?.rows || [];
  return `
    <div class="list-stack">
      <div class="list-item">
        <div class="list-item-head">
          <strong>${escapeHtml(title)}</strong>
          ${renderStatusBadge(rows.length, rows.length ? "info" : "muted")}
        </div>
        <p>Итого: ${escapeHtml(formatMoney(report?.totals?.marginAmount || 0, "RUB"))} маржи · ${report?.totals?.openClaims || 0} claims.</p>
      </div>
      ${renderTable([
        { label: "Группа", render: (row) => escapeHtml(row.label) },
        { label: "Запросы", render: (row) => String(row.requestsCount || 0) },
        { label: "Заявки", render: (row) => String(row.ordersCount || 0) },
        { label: "Выручка", render: (row) => escapeHtml(formatMoney(row.revenueAmount, "RUB")) },
        { label: "Маржа", render: (row) => escapeHtml(`${formatMoney(row.marginAmount, "RUB")} · ${row.marginPercent || 0}%`) },
        { label: "Claims", render: (row) => String(row.openClaims || 0) }
      ], rows.slice(0, 8), "Данных для отчета пока нет.")}
    </div>
  `;
}

function formatCommercialDirection(request) {
  return compactText(request?.direction?.from, "->", request?.direction?.to);
}

function lookupCommercialSubject(interaction) {
  if (interaction.cardId) return lookupCommercialCardLabel(interaction.cardId);
  if (interaction.counterpartyId) return lookupCounterpartyName(interaction.counterpartyId) || interaction.counterpartyId;
  if (interaction.clientRequestId) return lookupClientRequestNumber(interaction.clientRequestId) || interaction.clientRequestId;
  if (interaction.orderId) return lookupOrderNumber(interaction.orderId) || interaction.orderId;
  return displayLabel(interaction.subjectType || "interaction");
}

function lookupCommercialClaimSubject(claim) {
  if (claim.cardId) return lookupCommercialCardLabel(claim.cardId);
  if (claim.counterpartyId) return lookupCounterpartyName(claim.counterpartyId) || claim.counterpartyId;
  if (claim.orderId) return lookupOrderNumber(claim.orderId) || claim.orderId;
  if (claim.loadOrderId) return claim.loadOrderId;
  return displayLabel(claim.subjectType || "claim");
}

function lookupCommercialCard(cardId) {
  return state.commercialOffice.cards.find((card) => card.id === cardId);
}

function lookupCommercialCardLabel(cardId) {
  const card = lookupCommercialCard(cardId);
  if (!card) return cardId;
  return lookupCounterpartyName(card.counterpartyId) || card.counterpartyId || card.id;
}

function lookupCommercialCardPartyKind(cardId) {
  return lookupCommercialCard(cardId)?.partyKind || "client";
}

function lookupClientRequestNumber(requestId) {
  return state.commercialOffice.requests.find((request) => request.id === requestId)?.number;
}

function renderTeam() {
  ui.organizationName.value = state.organization?.name ?? "";
  syncTimezoneSelect(ui.organizationTimezone, state.organization?.timezone ?? defaultTimezone);

  const canReadUsers = hasPermission("users.read");
  const canCreateUsers = hasPermission("users.create");
  const canDisableUsers = hasPermission("users.disable");
  const canManageRoles = hasPermission("roles.manage");
  const assignableRoles = getAssignableRoles();
  const fixedRoles = getFixedRoles();
  const customRoles = getCustomRoles();

  toggleFormDisabled(ui.organizationForm, !hasPermission("organizations.update"));
  toggleFormDisabled(ui.userForm, !canCreateUsers || assignableRoles.length === 0);
  toggleFormDisabled(ui.inviteForm, !canCreateUsers || assignableRoles.length === 0);
  renderRoleAssignmentSelect(ui.userRole, assignableRoles);
  renderRoleAssignmentSelect(ui.inviteRole, assignableRoles);

  ui.rolesList.innerHTML = fixedRoles.length
    ? fixedRoles.map((role) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(roleLabel(role.code))}</strong>
            ${renderStatusBadge("fixed", "info")}
          </div>
          <p>${escapeHtml(roleDescription(role.code))}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatPermissionCount(role.permissions))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Базовые роли не загружены.</div>`;

  ui.customRolesList.innerHTML = customRoles.length
    ? customRoles.map((role) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(roleLabel(role.code))}</strong>
            ${renderStatusBadge(role.status, statusTone(role.status))}
          </div>
          <p>${escapeHtml(role.description || "Описание не указано.")}</p>
          <div class="meta-line">
            <span>Пользовательская должность</span>
            <span>${escapeHtml(formatPermissionCount(role.permissions))}</span>
          </div>
          ${canManageRoles ? `<div class="table-actions"><button type="button" class="ghost-button" data-action="role-edit" data-code="${escapeAttribute(role.code)}">Изменить</button></div>` : ""}
        </div>
      `).join("")
    : `<div class="empty-state">Пользовательских должностей нет.</div>`;

  ui.roleEditorCard.hidden = !canManageRoles;
  if (canManageRoles) applyRoleEditorState();

  if (!canReadUsers) {
    ui.usersList.innerHTML = `<div class="empty-state">Этот раздел доступен руководителю и сотрудникам с правом управления командой.</div>`;
    ui.invitationsList.innerHTML = "";
    ui.featureFlagsList.innerHTML = "";
    renderIssuedCredentials();
    return;
  }

  ui.usersList.innerHTML = state.users.length
    ? state.users.map((user) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(user.fullName)}</strong>
            ${renderStatusBadge(user.status, statusTone(user.status))}
          </div>
          <p>${escapeHtml(user.email)}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatRoleCodes(user.roleCodes || []))}</span>
            <span>${escapeHtml(user.phone || "Без телефона")}</span>
          </div>
          <div class="table-actions">
            ${canDisableUsers && user.status !== "disabled" ? `<button type="button" class="ghost-button" data-action="user-disable" data-id="${user.id}">Отключить</button>` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Сотрудники пока не созданы.</div>`;

  renderIssuedCredentials();

  ui.invitationsList.innerHTML = state.invitations.length
    ? state.invitations.map((invite) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(invite.email)}</strong>
            ${renderStatusBadge(invite.status, invite.status === "pending" ? "warning" : "info")}
          </div>
          <p>Роль: ${escapeHtml(formatRoleCodes(invite.roleCodes))}</p>
          <div class="meta-line">
            <span>Истекает: ${formatDateTime(invite.expiresAt)}</span>
          </div>
          ${canCreateUsers && invite.status === "pending" ? `<div class="table-actions"><button type="button" class="ghost-button" data-action="invitation-revoke" data-id="${invite.id}">Отозвать</button></div>` : ""}
        </div>
      `).join("")
    : `<div class="empty-state">Нет активных приглашений.</div>`;

  ui.featureFlagsList.innerHTML = state.featureFlags.length
    ? state.featureFlags.map((flag) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(flag.description || displayLabel(flag.key))}</strong>
            ${renderStatusBadge(flag.enabled ? "enabled" : "disabled", flag.enabled ? "success" : "warning")}
          </div>
          <p>${escapeHtml(flag.enabled ? "Возможность включена." : "Возможность выключена.")}</p>
        </div>
      `).join("")
    : `<div class="empty-state">Дополнительные возможности не настроены.</div>`;
}

function createEmptyRolePermissionCatalog() {
  return {
    permissions: [],
    blocks: []
  };
}

function createEmptyRoleEditor() {
  return {
    code: "",
    name: "",
    description: "",
    permissions: [],
    status: "active"
  };
}

function renderRoleAssignmentSelect(select, roles) {
  const selectedValue = select.value;
  select.innerHTML = roles.length
    ? roles.map((role) => `<option value="${escapeAttribute(role.code)}">${escapeHtml(roleLabel(role.code))}</option>`).join("")
    : `<option value="">Нет доступных должностей</option>`;
  restoreSelectValue(select, selectedValue);
  if (!select.value && roles[0]) select.value = roles[0].code;
}

function applyRoleEditorState() {
  syncRoleEditorState();
  const draft = state.roleEditor;
  ui.roleName.value = draft.name;
  ui.roleDescription.value = draft.description;
  ui.rolePermissionMatrix.innerHTML = renderRolePermissionMatrix();
  ui.roleEditorMeta.innerHTML = draft.code
    ? `
        <span>Редактирование должности</span>
        <span>${escapeHtml(formatPermissionCount(draft.permissions))}</span>
        ${renderStatusBadge(draft.status, statusTone(draft.status))}
      `
    : `
        <span>Новая пользовательская должность</span>
        <span>${escapeHtml(formatPermissionCount(draft.permissions))}</span>
      `;
  ui.roleSubmitButton.textContent = draft.code ? "Сохранить должность" : "Создать должность";
  ui.roleResetButton.textContent = draft.code ? "Новая должность" : "Очистить";
  ui.roleArchiveButton.hidden = !draft.code;
  ui.roleArchiveButton.textContent = draft.status === "archived" ? "Вернуть в работу" : "Перевести в архив";
}

function renderRolePermissionMatrix() {
  const blocks = normalizeRolePermissionBlocks();
  if (!blocks.length) return `<div class="empty-state">Каталог прав недоступен.</div>`;

  return `
    <div class="table-frame permission-matrix-frame">
      <table class="permission-matrix-table">
        <thead>
          <tr>
            <th>Блок</th>
            <th>Просмотр</th>
            <th>Управление</th>
          </tr>
        </thead>
        <tbody>
          ${blocks.map((block) => `
            <tr>
              <td>
                <div class="permission-block-title">
                  <strong>${escapeHtml(block.label || displayLabel(block.key))}</strong>
                  ${block.description ? `<span class="permission-block-copy">${escapeHtml(block.description)}</span>` : ""}
                </div>
              </td>
              <td>${renderRolePermissionCell(block.viewPermissions)}</td>
              <td>${renderRolePermissionCell(block.managePermissions)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderRolePermissionCell(permissions = []) {
  if (!permissions.length) return `<span class="permission-empty">—</span>`;
  const selectedPermissions = new Set(state.roleEditor.permissions);
  return `
    <div class="permission-list">
      ${permissions.map((permission) => `
        <label class="permission-option" title="${escapeAttribute(permission)}">
          <input
            type="checkbox"
            name="rolePermission"
            value="${escapeAttribute(permission)}"
            ${selectedPermissions.has(permission) ? "checked" : ""}
          >
          <span>${escapeHtml(permissionActionLabel(permission))}</span>
        </label>
      `).join("")}
    </div>
  `;
}

function normalizeRolePermissionBlocks() {
  const permissionPool = Array.from(new Set([
    ...(state.rolePermissionCatalog.permissions || []),
    ...(state.roleEditor.permissions || [])
  ].filter(Boolean)));
  const availablePermissions = new Set(permissionPool);
  const seenPermissions = new Set();
  const blocks = (state.rolePermissionCatalog.blocks || []).map((block) => ({
    key: block.key,
    label: block.label,
    description: block.description,
    viewPermissions: Array.from(new Set((block.viewPermissions || []).filter((permission) => {
      if (!permission || (availablePermissions.size && !availablePermissions.has(permission)) || seenPermissions.has(permission)) return false;
      seenPermissions.add(permission);
      return true;
    }))),
    managePermissions: Array.from(new Set((block.managePermissions || []).filter((permission) => {
      if (!permission || (availablePermissions.size && !availablePermissions.has(permission)) || seenPermissions.has(permission)) return false;
      seenPermissions.add(permission);
      return true;
    })))
  }));

  const extraPermissions = permissionPool.filter((permission) => !seenPermissions.has(permission));
  if (extraPermissions.length) {
    blocks.push({
      key: "other",
      label: "Дополнительно",
      description: "",
      viewPermissions: extraPermissions.filter((permission) => isViewPermission(permission)),
      managePermissions: extraPermissions.filter((permission) => !isViewPermission(permission))
    });
  }

  return blocks.filter((block) => block.viewPermissions.length || block.managePermissions.length);
}

function isViewPermission(permission) {
  const action = permission.split(".").pop() || "";
  return ["read", "view"].includes(action);
}

function permissionActionLabel(permission) {
  const action = permission.split(".").pop() || permission;
  return permissionActionLabels[action] || displayLabel(action).replaceAll("_", " ");
}

function roleToEditorDraft(role) {
  return {
    code: role.code || "",
    name: role.name || "",
    description: role.description || "",
    permissions: Array.from(new Set((role.permissions || []).filter(Boolean))),
    status: role.status || "active"
  };
}

function resetRoleEditor() {
  state.roleEditor = createEmptyRoleEditor();
}

function selectRoleForEditing(roleCode) {
  state.roleEditor = roleToEditorDraft(requireEditableRole(roleCode));
  renderTeam();
  ui.roleName.focus();
}

function syncRoleEditorDraftFromForm() {
  if (ui.roleEditorCard.hidden) return;
  state.roleEditor = {
    ...state.roleEditor,
    name: ui.roleName.value.trim(),
    description: ui.roleDescription.value.trim(),
    permissions: Array.from(ui.rolePermissionMatrix.querySelectorAll("input[name='rolePermission']:checked")).map((input) => input.value)
  };
}

function syncRoleEditorState() {
  const availablePermissions = state.rolePermissionCatalog.permissions.length
    ? new Set(state.rolePermissionCatalog.permissions)
    : null;

  if (!state.roleEditor.code) {
    state.roleEditor.permissions = availablePermissions
      ? state.roleEditor.permissions.filter((permission) => availablePermissions.has(permission))
      : state.roleEditor.permissions;
    return;
  }

  const role = state.roles.find((item) => item.code === state.roleEditor.code && item.kind === "custom");
  if (!role) {
    state.roleEditor = createEmptyRoleEditor();
    return;
  }

  state.roleEditor = {
    ...state.roleEditor,
    status: role.status || "active",
    name: state.roleEditor.name,
    description: state.roleEditor.description,
    permissions: availablePermissions
      ? state.roleEditor.permissions.filter((permission) => availablePermissions.has(permission))
      : state.roleEditor.permissions
  };
}

function requireEditableRole(roleCode) {
  const role = state.roles.find((item) => item.code === roleCode && item.kind === "custom");
  if (!role) throw new Error("Выберите пользовательскую должность.");
  return role;
}

function getVisibleRoles() {
  const roles = hasRole("system_admin")
    ? state.roles
    : state.roles.filter((role) => role.code !== "system_admin" && role.code !== "integration_user");
  return sortRoles(roles);
}

function getFixedRoles() {
  return getVisibleRoles().filter((role) => role.kind === "fixed");
}

function getCustomRoles() {
  return getVisibleRoles().filter((role) => role.kind === "custom");
}

function sortRoles(roles = []) {
  return [...roles].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "fixed" ? -1 : 1;
    if (left.kind === "fixed") {
      const leftIndex = fixedRoleDisplayOrder.indexOf(left.code);
      const rightIndex = fixedRoleDisplayOrder.indexOf(right.code);
      return (leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex);
    }
    if (left.status !== right.status) return left.status === "active" ? -1 : 1;
    return roleLabel(left.code).localeCompare(roleLabel(right.code), "ru");
  });
}

function getAssignableRoles() {
  if (!hasPermission("users.create")) return [];
  const activeRoles = getVisibleRoles().filter((role) => role.status === "active");
  if (hasRole("system_admin")) return activeRoles;
  if (hasRole("organization_admin")) {
    return activeRoles.filter((role) => role.kind === "custom" || organizationAssignableRoleCodes.has(role.code));
  }
  if (hasRole("manager")) return activeRoles.filter((role) => managerAssignableRoleCodes.has(role.code));
  return [];
}

function roleLabel(roleCode) {
  const role = state.roles.find((item) => item.code === roleCode);
  if (role?.kind === "custom" && role.name) return role.name;
  return roleCatalog[roleCode]?.label ?? role?.name ?? displayLabel(roleCode);
}

function roleDescription(roleCode) {
  const role = state.roles.find((item) => item.code === roleCode);
  if (role?.kind === "custom") return role.description || "Пользовательская должность.";
  return roleCatalog[roleCode]?.description ?? role?.description ?? "Рабочая роль сотрудника.";
}

function formatRoleCodes(roleCodes = []) {
  return roleCodes.map((roleCode) => roleLabel(roleCode)).join(", ") || "Роль не назначена";
}

function formatPermissionCount(permissions = []) {
  const count = Array.isArray(permissions) ? permissions.length : 0;
  return `${count} ${pluralize(count, "право", "права", "прав")}`;
}

function pluralize(value, one, few, many) {
  const absolute = Math.abs(Number(value)) % 100;
  const lastDigit = absolute % 10;
  if (absolute > 10 && absolute < 20) return many;
  if (lastDigit > 1 && lastDigit < 5) return few;
  if (lastDigit === 1) return one;
  return many;
}

function hasRole(roleCode) {
  return Boolean(state.me?.roleCodes?.includes(roleCode));
}

function rememberIssuedCredentials(credentials) {
  state.issuedCredentials = [
    credentials,
    ...state.issuedCredentials.filter((item) => item.login !== credentials.login)
  ].slice(0, 12);
}

function renderIssuedCredentials() {
  if (!ui.issuedCredentialsList) return;
  ui.issuedCredentialsList.innerHTML = state.issuedCredentials.length
    ? state.issuedCredentials.map((item) => `
        <div class="list-item credential-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.fullName || "Сотрудник")}</strong>
            ${renderStatusBadge(formatRoleCodes(item.roleCodes), "info")}
          </div>
          <div class="credential-grid">
            <span>Логин</span>
            <strong>${escapeHtml(item.login)}</strong>
            <span>Пароль</span>
            <strong>${escapeHtml(item.password)}</strong>
          </div>
          <p>Передайте эти данные сотруднику. После обновления страницы пароль скрывается.</p>
        </div>
      `).join("")
    : `<div class="empty-state">После создания сотрудника здесь появятся логин и пароль для передачи.</div>`;
}

function generateEmployeePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const values = new Uint32Array(10);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
}

function renderAdminPlatform() {
  const canRead = hasPermission("admin_platform.read");
  const canManage = hasPermission("admin_platform.manage");
  applyOrderDynamicSchema();
  toggleFormDisabled(ui.adminModuleForm, !canManage);
  toggleFormDisabled(ui.adminFieldSchemaForm, !canManage);
  toggleFormDisabled(ui.adminServiceUserForm, !canManage);
  toggleFormDisabled(ui.adminBillingAccountForm, !canManage);
  toggleFormDisabled(ui.adminBillingDocumentForm, !canManage);
  toggleFormDisabled(ui.adminBillingPaymentForm, !canManage);
  toggleFormDisabled(ui.adminBillingWriteOffForm, !canManage);

  if (!canRead) {
    ui.adminModulesSummary.innerHTML = `<div class="empty-state">Нет доступа к настройкам платформы.</div>`;
    ui.adminModulesList.innerHTML = "";
    ui.adminFieldSchemasList.innerHTML = "";
    ui.adminServiceUserCredentials.innerHTML = "";
    ui.adminServiceUsersList.innerHTML = "";
    ui.adminBillingSummary.innerHTML = "";
    ui.adminBillingDocumentsList.innerHTML = "";
    ui.adminCatalogRoutes.innerHTML = "";
    ui.adminCatalogDocuments.innerHTML = "";
    ui.adminCatalogSystems.innerHTML = "";
    ui.adminCatalogClassifications.innerHTML = "";
    return;
  }

  syncAdminModuleOptions();
  syncAdminFieldKeyOptions();
  syncAdminFieldSchemaForm();
  syncAdminServiceUserSystemOptions();
  syncAdminBillingDocumentOptions();

  const admin = state.adminPlatform;
  const modules = admin.modules || [];
  const fieldSchemas = admin.fieldSchemas || [];
  const serviceUsers = admin.serviceUsers || [];
  const billingAccount = admin.billingAccount;
  const billingSummary = admin.billingSummary || { outstandingAmount: 0, paidAmount: 0, writtenOffAmount: 0 };
  const billingDocuments = admin.billingDocuments || [];
  const billingPayments = admin.billingPayments || [];
  const billingWriteOffs = admin.billingWriteOffs || [];

  if (billingAccount) {
    ui.adminBillingEdition.value = billingAccount.edition || "school";
    ui.adminBillingStatus.value = billingAccount.licenseStatus || "active";
    ui.adminBillingFrom.value = toDateInputValue(billingAccount.licenseFrom);
    ui.adminBillingTo.value = toDateInputValue(billingAccount.licenseTo);
    ui.adminBillingSeats.value = String(billingAccount.seatsIncluded ?? 1);
    ui.adminBillingAutoRenew.checked = Boolean(billingAccount.autoRenew);
    ui.adminBillingComment.value = billingAccount.comment || "";
  }

  ui.adminModulesSummary.innerHTML = `
    <div class="meta-line">
      <span>Модулей: ${modules.length}</span>
      <span>Включено: ${modules.filter((item) => item.enabled).length}</span>
      <span>Доступно: ${modules.filter((item) => getAdminModuleEffective(item).available).length}</span>
    </div>
  `;
  ui.adminModulesList.innerHTML = modules.length
    ? modules.map((module) => {
        const effective = getAdminModuleEffective(module);
        return `
          <div class="list-item">
            <div class="list-item-head">
              <strong>${escapeHtml(adminModuleLabel(module))}</strong>
              ${renderStatusBadge(module.enabled ? "enabled" : "disabled", module.enabled ? "success" : "warning")}
            </div>
            <p>${escapeHtml(adminModuleDescription(module))}</p>
            <div class="meta-line">
              <span>доступ: ${renderStatusBadge(effective.available ? "available" : "blocked", effective.available ? "success" : "danger")}</span>
              ${effective.earlyAccessEnabled ? `<span>${renderStatusBadge("early_access", "info")}</span>` : ""}
            </div>
            <div class="table-actions">
              <button type="button" class="ghost-button" data-action="admin-module-select" data-key="${module.key}">Настроить</button>
            </div>
          </div>
        `;
      }).join("")
    : `<div class="empty-state">Модули платформы не загружены.</div>`;

  ui.adminFieldSchemasList.innerHTML = fieldSchemas.length
    ? fieldSchemas.map((schema) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(schema.label)}</strong>
            ${renderStatusBadge(schema.required ? "required" : "optional", schema.required ? "warning" : "info")}
          </div>
          <p>${escapeHtml(fieldEntityLabel(schema.entityType))}</p>
          <div class="meta-line">
            <span>${renderStatusBadge(schema.visible ? "visible" : "hidden", schema.visible ? "success" : "danger")}</span>
            <span>${escapeHtml(schema.helpText || "Без подсказки")}</span>
          </div>
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="admin-field-schema-select" data-entity="${schema.entityType}" data-key="${schema.fieldKey}">Настроить</button>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Настройки полей не найдены.</div>`;

  ui.adminServiceUserCredentials.innerHTML = admin.issuedCredentials
    ? `
        <div class="list-item">
          <div class="list-item-head">
            <strong>Последний пароль</strong>
            ${renderStatusBadge("new", "warning")}
          </div>
          <p>${escapeHtml(admin.issuedCredentials.email)}</p>
          <div class="meta-line">
            <span>пароль: ${escapeHtml(admin.issuedCredentials.password)}</span>
          </div>
        </div>
      `
    : `<div class="empty-state">После создания или обновления здесь появится пароль.</div>`;

  ui.adminServiceUsersList.innerHTML = serviceUsers.length
    ? serviceUsers.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.name)}</strong>
            ${renderStatusBadge(item.status, item.status === "active" ? "success" : "warning")}
          </div>
          <p>${escapeHtml(item.email)}</p>
          <div class="meta-line">
            <span>${escapeHtml(item.systemId || "вручную")}</span>
            <span>${escapeHtml((item.scopes || []).join(", ") || "Без разрешений")}</span>
            <span>обновлен: ${formatDateTime(item.lastRotatedAt)}</span>
          </div>
          <div class="table-actions">
            ${item.status === "active" ? `<button type="button" class="ghost-button" data-action="admin-service-user-rotate" data-id="${item.id}">Обновить пароль</button>` : ""}
            ${item.status === "active" ? `<button type="button" class="ghost-button" data-action="admin-service-user-disable" data-id="${item.id}">Отключить</button>` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Сервисные пользователи пока не созданы.</div>`;

  ui.adminBillingSummary.innerHTML = billingAccount
    ? `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(displayLabel(billingAccount.edition))}</strong>
            ${renderStatusBadge(billingAccount.licenseStatus, billingStatusTone(billingAccount.licenseStatus))}
          </div>
          <p>${escapeHtml(`${toDateInputValue(billingAccount.licenseFrom) || "—"} → ${toDateInputValue(billingAccount.licenseTo) || "—"}`)}</p>
          <div class="meta-line">
            <span>мест: ${billingAccount.seatsIncluded ?? 0}</span>
            <span>к оплате: ${formatMoney(billingSummary.outstandingAmount, "RUB")}</span>
            <span>оплачено: ${formatMoney(billingSummary.paidAmount, "RUB")}</span>
            <span>списано: ${formatMoney(billingSummary.writtenOffAmount, "RUB")}</span>
          </div>
        </div>
      `
    : `<div class="empty-state">Настройки пока не заполнены.</div>`;

  ui.adminBillingDocumentsList.innerHTML = `
    <div class="list-stack">
      ${billingDocuments.length
        ? billingDocuments.map((item) => `
            <div class="list-item">
              <div class="list-item-head">
                <strong>${escapeHtml(item.number)}</strong>
                ${renderStatusBadge(item.status, statusTone(item.status))}
              </div>
              <p>${escapeHtml(displayLabel(item.kind))}</p>
              <div class="meta-line">
                <span>${formatMoney(item.amount, item.currency)}</span>
                <span>${escapeHtml(`${toDateInputValue(item.periodFrom) || "—"} → ${toDateInputValue(item.periodTo) || "—"}`)}</span>
              </div>
            </div>
          `).join("")
        : `<div class="empty-state">Расчетных документов пока нет.</div>`}
      <div class="bordered-top"></div>
      ${billingPayments.length
        ? billingPayments.map((item) => `
            <div class="list-item">
              <div class="list-item-head">
                <strong>Платеж: ${escapeHtml(displayLabel(item.method))}</strong>
                ${renderStatusBadge(formatMoney(item.amount, item.currency), "success")}
              </div>
              <p>${escapeHtml(lookupBillingDocumentNumber(item.documentId) || item.documentId)}</p>
              <div class="meta-line">
                <span>${formatDateTime(item.receivedAt || item.createdAt)}</span>
              </div>
            </div>
          `).join("")
        : `<div class="empty-state">Платежей еще нет.</div>`}
      <div class="bordered-top"></div>
      ${billingWriteOffs.length
        ? billingWriteOffs.map((item) => `
            <div class="list-item">
              <div class="list-item-head">
                <strong>Списание</strong>
                ${renderStatusBadge(formatMoney(item.amount, item.currency), "warning")}
              </div>
              <p>${escapeHtml(item.reason || "Корректировка")}</p>
              <div class="meta-line">
                <span>${escapeHtml(lookupBillingDocumentNumber(item.documentId) || item.documentId)}</span>
                <span>${formatDateTime(item.createdAt)}</span>
              </div>
            </div>
          `).join("")
        : `<div class="empty-state">Списаний еще нет.</div>`}
    </div>
  `;

  ui.adminCatalogRoutes.innerHTML = renderCatalogGroup("Шаблоны маршрутов", admin.catalog?.routeTemplates, "Маршрутные шаблоны не найдены.");
  ui.adminCatalogDocuments.innerHTML = renderCatalogGroup("Шаблоны документов", admin.catalog?.documentTemplates, "Шаблоны документов не найдены.");
  ui.adminCatalogSystems.innerHTML = renderCatalogGroup("Системы обмена", admin.catalog?.integrationSystems, "Интеграции пока не созданы.");
  ui.adminCatalogClassifications.innerHTML = renderCatalogGroup("Классификаторы", admin.catalog?.classifications, "Классификаторы пусты.");
}

function renderRegistry() {
  const config = registryConfigs[state.activeRegistry];
  const records = state.masterData[state.activeRegistry] ?? [];
  const editing = records.find((record) => record.id === state.registryEditingId);

  ui.registryFormTitle.textContent = editing ? `Редактирование: ${config.title}` : `Новая запись: ${config.title}`;
  ui.registryFormHint.textContent = config.subtitle;
  ui.registryTitle.textContent = config.title;
  ui.registrySubtitle.textContent = `${records.length} записей`;
  ui.registrySubmitButton.textContent = editing ? "Сохранить изменения" : "Создать запись";

  ui.registryFields.innerHTML = config.fields.map((field) => renderField(field, editing?.[field.key])).join("");
  ui.registryTable.innerHTML = renderTable(
    [
      ...config.columns,
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            ${state.activeRegistry === "counterparties" && item.type === "carrier" ? `<button type="button" class="ghost-button" data-action="carrier-profile-open" data-id="${escapeAttribute(item.id)}">Профиль</button>` : ""}
            ${config.editable ? `<button type="button" class="ghost-button" data-action="registry-edit" data-id="${escapeAttribute(item.id)}">Изменить</button>` : ""}
            <button type="button" class="ghost-button" data-action="registry-archive" data-id="${escapeAttribute(item.id)}">Архив</button>
          </div>
        `
      }
    ],
    records,
    "В выбранном справочнике пока нет записей."
  );
  renderCarrierProfile();

  Array.from(ui.registryTabs.querySelectorAll("button")).forEach((button) => {
    button.dataset.action = "registry-tab";
    button.classList.toggle("is-active", button.dataset.entity === state.activeRegistry);
  });
}

function renderCarrierProfile() {
  if (!ui.registryCarrierProfileCard || !ui.registryCarrierProfile) return;
  const profileState = state.carrierProfile;
  const visible = state.activeRegistry === "counterparties" && Boolean(profileState.selectedCounterpartyId || profileState.data);
  ui.registryCarrierProfileCard.hidden = !visible;
  if (!visible) {
    ui.registryCarrierProfile.innerHTML = "";
    return;
  }

  if (profileState.loading) {
    ui.registryCarrierProfile.innerHTML = `<div class="empty-state">Загрузка профиля перевозчика.</div>`;
    return;
  }

  const profile = profileState.data;
  if (!profile) {
    ui.registryCarrierProfile.innerHTML = `<div class="empty-state">Выберите перевозчика в реестре.</div>`;
    return;
  }

  const counterparty = profile.counterparty || {};
  const quality = profile.quality || {};
  const activeBlocks = (profile.blockReasons || []).filter((item) => !item.resolvedAt);
  const history = (profile.history || []).slice(-8).reverse();

  ui.registryCarrierProfile.innerHTML = `
    <div class="card-head row-space">
      <div>
        <h3>${escapeHtml(counterparty.name || "Профиль перевозчика")}</h3>
        <p>${escapeHtml(compactText(counterparty.inn, counterparty.kpp, counterparty.contactPhone) || "Карточка перевозчика")}</p>
      </div>
      <button type="button" class="ghost-button" data-action="carrier-quality-recalculate" data-id="${escapeAttribute(counterparty.id)}">Пересчитать качество</button>
    </div>
    <div class="inline-stats">
      ${renderInlineStat("Quality score", `${quality.score ?? "—"} / ${quality.grade ?? "—"}`)}
      ${renderInlineStat("Заявки loads", (profile.loadOrders || []).length)}
      ${renderInlineStat("Заказы TMS", (profile.orders || []).length)}
      ${renderInlineStat("Документы", (profile.documents || []).length)}
      ${renderInlineStat("Оплаты", (profile.payments || []).length)}
      ${renderInlineStat("Открытые инциденты", (profile.incidents || []).filter((item) => item.status === "open").length)}
    </div>
    <div class="two-column-grid bordered-top">
      <div class="list-stack">
        <h4>Причины качества</h4>
        ${(quality.reasons || []).length
          ? quality.reasons.map((reason) => `<div class="list-item"><p>${escapeHtml(reason)}</p></div>`).join("")
          : `<div class="empty-state">Причины пока не рассчитаны.</div>`}
      </div>
      <div class="list-stack">
        <h4>Активные блокировки</h4>
        ${activeBlocks.length
          ? activeBlocks.map((reason) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${escapeHtml(displayLabel(reason.code))}</strong>
                  ${renderStatusBadge("blocked", "danger")}
                </div>
                <p>${escapeHtml(reason.comment || "Без комментария")}</p>
                <span>${escapeHtml(formatDateTime(reason.createdAt) || "—")}</span>
              </div>
            `).join("")
          : `<div class="empty-state">Активных блокировок нет.</div>`}
      </div>
    </div>
    <div class="two-column-grid bordered-top">
      <div class="list-stack">
        <h4>Правила исправления карточки</h4>
        ${(profile.correctionRules || []).length
          ? profile.correctionRules.map((rule) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${escapeHtml(displayLabel(rule.kind))}</strong>
                  ${renderStatusBadge(rule.action, "info")}
                </div>
                <p>${escapeHtml(rule.reason)}</p>
                <span>${escapeHtml(rule.targetCounterpartyId ? `Цель: ${lookupCounterpartyName(rule.targetCounterpartyId) || rule.targetCounterpartyId}` : "Без целевой карточки")}</span>
              </div>
            `).join("")
          : `<div class="empty-state">Правила исправления не заданы.</div>`}
      </div>
      <div class="list-stack">
        <h4>История изменений</h4>
        ${history.length
          ? history.map((event) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${escapeHtml(displayLabel(event.action))}</strong>
                  <span>${escapeHtml(formatDateTime(event.createdAt) || "—")}</span>
                </div>
                <p>${escapeHtml(formatCounterpartyChangeSummary(event))}</p>
              </div>
            `).join("")
          : `<div class="empty-state">История пуста.</div>`}
      </div>
    </div>
    <div class="table-frame bordered-top">
      ${renderTable([
        { label: "Заказ", render: (order) => escapeHtml(order.number || order.id) },
        { label: "Статус", render: (order) => renderStatusBadge(order.status, statusTone(order.status)) },
        { label: "План", render: (order) => escapeHtml(compactText(formatDateTime(order.plannedStartAt), formatDateTime(order.plannedEndAt)) || "—") }
      ], profile.orders || [], "Связанных заказов TMS пока нет.")}
    </div>
  `;
}

function formatCounterpartyChangeSummary(event) {
  const keys = Object.keys(event.changes || {});
  if (keys.length) return keys.join(", ");
  if (event.payload?.matchedBy) return `Совпадение: ${event.payload.matchedBy}`;
  if (event.payload?.reason?.comment) return event.payload.reason.comment;
  if (event.payload?.rule?.reason) return event.payload.rule.reason;
  return "Без изменений полей.";
}

function renderPlanning() {
  renderVehicleSelect(ui.planningVehicleId);
  renderVehicleSelect(ui.planningCommentVehicleId);

  const board = state.planning.board;
  ui.planningBoardMeta.innerHTML = board
    ? `
      <div class="meta-line">
        <span>Ревизия: ${board.revision}</span>
        <span>Сгенерировано: ${formatDateTime(board.generatedAt)}</span>
        <span>Строк: ${board.rows.length}</span>
        <span>Городов: ${board.cities.length}</span>
      </div>
    `
    : `<div class="empty-state">Доска пока не загружена.</div>`;

  ui.planningRecommendations.innerHTML = state.planning.recommendations.length
    ? state.planning.recommendations.map((recommendation) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(recommendation.vehicleId) || recommendation.vehicleId)}</strong>
            ${renderStatusBadge(recommendation.status, statusTone(recommendation.status))}
          </div>
          <p>Заявка ${escapeHtml(lookupOrderNumber(recommendation.orderId) || recommendation.orderId)} · оценка ${recommendation.score}</p>
          <div class="meta-line">
            <span>${escapeHtml((recommendation.reasons || []).join("; ") || "Без причин")}</span>
          </div>
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="planning-recommendation" data-id="${recommendation.id}" data-decision="accept">Принять</button>
            <button type="button" class="ghost-button" data-action="planning-recommendation" data-id="${recommendation.id}" data-decision="reject">Отклонить</button>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Рекомендации пока не сгенерированы.</div>`;

  ui.planningBoardRows.innerHTML = board
    ? renderTable(
        [
          { label: "Машина", render: (row) => escapeHtml(row.vehicle.plateNumber) },
          { label: "Доступность", render: (row) => renderStatusBadge(row.availabilityStatus, statusTone(row.availabilityStatus)) },
          { label: "Город", render: (row) => escapeHtml(row.availabilityCity || row.arrivalForecast?.city || "—") },
          { label: "Текущий рейс", render: (row) => escapeHtml(row.currentOrder?.number || "—") },
          { label: "Следующий рейс", render: (row) => escapeHtml(row.nextOrder?.number || "—") },
          { label: "Блокеры", render: (row) => escapeHtml((row.blockers || []).join(", ") || "—") }
        ],
        board.rows,
        "В текущем горизонте строк доски нет."
      )
    : `<div class="empty-state">Загрузите доску планирования.</div>`;

  ui.planningEvents.innerHTML = state.planning.events.length
    ? state.planning.events.map((entry) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(entry.type)}</strong>
            ${renderStatusBadge(`rev ${entry.revision}`, "info")}
          </div>
          <p>${escapeHtml(entry.message)}</p>
          <div class="meta-line">
            <span>${formatDateTime(entry.createdAt)}</span>
            <span>${escapeHtml(entry.createdByUserId)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">События планирования пока не загружены.</div>`;
}

function renderFms() {
  const summary = state.fms.summary || createEmptyFmsState().summary;
  ui.fmsSummary.innerHTML = [
    renderMetricCard("Заблокировано", summary.blockedVehicles, "ТС не готовы к назначению"),
    renderMetricCard("В сервисе", summary.activeServiceWorks, "В работе и на проверке"),
    renderMetricCard("Запросы водителей", summary.openDriverRequests, "Открытые и принятые обращения"),
    renderMetricCard("Выпуск закрыт", summary.releaseBlocked, "Последние запреты выпуска"),
    state.fms.generatedAt
      ? `
        <div class="list-item">
          <div class="list-item-head">
            <strong>Сформировано</strong>
            ${renderStatusBadge("workspace", "info")}
          </div>
          <p>${escapeHtml(formatDateTime(state.fms.generatedAt))}</p>
          <div class="meta-line">
            <span>${state.fms.readiness.length} строк готовности</span>
            <span>${state.fms.maintenancePlans.length} планов</span>
          </div>
        </div>
      `
      : `<div class="empty-state">Контур эксплуатации пока не загружен.</div>`
  ].join("");

  ui.fmsReadinessTable.innerHTML = state.fms.readiness.length
    ? renderTable(
        [
          { label: "Машина", render: (item) => escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId) },
          { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
          { label: "Причина", render: (item) => escapeHtml(item.reason || "—") },
          { label: "Блокеры", render: (item) => escapeHtml((item.blockers || []).join(", ") || "—") }
        ],
        state.fms.readiness,
        "Строк готовности нет."
      )
    : `<div class="empty-state">Строк готовности нет.</div>`;

  ui.fmsServiceWorksList.innerHTML = state.fms.serviceWorks.length
    ? state.fms.serviceWorks.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId)}</strong>
            ${renderStatusBadge(item.status, statusTone(item.status))}
          </div>
          <p>${escapeHtml(cleanOperationalText(item.servicePoint || displayLabel(item.type)))}</p>
          <div class="meta-line">
            <span>${escapeHtml(displayLabel(item.type))}</span>
            <span>${escapeHtml(item.assignedMechanicUserId ? lookupUserName(item.assignedMechanicUserId) || item.assignedMechanicUserId : "Без механика")}</span>
            <span>${formatDateTime(item.startedAt || item.createdAt)}</span>
          </div>
          <div class="table-actions">
            ${!["completed", "cancelled"].includes(item.status) ? `<button type="button" class="ghost-button" data-action="fms-service-quality-check" data-id="${item.id}">На проверку</button>` : ""}
            ${!["completed", "cancelled", "released"].includes(item.status) ? `<button type="button" class="ghost-button" data-action="fms-service-release" data-id="${item.id}">Выпустить</button>` : ""}
            ${item.status !== "completed" && item.status !== "cancelled" ? `<button type="button" class="ghost-button" data-action="fms-service-complete" data-id="${item.id}">Завершить</button>` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Сервисные работы отсутствуют.</div>`;

  ui.fmsMaintenancePlansList.innerHTML = state.fms.maintenancePlans.length
    ? state.fms.maintenancePlans.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId)}</strong>
            ${renderStatusBadge(item.status, statusTone(item.status))}
          </div>
          <p>${escapeHtml(cleanOperationalText(item.reason))}</p>
          <div class="meta-line">
            <span>${escapeHtml(displayLabel(item.type))}</span>
            <span>${escapeHtml(item.city || "Без города")}</span>
            <span>${formatDateTime(item.startsAt)} - ${formatDateTime(item.endsAt)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Планы ТО отсутствуют.</div>`;

  ui.fmsDriverRequestsList.innerHTML = state.fms.driverRequests.length
    ? state.fms.driverRequests.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId)}</strong>
            ${renderStatusBadge(item.status, statusTone(item.status))}
          </div>
          <p>${escapeHtml(cleanOperationalText(item.description))}</p>
          <div class="meta-line">
            <span>${escapeHtml(displayLabel(item.requestType))}</span>
            <span>${escapeHtml(displayLabel(item.severity))}</span>
            <span>${formatDateTime(item.requestedAt)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Запросы водителей отсутствуют.</div>`;

  ui.fmsInspectionsList.innerHTML = state.fms.inspectionRecords.length
    ? state.fms.inspectionRecords.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId)}</strong>
            ${renderStatusBadge(item.verdict, statusTone(item.verdict))}
          </div>
          <p>${escapeHtml(cleanOperationalText(item.summary || item.inspectionType))}</p>
          <div class="meta-line">
            <span>${escapeHtml(displayLabel(item.inspectionType))}</span>
            <span>${formatDateTime(item.inspectedAt)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Записей осмотров нет.</div>`;

  ui.fmsReleaseReadinessList.innerHTML = state.fms.releaseReadiness.length
    ? state.fms.releaseReadiness.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupVehicleName(item.vehicleId) || item.vehicleId)}</strong>
            ${renderStatusBadge(item.status, statusTone(item.status))}
          </div>
          <p>${escapeHtml(cleanOperationalText(item.reason || "Без причины"))}</p>
          <div class="meta-line">
            <span>${escapeHtml(displayLabel(item.source))}</span>
            <span>${item.serviceWorkId ? escapeHtml(item.serviceWorkId) : "Без сервисной работы"}</span>
            <span>${formatDateTime(item.createdAt)}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Решений по выпуску пока нет.</div>`;
}

function renderOrdersTable() {
  renderCounterpartySelect(ui.orderCustomerId, true);
  renderUserSelect(ui.orderResponsibleUserId, true);

  const filtered = state.orders.filter((order) => {
    const matchesStatus = state.orderFilters.status === "all" || order.status === state.orderFilters.status;
    const search = state.orderFilters.search.trim().toLowerCase();
    const cargo = order.cargo?.name?.toLowerCase() ?? "";
    const matchesSearch = search === "__mine__"
      ? order.responsibleUserId === state.me?.id
      : !search || order.number.toLowerCase().includes(search) || cargo.includes(search);
    return matchesStatus && matchesSearch;
  });

  ui.ordersTable.innerHTML = renderTable(
    [
      {
        label: "Номер",
        render: (order) => `
          <div>
            <strong>${escapeHtml(order.number)}</strong>
            <div class="meta-line">${escapeHtml(order.cargo?.name || "Без груза")}</div>
          </div>
        `
      },
      { label: "Статус", render: (order) => renderStatusBadge(order.status, statusTone(order.status)) },
      { label: "Контрагент", render: (order) => escapeHtml(lookupCounterpartyName(order.customerId) || "—") },
      { label: "Старт", render: (order) => escapeHtml(formatDateTime(order.plannedStartAt) || "—") },
      { label: "Цена", render: (order) => escapeHtml(formatMoney(order.priceAmount, order.priceCurrency)) },
      {
        label: "Действия",
        render: (order) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="order-select" data-id="${order.id}">Открыть</button>
          </div>
        `
      }
    ],
    filtered,
    "Пока нет заявок. Создайте первую заявку слева."
  );

  const rows = ui.ordersTable.querySelectorAll("tbody tr");
  rows.forEach((row) => {
    const orderId = filtered[row.rowIndex - 1]?.id;
    row.classList.toggle("is-selected", orderId === state.selectedOrderId);
  });
}

function renderSelectedOrder() {
  const detail = state.orderWorkspace.detail;
  if (!detail) {
    ui.selectedOrderHeader.className = "selected-order-header empty-state";
    ui.selectedOrderHeader.textContent = "Выберите заявку из реестра.";
    return;
  }

  const finance = state.orderWorkspace.finance;
  const vehicleAssignment = detail.assignments.find((item) => item.vehicleId);
  ui.selectedOrderHeader.className = "selected-order-header";
  ui.selectedOrderHeader.innerHTML = `
    <div class="selected-order-main">
      <div class="stack">
        <div class="list-item-head">
          <strong>${escapeHtml(detail.order.number)}</strong>
          ${renderStatusBadge(detail.order.status, statusTone(detail.order.status))}
        </div>
        <p>${escapeHtml(detail.order.cargo?.name || "Без описания груза")}</p>
        <div class="selected-order-meta">
          <span>${escapeHtml(lookupCounterpartyName(detail.order.customerId) || "Без контрагента")}</span>
          <span>${escapeHtml(lookupUserName(detail.order.responsibleUserId) || "Без ответственного")}</span>
          <span>${escapeHtml(vehicleAssignment?.vehicleId ? lookupVehicleName(vehicleAssignment.vehicleId) : "Без машины")}</span>
          <span>${escapeHtml(formatMoney(detail.order.priceAmount, detail.order.priceCurrency))}</span>
          <span>Маржа: ${escapeHtml(finance ? formatMoney(finance.marginAmount, finance.currency) : "—")}</span>
        </div>
      </div>
      <div class="stack">
        <label>
          Новый статус
          <select id="selectedOrderStatus">
            ${["draft", "ready", "in_work", "at_loading", "loaded", "in_transit", "at_unloading", "unloaded", "completed", "cancelled"].map((status) => `
              <option value="${status}" ${status === detail.order.status ? "selected" : ""}>${status}</option>
            `).join("")}
          </select>
        </label>
        <div class="table-actions">
          <button type="button" data-action="order-status-apply">Применить статус</button>
          <button type="button" class="ghost-button" data-action="order-copy">Копия</button>
          <button type="button" class="ghost-button" data-action="order-return-draft">В draft</button>
          <button type="button" class="ghost-button" data-action="order-cancel">Отмена</button>
        </div>
      </div>
    </div>
  `;

  Array.from(ui.orderWorkspaceTabs.querySelectorAll("button")).forEach((button) => {
    button.dataset.action = "order-tab";
    button.classList.toggle("is-active", button.dataset.tab === state.activeOrderTab);
  });
}

function renderLoads() {
  syncLoadFormOptions();

  const canManage = hasPermission("loads.manage");
  const canAuction = hasPermission("loads.auctions");
  const canForwarding = hasPermission("loads.forwarding");
  const detail = state.loads.detail;
  const order = detail?.order ?? null;

  toggleFormDisabled(ui.loadOrderForm, !canManage);
  toggleFormDisabled(ui.loadPartnerForm, !canManage);
  toggleFormDisabled(ui.loadOfferForm, !canManage);
  toggleFormDisabled(ui.loadResponseForm, !canManage || !detail);

  ui.loadWatchOrderButton.disabled = !canManage || !detail || order.status === "converted";
  ui.loadGeneratePlanButton.disabled = !canAuction || !detail || order.status === "converted";
  ui.loadConvertOrderButton.disabled = order?.convertedOrderId ? false : !canForwarding || !detail;
  ui.loadConvertOrderButton.textContent = order?.convertedOrderId ? "Открыть внутреннюю заявку" : "Перенести в заявки";

  ui.loadOrdersTable.innerHTML = renderTable(
    [
      {
        label: "Номер",
        render: (item) => `
          <div>
            <strong>${escapeHtml(item.number)}</strong>
            <div class="meta-line">${escapeHtml(item.title)}</div>
          </div>
        `
      },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Контур", render: (item) => renderStatusBadge(item.contour, "info") },
      { label: "Цена", render: (item) => escapeHtml(formatMoney(item.priceAmount, item.priceCurrency)) },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="load-order-select" data-id="${item.id}">Открыть</button>
          </div>
        `
      }
    ],
    state.loads.orders,
    "Внешние заказы пока не созданы."
  );
  ui.loadOrdersTable.querySelectorAll("tbody tr").forEach((row) => {
    const orderId = state.loads.orders[row.rowIndex - 1]?.id;
    row.classList.toggle("is-selected", orderId === state.selectedLoadOrderId);
  });

  ui.loadPartnersList.innerHTML = state.loads.partners.length
    ? state.loads.partners.map((partner) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(partner.name)}</strong>
            ${renderStatusBadge(partner.status, statusTone(partner.status))}
          </div>
          <p>${escapeHtml(compactText(partner.contactName, partner.contactPhoneMasked))}</p>
          <div class="meta-line">
            <span>${renderStatusBadge(partner.contour, "info")}</span>
            <span>Рейтинг ${escapeHtml(partner.rating.toFixed(1))}</span>
            <span>Рейсов ${escapeHtml(String(partner.completedTrips))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Партнеры перевозчиков пока не добавлены.</div>`;

  ui.loadOffersTable.innerHTML = renderTable(
    [
      { label: "Партнер", render: (item) => escapeHtml(lookupLoadPartnerName(item.partnerOrganizationId) || "Открытый контур") },
      { label: "Транспорт", render: (item) => escapeHtml(lookupLoadOfferLabel(item.id) || item.id) },
      { label: "Маршрут", render: (item) => escapeHtml(compactText(item.loadingCity, "→", item.unloadingCity)) },
      { label: "Ставка", render: (item) => escapeHtml(formatMoney(item.askAmount, item.currency)) },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
    ],
    state.loads.offers,
    "Свободный транспорт пока не опубликован."
  );

  ui.loadWatchedOrders.innerHTML = state.loads.watched.length
    ? state.loads.watched.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.order.number)}</strong>
            ${renderStatusBadge(item.order.status, statusTone(item.order.status))}
          </div>
          <p>${escapeHtml(item.order.title)}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatDateTime(item.watch.createdAt) || "—")}</span>
            <span>${escapeHtml(item.watch.note || "Без комментария")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Избранные загрузки пока пусты.</div>`;

  if (!detail) {
    ui.selectedLoadHeader.className = "selected-order-header empty-state";
    ui.selectedLoadHeader.textContent = "Выберите внешний заказ.";
    ui.loadSelectionMeta.innerHTML = `<div class="empty-state">После выбора заявки появятся отклики, подбор и перенос во внутренний реестр.</div>`;
    ui.loadResponsesList.innerHTML = `<div class="empty-state">Отклики появятся после выбора внешнего заказа.</div>`;
    ui.loadPlansList.innerHTML = `<div class="empty-state">Подбор перевозчика пока не построен.</div>`;
    return;
  }

  const selectedPlan = detail.selectionPlans.find((item) => ["selected", "converted"].includes(item.status)) || null;
  const selectedResponse = detail.responses.find((item) => item.id === order.selectedResponseId) || null;

  ui.selectedLoadHeader.className = "selected-order-header";
  ui.selectedLoadHeader.innerHTML = `
    <div class="selected-order-main">
      <div class="stack">
        <div class="list-item-head">
          <strong>${escapeHtml(order.number)}</strong>
          ${renderStatusBadge(order.status, statusTone(order.status))}
        </div>
        <p>${escapeHtml(order.title)}</p>
        <div class="selected-order-meta">
          <span>${renderStatusBadge(order.contour, "info")}</span>
          <span>${escapeHtml(order.cargo?.name || "Без описания груза")}</span>
          <span>${escapeHtml(formatMoney(order.priceAmount, order.priceCurrency))}</span>
          <span>${escapeHtml(lookupLoadPartnerName(order.selectedPartnerOrganizationId) || "Перевозчик не выбран")}</span>
        </div>
      </div>
      <div class="stack">
        <div class="meta-line">
          <span>Точек: ${detail.points.length}</span>
          <span>Откликов: ${detail.responses.length}</span>
          <span>Watchers: ${detail.watches.length}</span>
          <span>Plans: ${detail.selectionPlans.length}</span>
        </div>
        ${order.convertedOrderId ? `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="load-open-internal-order" data-id="${order.convertedOrderId}">Открыть внутреннюю заявку</button>
          </div>
        ` : ""}
      </div>
    </div>
  `;

  ui.loadSelectionMeta.innerHTML = `
    <div class="inline-stats">
      ${renderInlineStat("Загрузка", detail.points.find((item) => item.type === "loading")?.addressText || "—")}
      ${renderInlineStat("Выгрузка", detail.points.find((item) => item.type === "unloading")?.addressText || "—")}
      ${renderInlineStat("Победитель", selectedResponse?.carrierName || lookupLoadPartnerName(order.selectedPartnerOrganizationId) || "—")}
      ${renderInlineStat("Shortlist", selectedPlan?.status || "—")}
      ${renderInlineStat("Внутр. заказ", order.convertedOrderId ? lookupOrderNumber(order.convertedOrderId) || order.convertedOrderId : "—")}
    </div>
  `;

  ui.loadResponsesList.innerHTML = detail.responses.length
    ? detail.responses.map((response) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(response.carrierName)}</strong>
            ${renderStatusBadge(response.status, statusTone(response.status))}
          </div>
          <p>${escapeHtml(formatMoney(response.priceAmount, response.currency))} · ${escapeHtml(lookupLoadOfferLabel(response.availableTransportOfferId) || response.kind)}</p>
          <div class="meta-line">
            <span>${escapeHtml(lookupLoadPartnerName(response.partnerOrganizationId) || "Без профиля партнера")}</span>
            <span>${escapeHtml(response.trackingAvailable ? "GPS доступен" : "Без GPS")}</span>
            <span>${escapeHtml(response.message || "Без комментария")}</span>
          </div>
          <div class="table-actions">
            ${canAuction && order.status !== "converted" && response.status !== "winner" ? `<button type="button" class="ghost-button" data-action="load-response-select" data-order-id="${order.id}" data-id="${response.id}">Выбрать</button>` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Отклики перевозчиков пока не созданы.</div>`;

  ui.loadPlansList.innerHTML = detail.selectionPlans.length
    ? detail.selectionPlans.map((plan) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(plan.id)}</strong>
            ${renderStatusBadge(plan.status, statusTone(plan.status))}
          </div>
          <p>${escapeHtml(plan.notes || "Без комментария")}</p>
          <div class="meta-line">
            <span>Hired amount: ${escapeHtml(formatMoney(plan.hiredAmount, plan.currency))}</span>
            <span>Кандидатов: ${plan.candidates.length}</span>
            <span>${escapeHtml(plan.internalOrderId ? lookupOrderNumber(plan.internalOrderId) || plan.internalOrderId : "Во внутренние заявки еще не передан")}</span>
          </div>
          <div class="list-stack bordered-top">
            ${plan.candidates.map((candidate) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${escapeHtml(candidate.partnerName)}</strong>
                  ${renderStatusBadge(candidate.candidateType, "info")}
                </div>
                <p>${escapeHtml(candidate.transportLabel)}</p>
                <div class="meta-line">
                  <span>${escapeHtml(formatMoney(candidate.priceAmount, candidate.currency))}</span>
                  <span>Рейтинг ${escapeHtml(candidate.rating.toFixed(1))}</span>
                  <span>Оценка ${escapeHtml(String(candidate.score))}</span>
                </div>
                <div class="meta-line">
                  ${candidate.reasons.map((reason) => `<span>${escapeHtml(reason)}</span>`).join("")}
                </div>
                <div class="table-actions">
                  ${canAuction && order.status !== "converted" && plan.status !== "converted" && plan.selectedCandidateId !== candidate.candidateId ? `<button type="button" class="ghost-button" data-action="load-plan-select" data-plan-id="${plan.id}" data-candidate-id="${candidate.candidateId}" data-candidate-type="${candidate.candidateType}">Выбрать</button>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Forwarding shortlist пока не построен.</div>`;

  const preferredResponseKind = order.priceMode === "auction"
    ? "auction_bid"
    : order.priceMode === "price_offer"
      ? "price_offer"
      : "response";
  document.querySelector("#loadResponseKind").value = preferredResponseKind;
}

function renderOrderWorkspace() {
  const detail = state.orderWorkspace.detail;
  if (!detail) {
    ui.orderWorkspace.innerHTML = `<div class="empty-state">Карточка заявки загрузится здесь.</div>`;
    return;
  }

  if (state.activeOrderTab === "summary") {
    ui.orderWorkspace.innerHTML = renderSummaryTab(detail);
    return;
  }

  if (state.activeOrderTab === "route") {
    ui.orderWorkspace.innerHTML = renderRouteTab(detail);
    return;
  }

  if (state.activeOrderTab === "monitoring") {
    ui.orderWorkspace.innerHTML = renderMonitoringTab(detail);
    return;
  }

  if (state.activeOrderTab === "documents") {
    ui.orderWorkspace.innerHTML = renderDocumentsTab(detail);
    return;
  }

  if (state.activeOrderTab === "finance") {
    ui.orderWorkspace.innerHTML = renderFinanceTab(detail);
    return;
  }

  ui.orderWorkspace.innerHTML = renderActivityTab(detail);
}

function renderSummaryTab(detail) {
  const editingPoint = detail.points.find((point) => point.id === state.orderEditingPointId);
  return `
    <div class="order-tab-panel">
      <div class="inline-stats">
        ${renderInlineStat("Точек", detail.points.length)}
        ${renderInlineStat("Назначений", detail.assignments.length)}
        ${renderInlineStat("Комментарии", detail.comments.length)}
        ${renderInlineStat("История", detail.history.length)}
        ${renderInlineStat("Документы", state.orderWorkspace.documents.length)}
        ${renderInlineStat("Инциденты", state.orderWorkspace.incidents.filter((item) => item.status === "open").length)}
      </div>
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>Точки маршрута</h4>
          <form data-form="order-point" class="stack compact-form">
            ${renderDynamicOrderPointField("type", "Тип точки", `
              <select name="type" ${isFieldRequired("order_point", "type") ? "required" : ""}>
                ${["loading", "unloading", "intermediate", "customs", "border"].map((type) => `
                  <option value="${type}" ${editingPoint?.type === type ? "selected" : ""}>${type}</option>
                `).join("")}
              </select>
            `)}
            ${renderDynamicOrderPointField("addressText", "Адрес", `
              <input name="addressText" value="${escapeAttribute(editingPoint?.addressText || "")}" ${isFieldRequired("order_point", "addressText") ? "required" : ""}>
            `)}
            ${renderDynamicOrderPointField("plannedArrivalFrom", "План окно с", `
              <input name="plannedArrivalFrom" type="datetime-local" value="${toDateTimeLocal(editingPoint?.plannedArrivalFrom)}" ${isFieldRequired("order_point", "plannedArrivalFrom") ? "required" : ""}>
            `)}
            ${renderDynamicOrderPointField("plannedArrivalTo", "План окно по", `
              <input name="plannedArrivalTo" type="datetime-local" value="${toDateTimeLocal(editingPoint?.plannedArrivalTo)}" ${isFieldRequired("order_point", "plannedArrivalTo") ? "required" : ""}>
            `)}
            ${renderDynamicOrderPointField("contactName", "Контакт", `
              <input name="contactName" value="${escapeAttribute(editingPoint?.contactName || "")}" ${isFieldRequired("order_point", "contactName") ? "required" : ""}>
            `)}
            ${renderDynamicOrderPointField("contactPhone", "Телефон контакта", `
              <input name="contactPhone" value="${escapeAttribute(editingPoint?.contactPhone || "")}" ${isFieldRequired("order_point", "contactPhone") ? "required" : ""}>
            `)}
            <div class="form-actions">
              <button type="submit">${editingPoint ? "Сохранить точку" : "Добавить точку"}</button>
              <button type="button" class="ghost-button" data-action="order-point-reset">Очистить</button>
            </div>
          </form>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Seq", render: (point) => escapeHtml(String(point.sequence)) },
                { label: "Тип", render: (point) => renderStatusBadge(point.type, "info") },
                { label: "Адрес", render: (point) => escapeHtml(point.addressText) },
                { label: "Статус", render: (point) => renderStatusBadge(point.status, statusTone(point.status)) },
                {
                  label: "Действия",
                  render: (point) => `
                    <div class="table-actions">
                      <button type="button" class="ghost-button" data-action="order-point-edit" data-id="${point.id}">Изменить</button>
                    </div>
                  `
                }
              ],
              detail.points,
              "У заявки пока нет точек."
            )}
          </div>
        </section>

        <section class="detail-card">
          <h4>Назначение на рейс</h4>
          <form data-form="order-assignment" class="stack compact-form">
            <label>
              Машина
              ${renderSelectMarkup("vehicleId", state.masterData.vehicles, lookupVehicleName, true)}
            </label>
            <label>
              Прицеп
              ${renderSelectMarkup("trailerId", state.masterData.trailers, lookupTrailerName, true)}
            </label>
            <label>
              Водитель
              ${renderSelectMarkup("driverId", state.masterData.drivers, lookupDriverName, true)}
            </label>
            <label>
              Valid from
              <input name="validFrom" type="datetime-local">
            </label>
            <label>
              Valid to
              <input name="validTo" type="datetime-local">
            </label>
            <button type="submit">Создать назначение</button>
          </form>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Машина", render: (item) => escapeHtml(lookupVehicleName(item.vehicleId) || "—") },
                { label: "Прицеп", render: (item) => escapeHtml(lookupTrailerName(item.trailerId) || "—") },
                { label: "Водитель", render: (item) => escapeHtml(lookupDriverName(item.driverId) || "—") },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
              ],
              detail.assignments,
              "Назначения отсутствуют."
            )}
          </div>
        </section>
      </div>
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>Комментарии</h4>
          <form data-form="order-comment" class="stack compact-form">
            <label>
              Комментарий
              <textarea name="body" rows="3"></textarea>
            </label>
            <button type="submit">Добавить комментарий</button>
          </form>
          <div class="list-stack">
            ${detail.comments.length
              ? detail.comments.map((comment) => `
                  <div class="list-item">
                    <div class="list-item-head">
                      <strong>${escapeHtml(lookupUserName(comment.authorUserId) || comment.authorUserId)}</strong>
                      <span>${escapeHtml(formatDateTime(comment.createdAt))}</span>
                    </div>
                    <p>${escapeHtml(comment.body)}</p>
                  </div>
                `).join("")
              : `<div class="empty-state">Комментариев пока нет.</div>`}
          </div>
        </section>
        <section class="detail-card">
          <h4>Параметры заявки</h4>
          <div class="list-stack">
            <div class="list-item">
              <strong>Контрагент</strong>
              <p>${escapeHtml(lookupCounterpartyName(detail.order.customerId) || "Не выбран")}</p>
            </div>
            <div class="list-item">
              <strong>Ответственный</strong>
              <p>${escapeHtml(lookupUserName(detail.order.responsibleUserId) || "Не выбран")}</p>
            </div>
            <div class="list-item">
              <strong>Плановые даты</strong>
              <p>${escapeHtml(formatDateTime(detail.order.plannedStartAt) || "—")} → ${escapeHtml(formatDateTime(detail.order.plannedEndAt) || "—")}</p>
            </div>
            <div class="list-item">
              <strong>Цена</strong>
              <p>${escapeHtml(formatMoney(detail.order.priceAmount, detail.order.priceCurrency))}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderRouteTab(detail) {
  const templatePreview = state.routeTemplatePreview;

  return `
    <div class="order-tab-panel">
      <section class="detail-card">
        <h4>Расчет маршрута</h4>
        <form data-form="route-calculate" class="stack compact-form">
          <label>
            Тип ТС
            <select name="vehicleType">
              <option value="truck">Тягач</option>
              <option value="van">Фургон</option>
              <option value="car">Легковая</option>
            </select>
          </label>
          <label>
            Полная масса, кг
            <input name="grossWeightKg" type="number" min="0" value="20000">
          </label>
          <label>
            <input name="avoidTolls" type="checkbox">
            Избегать платных дорог
          </label>
          <button type="submit">Рассчитать маршрут</button>
        </form>
      </section>
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>Шаблоны маршрутов</h4>
          <form data-form="route-template-create" class="stack compact-form">
            <label>
              Название
              <input name="name" value="${escapeAttribute(`${detail.order.number} шаблон`)}">
            </label>
            <label>
              Тип ТС
              <select name="vehicleType">
                <option value="truck">Тягач</option>
                <option value="van">Фургон</option>
                <option value="car">Легковая</option>
              </select>
            </label>
            <label>
              Полная масса, кг
              <input name="grossWeightKg" type="number" min="0" value="20000">
            </label>
            <button type="submit">Сохранить шаблон из точек заявки</button>
          </form>
          <div class="table-frame bordered-top">
            ${renderTable(
              [
                { label: "Название", render: (item) => escapeHtml(item.name) },
                { label: "Точки", render: (item) => escapeHtml(String(item.pointAddresses.length)) },
                { label: "Тип ТС", render: (item) => renderStatusBadge(item.profile?.vehicleType || "—", "info") }
              ],
              state.routeTemplates,
              "Шаблоны маршрутов пока не созданы."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>Расчет по шаблону</h4>
          <form data-form="route-template-calculate" class="stack compact-form">
            <label>
              Шаблон
              ${renderRouteTemplateSelect("templateId")}
            </label>
            <label>
              Тип ТС
              <select name="vehicleType">
                <option value="truck">Тягач</option>
                <option value="van">Фургон</option>
                <option value="car">Легковая</option>
              </select>
            </label>
            <label>
              Полная масса, кг
              <input name="grossWeightKg" type="number" min="0" value="20000">
            </label>
            <button type="submit">Рассчитать маршрут по шаблону</button>
          </form>
          <div class="list-stack bordered-top">
            ${templatePreview
              ? `
                  <div class="list-item">
                    <div class="list-item-head">
                      <strong>${escapeHtml(templatePreview.provider)}</strong>
                      ${renderStatusBadge(templatePreview.status, statusTone(templatePreview.status))}
                    </div>
                    <p>${escapeHtml(lookupRouteTemplateName(templatePreview.templateId) || "Расчет без привязки к шаблону")}</p>
                    <div class="meta-line">
                      <span>${templatePreview.distanceKm} км</span>
                      <span>${templatePreview.durationMin} мин</span>
                      <span>Точек: ${templatePreview.geometry.length}</span>
                    </div>
                  </div>
                `
              : `<div class="empty-state">Предпросмотр расчета появится после запуска.</div>`}
          </div>
        </section>
      </div>
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>Версии маршрута</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Статус", render: (route) => renderStatusBadge(route.status, statusTone(route.status)) },
                { label: "Источник", render: (route) => renderStatusBadge(route.source, "info") },
                { label: "Дистанция", render: (route) => `${route.distanceKm} км` },
                { label: "Длительность", render: (route) => `${route.durationMin} мин` },
                {
                  label: "Действия",
                  render: (route) => `
                    <div class="table-actions">
                      ${route.status !== "approved" ? `<button type="button" class="ghost-button" data-action="route-approve" data-id="${route.id}">Утвердить</button>` : ""}
                    </div>
                  `
                }
              ],
              state.orderWorkspace.routes,
              "Маршруты пока не рассчитывались."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>Геозоны order points</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Название", render: (zone) => escapeHtml(zone.name) },
                { label: "Point", render: (zone) => escapeHtml(zone.orderPointId) },
                { label: "Радиус", render: (zone) => `${zone.radiusMeters} м` }
              ],
              state.orderWorkspace.geofences,
              "Геозоны появятся после расчета маршрута."
            )}
          </div>
        </section>
      </div>
      <section class="detail-card">
        <h4>Сводка маршрута</h4>
        <div class="list-stack">
          ${state.orderWorkspace.routes.slice(0, 2).map((route) => `
            <div class="list-item">
              <div class="list-item-head">
                <strong>${escapeHtml(route.provider)}</strong>
                ${renderStatusBadge(route.status, statusTone(route.status))}
              </div>
              <p>${escapeHtml(route.warnings?.join("; ") || "Без предупреждений")}</p>
              <div class="meta-line">
                <span>Точек геометрии: ${route.geometry.length}</span>
                <span>Геокодирование: ${route.geocoding.length}</span>
                <span>Создан: ${escapeHtml(formatDateTime(route.createdAt))}</span>
              </div>
            </div>
          `).join("") || `<div class="empty-state">Маршрутный summary пока пуст.</div>`}
        </div>
      </section>
    </div>
  `;
}

function renderMonitoringTab(detail) {
  const vehicleStatus = state.orderWorkspace.vehicleStatus;
  const openIncidents = state.orderWorkspace.incidents.filter((item) => item.status === "open");

  return `
    <div class="order-tab-panel">
      <div class="inline-stats">
        ${renderInlineStat("Точки трека", state.orderWorkspace.track.length)}
        ${renderInlineStat("Открытые инциденты", openIncidents.length)}
        ${renderInlineStat("Диагностика", state.orderWorkspace.diagnostics.length)}
        ${renderInlineStat("История ETA", state.orderWorkspace.etaHistory.length)}
      </div>
      <div class="monitoring-grid">
        <section class="detail-card">
          <h4>Контур мониторинга</h4>
          <div class="list-item">
            <div class="list-item-head">
              <strong>${escapeHtml(lookupVehicleName(vehicleStatus?.vehicleId) || "Машина не назначена")}</strong>
              ${vehicleStatus ? renderStatusBadge(vehicleStatus.status, statusTone(vehicleStatus.status)) : renderStatusBadge("not_configured", "warning")}
            </div>
            <p>${escapeHtml(vehicleStatus?.message || "Для мониторинга назначьте машину и при необходимости подключите систему.")}</p>
            <div class="meta-line">
              <span>Система: ${escapeHtml(vehicleStatus?.provider || "—")}</span>
              <span>Трекер: ${escapeHtml(vehicleStatus?.trackerId || "—")}</span>
              <span>Датчиков: ${vehicleStatus?.sensorCount ?? 0}</span>
            </div>
          </div>
          <form data-form="tracking-connect" class="stack compact-form bordered-top">
            <label>
              Система
              <select name="provider">
                <option value="wialon">wialon</option>
              </select>
            </label>
            <label>
              Название
              <input name="name" value="Wialon основной">
            </label>
            <label>
              Логин
              <input name="username" value="dispatcher">
            </label>
            <label>
              Пароль
              <input name="password" type="password" value="change-me">
            </label>
            <label>
              Внешний id трекера
              <input name="externalTrackerId" value="wialon-main-001">
            </label>
            <button type="submit">Создать подключение и привязать машину</button>
          </form>
          <div class="table-actions">
            <button type="button" data-action="tracking-simulate">Смоделировать точку</button>
            <button type="button" class="ghost-button" data-action="tracking-pull-provider">Получить координаты</button>
            <button type="button" class="ghost-button" data-action="execution-evaluate">Пересчитать ETA и инциденты</button>
          </div>
        </section>

        <section class="detail-card">
          <h4>Контроль исполнения</h4>
          <div class="list-stack">
            <div class="list-item">
              <div class="list-item-head">
                <strong>Последний ETA</strong>
                ${renderStatusBadge(state.orderWorkspace.executionSummary?.latestEta?.riskLevel || "unknown", statusTone(state.orderWorkspace.executionSummary?.latestEta?.riskLevel || "unknown"))}
              </div>
              <p>${escapeHtml(formatDateTime(state.orderWorkspace.executionSummary?.latestEta?.etaAt) || "ETA пока не рассчитан")}</p>
              <div class="meta-line">
                <span>Задержка, мин: ${state.orderWorkspace.executionSummary?.latestEta?.delayMin ?? "—"}</span>
                <span>Осталось, км: ${state.orderWorkspace.executionSummary?.latestEta?.distanceKm ?? "—"}</span>
              </div>
            </div>
            ${openIncidents.length
              ? openIncidents.map((incident) => `
                  <div class="list-item">
                    <div class="list-item-head">
                      <strong>${escapeHtml(incident.type)}</strong>
                      ${renderStatusBadge(incident.severity, statusTone(incident.severity))}
                    </div>
                    <p>${escapeHtml(incident.description)}</p>
                  </div>
                `).join("")
              : `<div class="empty-state">Открытых инцидентов нет.</div>`}
          </div>
        </section>
      </div>
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>Трек</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Время", render: (point) => escapeHtml(formatDateTime(point.capturedAt) || "—") },
                { label: "Координаты", render: (point) => `${point.lat?.toFixed(5)}, ${point.lon?.toFixed(5)}` },
                { label: "Скорость", render: (point) => escapeHtml(String(point.speedKmh ?? "—")) },
                { label: "Источник", render: (point) => renderStatusBadge(point.source, "info") }
              ],
              state.orderWorkspace.track,
              "Точки трека еще не поступали."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>Диагностика</h4>
          <div class="list-stack">
            ${filteredDiagnostics(detail.order.id).length
              ? filteredDiagnostics(detail.order.id).map((entry) => `
                  <div class="list-item">
                    <div class="list-item-head">
                      <strong>${escapeHtml(entry.type)}</strong>
                      ${renderStatusBadge(entry.severity, statusTone(entry.severity))}
                    </div>
                    <p>${escapeHtml(entry.message)}</p>
                    <div class="meta-line">
                      <span>${escapeHtml(formatDateTime(entry.createdAt))}</span>
                    </div>
                  </div>
                `).join("")
              : `<div class="empty-state">Диагностических событий по выбранной заявке нет.</div>`}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderDocumentsTab(detail) {
  return `
    <div class="order-tab-panel">
      <div class="document-grid">
        <section class="detail-card">
          <h4>Формирование документов</h4>
          <form data-form="document-generate" class="stack compact-form">
            <label>
              Тип документа
              <select name="type">
                <option value="contract_request">Заявка-договор</option>
                <option value="waybill">Путевой лист</option>
              </select>
            </label>
            <label>
              Заголовок
              <input name="title" placeholder="Можно оставить пустым">
            </label>
            <button type="submit">Сформировать документ</button>
          </form>
          <form data-form="document-upload" class="stack compact-form bordered-top">
            <label>
              Заголовок вложения
              <input name="title" placeholder="Скан ТТН">
            </label>
            <label>
              Файл
              <input name="file" type="file">
            </label>
            <button type="submit">Загрузить вложение</button>
          </form>
        </section>

        <section class="detail-card">
          <h4>ЭДО и сертификаты</h4>
          <div class="list-stack">
            <div class="list-item">
              <div class="list-item-head">
                <strong>Подключения ЭДО</strong>
                ${renderStatusBadge(String(state.documentsConnections.length), state.documentsConnections.length ? "success" : "warning")}
              </div>
              <p>${escapeHtml(state.documentsConnections.map((item) => `${displayLabel(item.provider)}: ${item.name}`).join(", ") || "Подключения не созданы")}</p>
            </div>
            <div class="list-item">
              <div class="list-item-head">
                <strong>Сертификаты</strong>
                ${renderStatusBadge(String(state.certificates.length), state.certificates.length ? "success" : "warning")}
              </div>
              <p>${escapeHtml(state.certificates.map((item) => item.subjectName).join(", ") || "Сертификаты не созданы")}</p>
            </div>
          </div>
          <form data-form="document-edo-connection" class="stack compact-form bordered-top">
            <label>
              Оператор ЭДО
              <select name="provider">
                <option value="diadoc">Диадок</option>
                <option value="astral_epd">Астрал ЭПД</option>
              </select>
            </label>
            <label>
              Название
              <input name="name" value="Основное подключение">
            </label>
            <label>
              Ящик
              <input name="boxId" value="box-main">
            </label>
            <label>
              Логин
              <input name="login" value="dispatcher">
            </label>
            <label>
              Пароль
              <input name="password" type="password" value="change-me">
            </label>
            <button type="submit">Создать подключение ЭДО</button>
          </form>
          <form data-form="document-certificate" class="stack compact-form bordered-top">
            <label>
              Владелец
              <input name="subjectName" value="Лайнер Подписант">
            </label>
            <label>
              Отпечаток
              <input name="thumbprint" value="AABBCC001122">
            </label>
            <label>
              PIN
              <input name="pin" type="password" value="123456">
            </label>
            <button type="submit">Создать сертификат</button>
          </form>
        </section>
      </div>

      <div class="document-grid">
        <section class="detail-card">
          <h4>Документы</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Заголовок", render: (item) => escapeHtml(item.title) },
                { label: "Тип", render: (item) => renderStatusBadge(item.type, "info") },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Версия", render: (item) => escapeHtml(String(item.version)) }
              ],
              state.orderWorkspace.documents,
              "Документы пока не создавались."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>Файлы</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Файл", render: (item) => escapeHtml(item.file.filename) },
                { label: "Источник", render: (item) => renderStatusBadge(item.source, "info") },
                { label: "Размер, байт", render: (item) => escapeHtml(String(item.file.byteSize)) },
                {
                  label: "Действия",
                  render: (item) => `
                    <div class="table-actions">
                      <button type="button" class="ghost-button" data-action="download-file" data-id="${item.file.id}">Скачать</button>
                    </div>
                  `
                }
              ],
              state.orderWorkspace.files,
              "Файлы по заявке пока отсутствуют."
            )}
          </div>
        </section>
      </div>

      <div class="document-grid">
        <section class="detail-card">
          <h4>Отправка ЭДО</h4>
          <form data-form="document-edo-send" class="stack compact-form">
            <label>
              Документ
              ${renderDocumentSelect("documentId", state.orderWorkspace.documents)}
            </label>
            <label>
              Подключение
              ${renderEdoConnectionSelect("connectionId")}
            </label>
            <label>
              ИНН получателя
              <input name="recipientInn" value="7700000000">
            </label>
            <label>
              Ящик получателя
              <input name="recipientBoxId" value="box-recipient">
            </label>
            <button type="submit">Отправить в ЭДО</button>
          </form>
          <form data-form="document-edo-status" class="stack compact-form bordered-top">
            <label>
              Документ
              ${renderDocumentSelect("documentId", state.orderWorkspace.documents)}
            </label>
            <label>
              Отправка
              ${renderEdoSendSelect("sendId")}
            </label>
            <label>
              Статус оператора
              <select name="providerStatus">
                <option value="signed">Подписано</option>
                <option value="accepted">Принято</option>
                <option value="rejected">Отклонено</option>
                <option value="failed">Ошибка</option>
              </select>
            </label>
            <button type="submit">Обновить статус ЭДО</button>
          </form>
        </section>
        <section class="detail-card">
          <h4>История ЭДО</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Документ", render: (item) => escapeHtml(lookupDocumentTitle(item.documentId) || item.documentId) },
                { label: "Оператор", render: (item) => renderStatusBadge(item.provider, "info") },
                { label: "Статус", render: (item) => renderStatusBadge(item.providerStatus, statusTone(item.providerStatus)) },
                { label: "Внутренний", render: (item) => renderStatusBadge(item.internalStatus, statusTone(item.internalStatus)) }
              ],
              state.orderWorkspace.edoSends,
              "История отправок ЭДО пока отсутствует."
            )}
          </div>
          <div class="table-frame bordered-top">
            ${renderTable(
              [
                { label: "Документ", render: (item) => escapeHtml(lookupDocumentTitle(item.documentId) || item.documentId) },
                { label: "Оператор", render: (item) => renderStatusBadge(item.providerStatus, "info") },
                { label: "Внутренний", render: (item) => renderStatusBadge(item.internalStatus, statusTone(item.internalStatus)) },
                { label: "Сообщение", render: (item) => escapeHtml(item.message) }
              ],
              state.orderWorkspace.edoHistory,
              "Событий статуса ЭДО пока нет."
            )}
          </div>
        </section>
      </div>

      <div class="document-grid">
        <section class="detail-card">
          <h4>Оригиналы</h4>
          <form data-form="document-original" class="stack compact-form">
            <label>
              Исходный документ
              ${renderDocumentSelect("documentId", state.orderWorkspace.documents)}
            </label>
            <label>
              Служба доставки
              <select name="provider">
                <option value="cdek">СДЭК</option>
                <option value="russian_post">Почта России</option>
              </select>
            </label>
            <label>
              Трек номер
              <input name="trackingNumber" value="CDEK-DONE-001">
            </label>
            <label>
              Плановая дата
              <input name="plannedDeliveryDate" type="date">
            </label>
            <button type="submit">Создать отправку оригинала</button>
          </form>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Служба", render: (item) => renderStatusBadge(item.provider, "info") },
                { label: "Трек", render: (item) => escapeHtml(item.trackingNumber) },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Обновлено", render: (item) => escapeHtml(formatDateTime(item.updatedAt) || "—") }
              ],
              state.orderWorkspace.originals,
              "Оригиналы пока не отправлялись."
            )}
          </div>
        </section>

        <section class="detail-card">
          <h4>ЭТрН</h4>
          <form data-form="document-etrn" class="stack compact-form">
            <label>
              Исходный документ
              ${renderDocumentSelect("sourceDocumentId", state.orderWorkspace.documents)}
            </label>
            <label>
              Номер ЭТрН
              <input name="number" placeholder="Можно оставить пустым">
            </label>
            <button type="submit">Создать ЭТрН</button>
          </form>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Номер", render: (item) => escapeHtml(item.number) },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Исходный документ", render: (item) => escapeHtml(lookupDocumentTitle(item.sourceDocumentId) || item.sourceDocumentId) },
                { label: "Обновлено", render: (item) => escapeHtml(formatDateTime(item.updatedAt) || "—") }
              ],
              state.orderWorkspace.etrns,
              "ЭТрН по заявке отсутствует."
            )}
          </div>
        </section>
      </div>

      <div class="document-grid">
        <section class="detail-card">
          <h4>Титулы и отправка ЭТрН</h4>
          <form data-form="document-etrn-title-sign" class="stack compact-form">
            <label>
              Титул
              ${renderEtrnTitleSelect("titleId")}
            </label>
            <label>
              Сертификат
              ${renderCertificateSelect("certificateId")}
            </label>
            <button type="submit">Подписать титул</button>
          </form>
          <form data-form="document-etrn-title-send" class="stack compact-form bordered-top">
            <label>
              Титул
              ${renderEtrnTitleSelect("titleId")}
            </label>
            <label>
              Подключение
              ${renderEdoConnectionSelect("connectionId")}
            </label>
            <button type="submit">Отправить титул</button>
          </form>
          <form data-form="document-etrn-status" class="stack compact-form bordered-top">
            <label>
              ЭТрН
              ${renderEtrnSelect("etrnId")}
            </label>
            <label>
              Отправка
              ${renderEtrnSendSelect("sendId")}
            </label>
            <label>
              Статус оператора
              <select name="providerStatus">
                <option value="accepted">Принято</option>
                <option value="rejected">Отклонено</option>
                <option value="failed">Ошибка</option>
              </select>
            </label>
            <button type="submit">Обновить статус ЭТрН</button>
          </form>
        </section>
        <section class="detail-card">
          <h4>Титулы и события ЭТрН</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "ЭТрН", render: (item) => escapeHtml(lookupEtrnNumber(item.etrnId) || item.etrnId) },
                { label: "Роль", render: (item) => escapeHtml(item.role) },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Подписано", render: (item) => escapeHtml(formatDateTime(item.signedAt) || "—") }
              ],
              state.orderWorkspace.etrnTitles,
              "Титулы ЭТрН пока отсутствуют."
            )}
          </div>
          <div class="table-frame bordered-top">
            ${renderTable(
              [
                { label: "ЭТрН", render: (item) => escapeHtml(lookupEtrnNumber(item.etrnId) || item.etrnId) },
                { label: "Тип", render: (item) => renderStatusBadge(item.type, "info") },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Сообщение", render: (item) => escapeHtml(item.message) }
              ],
              state.orderWorkspace.etrnEvents,
              "Событий ЭТрН пока нет."
            )}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderFinanceTab(detail) {
  const finance = state.orderWorkspace.finance;
  if (!finance) {
    return `<div class="empty-state">Финансовая сводка по заявке пока недоступна.</div>`;
  }

  return `
    <div class="order-tab-panel">
      <div class="inline-stats">
        ${renderInlineStat("Цена", formatMoney(finance.priceAmount, finance.priceCurrency))}
        ${renderInlineStat("Расходы", formatMoney(finance.expensesTotalAmount, finance.currency))}
        ${renderInlineStat("Оплаты", formatMoney(finance.paidAmount, finance.currency))}
        ${renderInlineStat("Дебиторка", formatMoney(finance.receivableAmount, finance.currency))}
        ${renderInlineStat("Маржа", formatMoney(finance.marginAmount, finance.currency))}
      </div>
      <div class="finance-grid">
        <section class="detail-card">
          <h4>Управление ценой и расходами</h4>
          <form data-form="finance-price" class="stack compact-form">
            <label>
              Цена
              <input name="priceAmount" type="number" value="${escapeAttribute(finance.priceAmount ?? 0)}">
            </label>
            <label>
              Валюта
              <input name="priceCurrency" value="${escapeAttribute(finance.priceCurrency || "RUB")}">
            </label>
            <label>
              Комментарий
              <input name="comment">
            </label>
            <button type="submit">Обновить цену</button>
          </form>
          <form data-form="finance-expense" class="stack compact-form bordered-top">
            <label>
              Категория
              <input name="category" value="diesel">
            </label>
            <label>
              Сумма
              <input name="amount" type="number" value="15000">
            </label>
            <label>
              Валюта
              <input name="currency" value="RUB">
            </label>
            <label>
              Описание
              <input name="description" placeholder="Топливо по рейсу">
            </label>
            <button type="submit">Добавить расход</button>
          </form>
        </section>
        <section class="detail-card">
          <h4>Документы и оплаты</h4>
          <form data-form="finance-invoice" class="stack compact-form">
            <label>
              Номер счета
              <input name="number" placeholder="INV-2026-001">
            </label>
            <label>
              Сумма
              <input name="amount" type="number" value="${escapeAttribute(finance.priceAmount ?? 0)}">
            </label>
            <label>
              Валюта
              <input name="currency" value="${escapeAttribute(finance.currency || "RUB")}">
            </label>
            <label>
              Due date
              <input name="dueAt" type="date">
            </label>
            <button type="submit">Создать счет</button>
          </form>
          <form data-form="finance-payment" class="stack compact-form bordered-top">
            <label>
              Счет
              <select name="invoiceId">
                <option value="">Выберите счет</option>
                ${finance.invoices.map((invoice) => `<option value="${invoice.id}">${escapeHtml(invoice.number)}</option>`).join("")}
              </select>
            </label>
            <label>
              Сумма оплаты
              <input name="amount" type="number" value="${escapeAttribute(finance.receivableAmount || finance.priceAmount || 0)}">
            </label>
            <label>
              Валюта
              <input name="currency" value="${escapeAttribute(finance.currency || "RUB")}">
            </label>
            <label>
              Дата оплаты
              <input name="paidAt" type="datetime-local" value="${toDateTimeLocal(new Date().toISOString())}">
            </label>
            <button type="submit">Зарегистрировать платеж</button>
          </form>
        </section>
      </div>
      <div class="finance-grid">
        <section class="detail-card">
          <h4>Расходы и price history</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Категория", render: (item) => escapeHtml(item.category) },
                { label: "Сумма", render: (item) => escapeHtml(formatMoney(item.totalAmount, item.currency)) },
                { label: "Описание", render: (item) => escapeHtml(item.description || "—") },
                { label: "Дата", render: (item) => escapeHtml(formatDateTime(item.occurredAt) || "—") }
              ],
              finance.expenses,
              "Расходы отсутствуют."
            )}
          </div>
          <div class="table-frame bordered-top">
            ${renderTable(
              [
                { label: "From", render: (item) => escapeHtml(formatMoney(item.fromAmount, item.fromCurrency)) },
                { label: "To", render: (item) => escapeHtml(formatMoney(item.toAmount, item.toCurrency)) },
                { label: "Reason", render: (item) => renderStatusBadge(item.reason, "info") },
                { label: "Дата", render: (item) => escapeHtml(formatDateTime(item.createdAt) || "—") }
              ],
              finance.priceHistory,
              "Изменений цены пока нет."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>Счета и оплаты</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Номер", render: (item) => escapeHtml(item.number) },
                { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
                { label: "Сумма", render: (item) => escapeHtml(formatMoney(item.amount, item.currency)) },
                { label: "Долг", render: (item) => escapeHtml(formatMoney(item.outstandingAmount, item.currency)) }
              ],
              finance.invoices,
              "Счета отсутствуют."
            )}
          </div>
          <div class="table-frame bordered-top">
            ${renderTable(
              [
                { label: "Invoice", render: (item) => escapeHtml(finance.invoices.find((invoice) => invoice.id === item.invoiceId)?.number || item.invoiceId) },
                { label: "Сумма", render: (item) => escapeHtml(formatMoney(item.amount, item.currency)) },
                { label: "Источник", render: (item) => renderStatusBadge(item.source, "info") },
                { label: "Дата", render: (item) => escapeHtml(formatDateTime(item.paidAt) || "—") }
              ],
              finance.payments,
              "Оплаты отсутствуют."
            )}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderActivityTab(detail) {
  return `
    <div class="order-tab-panel">
      <div class="order-section-grid">
        <section class="detail-card">
          <h4>История заявки</h4>
          <div class="table-frame">
            ${renderTable(
              [
                { label: "Событие", render: (item) => escapeHtml(formatEventAction(item.type)) },
                { label: "Из", render: (item) => escapeHtml(displayLabel(item.fromStatus)) },
                { label: "В", render: (item) => escapeHtml(displayLabel(item.toStatus)) },
                { label: "Дата", render: (item) => escapeHtml(formatDateTime(item.createdAt) || "—") }
              ],
              detail.history,
              "История по заявке пуста."
            )}
          </div>
        </section>
        <section class="detail-card">
          <h4>События исполнения</h4>
          <div class="list-stack">
            ${state.orderWorkspace.executionEvents.length
              ? state.orderWorkspace.executionEvents.map((entry) => `
                  <div class="list-item">
                    <div class="list-item-head">
                      <strong>${escapeHtml(formatEventAction(entry.type))}</strong>
                      <span>${escapeHtml(formatDateTime(entry.createdAt))}</span>
                    </div>
                    <p>${escapeHtml(cleanOperationalText(entry.message))}</p>
                  </div>
                `).join("")
              : `<div class="empty-state">События исполнения пока не накоплены.</div>`}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderReports() {
  ui.reportJobStatus.innerHTML = state.reports.lastJob
    ? `
      <div class="list-item">
        <div class="list-item-head">
          <strong>Последняя задача</strong>
          ${renderStatusBadge(state.reports.lastJob.status, statusTone(state.reports.lastJob.status))}
        </div>
        <p>${escapeHtml(state.reports.lastJob.type)}</p>
        <div class="meta-line">
          <span>${escapeHtml(formatDateTime(state.reports.lastJob.updatedAt))}</span>
        </div>
      </div>
    `
    : `<div class="empty-state">Задача еще не создавалась.</div>`;

  if (!state.reports.result) {
    ui.reportResult.innerHTML = `<div class="empty-state">Постройте отчет, чтобы увидеть итоговую таблицу.</div>`;
    return;
  }

  ui.reportResult.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>${escapeHtml(state.reports.result.title)}</strong>
        ${renderStatusBadge(String(state.reports.result.rows.length), "info")}
      </div>
      <p>Сформировано ${escapeHtml(formatDateTime(state.reports.result.generatedAt))}</p>
      <div class="meta-line">
        ${Object.entries(state.reports.result.totals || {}).map(([key, value]) => `<span>${escapeHtml(key)}: ${escapeHtml(String(value))}</span>`).join("")}
      </div>
    </div>
    ${renderTable(
      state.reports.result.columns.map((column) => ({
        label: column.label,
        render: (row) => escapeHtml(String(row[column.key] ?? "—"))
      })),
      state.reports.result.rows,
      "Отчет пустой."
    )}
  `;
}

function renderIntegrations() {
  const monitoring = state.integrations.monitoring || createEmptyIntegrationsState().monitoring;

  ui.integrationsSummary.innerHTML = `
    <div class="meta-line">
      <span>Систем: ${state.integrations.systems.length}</span>
      <span>Задач: ${state.integrations.tasks.length}</span>
      <span>Ошибок задач: ${state.integrations.tasks.filter((item) => item.status === "failed").length}</span>
      <span>Сопоставлений: ${state.integrations.mappings.length}</span>
      <span>Каналов: ${state.integrations.deliveryProviders.length}</span>
      <span>Ошибок в очереди: ${monitoring.totals.openDeadLetters}</span>
      <span>Предупреждений: ${monitoring.totals.alerts}</span>
    </div>
  `;

  ui.integrationMonitoring.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>Состояние обмена</strong>
        ${renderStatusBadge(monitoring.totals.alerts, monitoring.totals.alerts ? "danger" : "success")}
      </div>
      <div class="meta-line">
        <span>Активных систем: ${monitoring.totals.activeSystems}</span>
        <span>В очереди: ${monitoring.totals.queuedTasks}</span>
        <span>С ошибками: ${monitoring.totals.failedTasks}</span>
        <span>Активных каналов: ${monitoring.totals.activeDeliveryProviders}</span>
        <span>Проблемных каналов: ${monitoring.totals.failingDeliveryProviders}</span>
      </div>
    </div>
  `;

  ui.integrationSystems.innerHTML = renderTable(
    [
      { label: "Код", render: (item) => escapeHtml(item.code) },
      { label: "Название", render: (item) => escapeHtml(item.name) },
      { label: "Тип", render: (item) => renderStatusBadge(item.type, "info") },
      { label: "Транспорт", render: (item) => renderStatusBadge(item.transport, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
    ],
    state.integrations.systems,
    "Интеграционные системы не созданы."
  );

  ui.integrationTasks.innerHTML = renderTable(
    [
      { label: "Сущность", render: (item) => escapeHtml(displayLabel(item.entityType)) },
      { label: "Направление", render: (item) => renderStatusBadge(item.direction, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Попытки", render: (item) => `${item.attempts}/${item.maxAttempts}` },
      { label: "Ключ повтора", render: (item) => escapeHtml(item.idempotencyKey || "—") },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="integration-task-run" data-id="${item.id}">Запустить</button>
            <button type="button" class="ghost-button" data-action="integration-task-retry" data-id="${item.id}">Повторить</button>
          </div>
        `
      }
    ],
    state.integrations.tasks,
    "Интеграционных задач пока нет."
  );

  ui.integrationLogs.innerHTML = renderTable(
    [
      { label: "Сущность", render: (item) => escapeHtml(displayLabel(item.entityType)) },
      { label: "Направление", render: (item) => renderStatusBadge(item.direction, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Сообщение", render: (item) => escapeHtml(cleanOperationalText(item.message)) },
      { label: "Время", render: (item) => escapeHtml(formatDateTime(item.createdAt) || "—") }
    ],
    state.integrations.logs.slice(0, 12),
    "Журнал интеграций пока пуст."
  );

  ui.integrationMappings.innerHTML = renderTable(
    [
      { label: "Сущность", render: (item) => escapeHtml(displayLabel(item.entityType)) },
      { label: "Внешний ID", render: (item) => escapeHtml(item.externalId) },
      { label: "Внутренний ID", render: (item) => escapeHtml(item.internalId) },
      { label: "Система", render: (item) => escapeHtml(item.systemId) }
    ],
    state.integrations.mappings,
    "Сопоставления еще не созданы."
  );

  ui.integrationDeliveryProviders.innerHTML = renderTable(
    [
      { label: "Код", render: (item) => escapeHtml(item.code) },
      { label: "Канал", render: (item) => renderStatusBadge(item.channel, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Адрес обмена", render: (item) => escapeHtml(item.baseUrl || "—") },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="integration-provider-test" data-id="${item.id}">Проверить</button>
            <button type="button" class="ghost-button" data-action="integration-provider-send" data-id="${item.id}">Отправить</button>
          </div>
        `
      }
    ],
    state.integrations.deliveryProviders,
    "Каналы отправки пока не созданы."
  );

  ui.integrationDeliveryAttempts.innerHTML = renderTable(
    [
      { label: "Канал", render: (item) => renderStatusBadge(item.channel, "info") },
      { label: "Действие", render: (item) => renderStatusBadge(item.action, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Получатель", render: (item) => escapeHtml(item.recipient) },
      { label: "Ошибка", render: (item) => escapeHtml(item.errorMessage || "—") },
      { label: "Время", render: (item) => escapeHtml(formatDateTime(item.createdAt) || "—") }
    ],
    state.integrations.deliveryAttempts.slice(0, 12),
    "Попыток отправки пока нет."
  );

  ui.integrationDeadLetters.innerHTML = renderTable(
    [
      { label: "Источник", render: (item) => renderStatusBadge(item.sourceType, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Причина", render: (item) => escapeHtml(formatEventAction(item.reasonCode)) },
      { label: "Сообщение", render: (item) => escapeHtml(cleanOperationalText(item.message)) },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="integration-dead-letter-replay" data-id="${item.id}" data-source-type="${item.sourceType}">Повторить</button>
          </div>
        `
      }
    ],
    state.integrations.deadLetters,
    "Открытых ошибок обмена нет."
  );

  ui.integrationAlerts.innerHTML = state.integrations.alerts.length
    ? state.integrations.alerts.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(cleanOperationalText(item.message))}</strong>
            ${renderStatusBadge(item.severity, statusTone(item.severity))}
          </div>
          <div class="meta-line">
            <span>${renderStatusBadge(item.source, "info")}</span>
            <span>${escapeHtml(item.provider || item.category || "—")}</span>
            <span>${escapeHtml(formatDateTime(item.createdAt) || "—")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Предупреждений нет.</div>`;

  ui.integrationOperatorFeed.innerHTML = renderTable(
    [
      { label: "Источник", render: (item) => renderStatusBadge(item.source, "info") },
      { label: "Категория", render: (item) => renderStatusBadge(item.category, "info") },
      { label: "Уровень", render: (item) => renderStatusBadge(item.severity, statusTone(item.severity)) },
      { label: "Канал", render: (item) => escapeHtml(item.provider || "—") },
      { label: "Сообщение", render: (item) => escapeHtml(cleanOperationalText(item.message)) },
      { label: "Время", render: (item) => escapeHtml(formatDateTime(item.createdAt) || "—") }
    ],
    state.integrations.operatorFeed,
    "Журнал оператора пока пуст."
  );
}

function renderCommunications() {
  const unreadInbox = state.communications.inbox.filter((item) => !item.readAt).length;
  const openTasks = state.communications.tasks.filter((item) => item.status === "open").length;

  ui.communicationsSummary.innerHTML = `
    <span>Входящие: ${state.communications.inbox.length}</span>
    <span>Непрочитанные: ${unreadInbox}</span>
    <span>Открытые задачи: ${openTasks}</span>
    <span>Расписания: ${state.communications.schedules.length}</span>
  `;

  ui.communicationsInbox.innerHTML = state.communications.inbox.length
    ? state.communications.inbox.slice(0, 18).map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.title)}</strong>
            ${renderStatusBadge(item.channel, "info")}
          </div>
          <p>${escapeHtml(item.body)}</p>
          <div class="meta-line">
            <span>${renderStatusBadge(item.status, statusTone(item.status))}</span>
            <span>${escapeHtml(item.topic)}</span>
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
          </div>
          ${item.readAt ? "" : `<div class="table-actions"><button type="button" class="ghost-button" data-action="communication-delivery-read" data-id="${item.id}">Отметить прочитанным</button></div>`}
        </div>
      `).join("")
    : `<div class="empty-state">Входящих сообщений пока нет.</div>`;

  ui.communicationsTasks.innerHTML = renderTable(
    [
      { label: "Правило", render: (item) => renderStatusBadge(item.code, "info") },
      { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) },
      { label: "Заявка", render: (item) => escapeHtml(item.orderId ? (lookupOrderNumber(item.orderId) || item.orderId) : "—") },
      { label: "Исполнитель", render: (item) => escapeHtml(lookupUserName(item.assignedUserId) || item.assignedRoleCode || "—") },
      { label: "Описание", render: (item) => escapeHtml(item.body) },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            ${item.orderId ? `<button type="button" class="ghost-button" data-action="communication-thread-open" data-scope-type="order" data-scope-id="${item.orderId}">Открыть чат</button>` : ""}
            ${item.status === "open" ? `<button type="button" class="ghost-button" data-action="communication-task-close" data-id="${item.id}">Закрыть</button>` : ""}
          </div>
        `
      }
    ],
    state.communications.tasks,
    "Задачи по правилам пока не созданы."
  );

  ui.communicationsRules.innerHTML = renderTable(
    [
      { label: "Правило", render: (item) => renderStatusBadge(item.code, "info") },
      { label: "Состояние", render: (item) => renderStatusBadge(item.enabled ? "enabled" : "disabled", item.enabled ? "success" : "warning") },
      { label: "Каналы", render: (item) => escapeHtml(item.channels.map(displayLabel).join(", ")) },
      { label: "Роли", render: (item) => escapeHtml(item.assignRoleCodes.join(", ") || "—") },
      { label: "Пользователи", render: (item) => escapeHtml(item.assignUserIds.map((id) => lookupUserName(id) || id).join(", ") || "—") }
    ],
    state.communications.rules,
    "Правила уведомлений пока не загружены."
  );

  ui.communicationsSettings.innerHTML = renderTable(
    [
      { label: "Тема", render: (item) => renderStatusBadge(item.topic, "info") },
      {
        label: "Каналы",
        render: (item) => escapeHtml([
          item.browserEnabled ? "Браузер" : null,
          item.mobileEnabled ? "Мобильное" : null,
          item.emailEnabled ? "Почта" : null,
          item.pushEnabled ? "push" : null
        ].filter(Boolean).join(", ") || "—")
      },
      {
        label: "Тихие часы",
        render: (item) => escapeHtml(item.quietHoursEnabled ? `${item.quietHoursFrom || "—"}-${item.quietHoursTo || "—"}` : "Отключены")
      }
    ],
    state.communications.settings,
    "Настройки каналов отсутствуют."
  );

  ui.communicationsSchedules.innerHTML = renderTable(
    [
      { label: "Название", render: (item) => escapeHtml(item.title) },
      { label: "Тип", render: (item) => renderStatusBadge(item.type, "info") },
      { label: "Получатели", render: (item) => escapeHtml(item.recipientUserIds.map((id) => lookupUserName(id) || id).join(", ")) },
      { label: "Следующий запуск", render: (item) => escapeHtml(formatDateTime(item.nextRunAt) || "—") },
      {
        label: "Действия",
        render: (item) => `
          <div class="table-actions">
            <button type="button" class="ghost-button" data-action="communication-schedule-run" data-id="${item.id}">Запустить</button>
          </div>
        `
      }
    ],
    state.communications.schedules,
    "Расписания ассистента пока не созданы."
  );

  ui.communicationsRuns.innerHTML = state.communications.runs.length
    ? state.communications.runs.slice(0, 10).map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.title)}</strong>
            ${renderStatusBadge(item.type, "info")}
          </div>
          <p>${escapeHtml(item.summary)}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
            <span>${escapeHtml(item.periodFrom.slice(0, 10))} - ${escapeHtml(item.periodTo.slice(0, 10))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Запуски дайджестов пока не выполнялись.</div>`;

  ui.communicationsThreadSummary.innerHTML = state.communications.activeThread
    ? `
      <div class="list-item">
        <div class="list-item-head">
          <strong>${escapeHtml(state.communications.activeThread.title)}</strong>
          ${renderStatusBadge(state.communications.activeThread.topic, "info")}
        </div>
        <p>${escapeHtml(formatScopeSummary(state.communications.activeThread))}</p>
      </div>
      <div class="meta-line">
        ${state.communications.threads.slice(0, 6).map((thread) => `
          <button type="button" class="ghost-button" data-action="communication-thread-open" data-scope-type="${thread.scopeType}" data-scope-id="${thread.scopeId}">${escapeHtml(thread.title)}</button>
        `).join("")}
      </div>
    `
    : state.communications.threads.length
      ? `
        <div class="meta-line">
          ${state.communications.threads.slice(0, 6).map((thread) => `
            <button type="button" class="ghost-button" data-action="communication-thread-open" data-scope-type="${thread.scopeType}" data-scope-id="${thread.scopeId}">${escapeHtml(thread.title)}</button>
          `).join("")}
        </div>
      `
      : `<div class="empty-state">Откройте чат по заявке, водителю или машине.</div>`;

  ui.communicationsMessages.innerHTML = state.communications.messages.length
    ? state.communications.messages.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(lookupUserName(item.authorUserId) || item.authorRole)}</strong>
            ${renderStatusBadge(item.authorRole, "info")}
          </div>
          <p>${escapeHtml(item.body)}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
            <span>${escapeHtml(item.attachments.length ? item.attachments.map((attachment) => attachment.filename).join(", ") : "без вложений")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Сообщения появятся после открытия чата.</div>`;
}

function renderActivity() {
  ui.notificationsList.innerHTML = state.notifications.length
    ? state.notifications.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.title)}</strong>
            ${renderStatusBadge(item.readAt ? "read" : "new", item.readAt ? "success" : "warning")}
          </div>
          <p>${escapeHtml(item.body)}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
          </div>
          ${item.readAt ? "" : `<div class="table-actions"><button type="button" class="ghost-button" data-action="notification-read" data-id="${item.id}">Отметить прочитанным</button></div>`}
        </div>
      `).join("")
    : `<div class="empty-state">Уведомления отсутствуют.</div>`;

  ui.auditLogList.innerHTML = state.auditLogs.length
    ? state.auditLogs.slice(0, 20).map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(formatEventAction(item.action))}</strong>
            ${renderStatusBadge(item.entityType, "info")}
          </div>
          <p>${escapeHtml(item.entityId || "Без ID объекта")}</p>
          <div class="meta-line">
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
            <span>${escapeHtml(item.actorUserId || "система")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Журнал аудита пока пуст.</div>`;
}

function renderSupport() {
  if (!hasPermission("support.read")) {
    ui.supportSummary.innerHTML = `<div class="empty-state">Раздел поддержки доступен только пользователям с правами сопровождения.</div>`;
    ui.supportBackups.innerHTML = "";
    ui.supportSecurity.innerHTML = "";
    ui.supportAlerts.innerHTML = "";
    ui.supportRequestLogs.innerHTML = "";
    ui.supportAuditResults.innerHTML = "";
    return;
  }

  const summary = state.support.summary || createEmptySupportState().summary;
  const security = state.support.security || createEmptySupportState().security;
  const integrations = state.support.integrations || createEmptySupportState().integrations;
  ui.supportAuditAction.value = state.support.audit.query.action || "";
  ui.supportAuditEntityType.value = state.support.audit.query.entityType || "";
  ui.supportAuditEntityId.value = state.support.audit.query.entityId || "";
  ui.supportAuditActorUserId.value = state.support.audit.query.actorUserId || "";

  ui.supportSummary.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>Открытые предупреждения</strong>
        ${renderStatusBadge(summary.openAlerts, summary.openAlerts ? "danger" : "success")}
      </div>
      <p>Ошибки интеграций, проблемы резервных копий и сигналы безопасности.</p>
      <div class="meta-line">
        <span>Активные входы: ${summary.activeSessions}</span>
        <span>Сбросы пароля: ${summary.pendingPasswordResets}</span>
        <span>Ошибки интеграций: ${summary.failedIntegrations}</span>
      </div>
    </div>
    <div class="list-item">
      <div class="list-item-head">
        <strong>Состояние сопровождения</strong>
        ${renderStatusBadge(integrations.monitoring.totals.alerts, integrations.monitoring.totals.alerts ? "warning" : "success")}
      </div>
      <p>Системы, очередь ошибок и служебные события собраны в одном рабочем месте.</p>
      <div class="meta-line">
        <span>Аудит: ${summary.recentAuditEntries}</span>
        <span>Запросы: ${summary.recentRequestLogs}</span>
      </div>
    </div>
  `;

  ui.supportBackups.innerHTML = state.support.backups.length
    ? state.support.backups.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.label)}</strong>
            ${renderStatusBadge(item.status, item.status === "ready" ? "success" : item.status === "memory" ? "info" : "danger")}
          </div>
          <p>${escapeHtml(item.path || "оперативный режим")}</p>
          <div class="meta-line">
            <span>Режим: ${escapeHtml(item.mode)}</span>
            <span>${escapeHtml(item.updatedAt ? formatDateTime(item.updatedAt) : "без файла")}</span>
            <span>${escapeHtml(typeof item.byteSize === "number" ? `${item.byteSize} байт` : "—")}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Проверки резервных копий не загружены.</div>`;

  ui.supportSecurity.innerHTML = `
    <div class="list-item">
      <div class="list-item-head">
        <strong>Сессии</strong>
        ${renderStatusBadge(security.sessions.active, security.sessions.active ? "success" : "warning")}
      </div>
      <p>Активные, отозванные и истекшие сеансы в кабинете и мобильном приложении.</p>
      <div class="meta-line">
        <span>Всего: ${security.sessions.total}</span>
        <span>Отозвано: ${security.sessions.revoked}</span>
        <span>Истекло: ${security.sessions.expired}</span>
      </div>
    </div>
    <div class="list-item">
      <div class="list-item-head">
        <strong>Лимиты запросов</strong>
        ${renderStatusBadge(security.rateLimits.hits, security.rateLimits.hits ? "warning" : "success")}
      </div>
      <p>Лимиты входа, сброса пароля и последние события безопасности.</p>
      <div class="meta-line">
        ${Object.entries(security.rateLimits.byScope).map(([scope, hits]) => `<span>${escapeHtml(scope)}: ${hits}</span>`).join("") || "<span>Хитов нет</span>"}
      </div>
    </div>
    <div class="list-item">
      <div class="list-item-head">
        <strong>Доступ поддержки</strong>
        ${renderStatusBadge(security.impersonationPolicy.mode, "info")}
      </div>
      <p>${escapeHtml(security.impersonationPolicy.note)}</p>
    </div>
  `;

  ui.supportAlerts.innerHTML = state.support.alerts.length
    ? state.support.alerts.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(cleanOperationalText(item.message))}</strong>
            ${renderStatusBadge(item.source, item.severity === "error" ? "danger" : item.severity === "warning" ? "warning" : "info")}
          </div>
          <p>${escapeHtml(formatDateTime(item.createdAt))}</p>
        </div>
      `).join("")
    : `<div class="empty-state">Предупреждений нет.</div>`;

  ui.supportRequestLogs.innerHTML = state.support.requestLogs.length
    ? state.support.requestLogs.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(item.method)} ${escapeHtml(item.path)}</strong>
            ${renderStatusBadge(item.statusCode, item.statusCode >= 500 ? "danger" : item.statusCode >= 400 ? "warning" : "success")}
          </div>
          <p>${escapeHtml(item.requestId)}</p>
          <div class="meta-line">
            <span>${item.durationMs} мс</span>
            <span>${escapeHtml(item.actorUserId || "анонимно")}</span>
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Журнал действий пока пуст.</div>`;

  ui.supportAuditResults.innerHTML = state.support.audit.data.length
    ? state.support.audit.data.map((item) => `
        <div class="list-item">
          <div class="list-item-head">
            <strong>${escapeHtml(formatEventAction(item.action))}</strong>
            ${renderStatusBadge(item.entityType, "info")}
          </div>
          <p>${escapeHtml(item.entityId || "Без ID объекта")}</p>
          <div class="meta-line">
            <span>${escapeHtml(item.actorUserId || "система")}</span>
            <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">Под выбранные фильтры событий аудита нет.</div>`;
}

function syncSelectOptions() {
  renderVehicleSelect(ui.startOrderVehicleId);
  renderDriverSelect(ui.startOrderDriverId);
  renderOrderSelect(ui.startDocumentOrderId);
  renderOrderSelect(ui.startReturnOrderId);
  renderUserSelect(ui.monitoringLogistFilter, true);
  renderVehicleSelect(ui.monitoringVehicleFilter);
  renderMonitoringTrailerTypeFilter();
  renderMonitoringProviderOptions();
  renderCounterpartySelect(ui.orderCustomerId, true);
  renderUserSelect(ui.orderResponsibleUserId, true);
  renderUserSelect(ui.crmCardManagerId, true);
  renderCommercialCardSelect(ui.crmInteractionCardId);
  renderCommercialCardSelect(ui.crmClaimCardId);
  renderOrderSelect(ui.crmClaimOrderId);
  renderVehicleSelect(ui.planningVehicleId);
  renderVehicleSelect(ui.planningCommentVehicleId);
  renderVehicleSelect(ui.fmsMaintenanceVehicleId);
  renderVehicleSelect(ui.fmsServiceVehicleId);
  renderVehicleSelect(ui.fmsInspectionVehicleId);
  renderVehicleSelect(ui.fmsReleaseVehicleId);
  renderFmsMaintenancePlanSelect(ui.fmsServicePlanId, ui.fmsServiceVehicleId.value);
  renderFmsServiceWorkSelect(ui.fmsInspectionServiceWorkId, ui.fmsInspectionVehicleId.value, true);
  renderFmsServiceWorkSelect(ui.fmsReleaseServiceWorkId, ui.fmsReleaseVehicleId.value, true);
  renderUserSelect(ui.communicationScheduleRecipient);
  syncLoadFormOptions();
  syncAdminModuleOptions();
  syncAdminFieldKeyOptions();
  syncAdminServiceUserSystemOptions();
  syncAdminBillingDocumentOptions();
  syncCommunicationScopeOptions();
  syncCommunicationSettingsForm();
  syncCommunicationRuleForm();
  syncAdminModuleForm();
  syncAdminFieldSchemaForm();
  syncMonitoringFilterControls();
  syncMonitoringProviderForm();
}

function renderUserSelect(select, allowEmpty = false) {
  const selectedValue = select.value;
  select.innerHTML = `${allowEmpty ? `<option value="">Не выбран</option>` : ""}${state.users.map((user) => `
    <option value="${user.id}">${escapeHtml(user.fullName)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderCounterpartySelect(select, allowEmpty = false) {
  const selectedValue = select.value;
  select.innerHTML = `${allowEmpty ? `<option value="">Не выбран</option>` : ""}${state.masterData.counterparties.map((item) => `
    <option value="${item.id}">${escapeHtml(item.name)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderCommercialCardSelect(select) {
  const selectedValue = select.value;
  const options = state.commercialOffice.cards.map((card) => `
    <option value="${card.id}">${escapeHtml(`${lookupCommercialCardLabel(card.id)} · ${displayLabel(card.partyKind)}`)}</option>
  `).join("");
  select.innerHTML = `<option value="">Выберите CRM-карточку</option>${options}`;
  restoreSelectValue(select, selectedValue);
}

function renderVehicleSelect(select) {
  const selectedValue = select.value;
  select.innerHTML = `<option value="">Выберите машину</option>${state.masterData.vehicles.map((item) => `
    <option value="${item.id}">${escapeHtml(item.plateNumber)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderMonitoringTrailerTypeFilter() {
  const selectedValue = state.monitoring.filters.trailerType;
  const trailerTypes = getTrailerTypeOptions();
  ui.monitoringTrailerTypeFilter.innerHTML = `
    <option value="">Все типы прицепов</option>
    ${trailerTypes.map((item) => `<option value="${escapeAttribute(item)}">${escapeHtml(item)}</option>`).join("")}
  `;
  restoreSelectValue(ui.monitoringTrailerTypeFilter, selectedValue);
}

function renderMonitoringProviderOptions() {
  const selectedValue = ui.monitoringProvider.value;
  ui.monitoringProvider.innerHTML = monitoringProviderCatalog.map((provider) => `
    <option value="${escapeAttribute(provider.code)}" ${provider.supported ? "" : "disabled"}>
      ${escapeHtml(provider.supported ? provider.label : `${provider.label} — скоро`)}
    </option>
  `).join("");
  const fallbackProvider = monitoringProviderCatalog.find((item) => item.supported)?.code || monitoringProviderCatalog[0]?.code || "";
  restoreSelectValue(ui.monitoringProvider, selectedValue || fallbackProvider);
  if (!ui.monitoringProvider.value && fallbackProvider) {
    ui.monitoringProvider.value = fallbackProvider;
  }
}

function syncMonitoringProviderForm({ forceDefaults = false } = {}) {
  const provider = ui.monitoringProvider.value;
  const metadata = monitoringProviderCatalog.find((item) => item.code === provider) || monitoringProviderCatalog[0];
  if (!metadata) return;

  const authTypes = Array.isArray(metadata.authTypes) && metadata.authTypes.length
    ? metadata.authTypes
    : ["login_password"];
  const selectedAuthType = authTypes.includes(ui.monitoringProviderAuthType.value)
    ? ui.monitoringProviderAuthType.value
    : metadata.defaultAuthType || authTypes[0];
  ui.monitoringProviderAuthType.innerHTML = authTypes.map((authType) => `
    <option value="${escapeAttribute(authType)}">${escapeHtml(formatMonitoringAuthType(authType))}</option>
  `).join("");
  ui.monitoringProviderAuthType.value = selectedAuthType;

  if (forceDefaults || !document.querySelector("#monitoringProviderName").value.trim()) {
    document.querySelector("#monitoringProviderName").value = metadata.defaultConnectionName || metadata.label;
  }
  if (forceDefaults || !ui.monitoringProviderUrl.value.trim()) {
    ui.monitoringProviderUrl.value = metadata.defaultBaseUrl || "";
  }
  ui.monitoringProviderUrl.placeholder = metadata.defaultBaseUrl || "https://";
  ui.monitoringProviderUsername.placeholder = metadata.defaultAuthType === "api_token" ? "" : "dispatcher";
  ui.monitoringProviderToken.placeholder = "Токен доступа провайдера";

  const tokenAuth = ui.monitoringProviderAuthType.value === "api_token";
  ui.monitoringProviderUsernameRow.hidden = tokenAuth;
  ui.monitoringProviderPasswordRow.hidden = tokenAuth;
  ui.monitoringProviderTokenRow.hidden = !tokenAuth;
  ui.monitoringProviderUsername.disabled = tokenAuth;
  ui.monitoringProviderPassword.disabled = tokenAuth;
  ui.monitoringProviderToken.disabled = !tokenAuth;
  ui.monitoringProviderHint.textContent = metadata.supported
    ? "Подключение сохраняется в tracking backend. Сейчас поддержан только Wialon."
    : "Поддержка этого провайдера в web-слое пока не включена.";
}

function renderDriverSelect(select) {
  const selectedValue = select.value;
  select.innerHTML = `<option value="">Выберите водителя</option>${state.masterData.drivers.map((item) => `
    <option value="${item.id}">${escapeHtml(item.fullName)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderOrderSelect(select) {
  const selectedValue = select.value;
  select.innerHTML = `<option value="">Выберите заявку</option>${state.orders.map((item) => `
    <option value="${item.id}">${escapeHtml(`${item.number} · ${item.cargo?.name || "груз"}`)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue || state.selectedOrderId);
}

function syncMonitoringFilterControls() {
  ui.monitoringLogistFilter.value = state.monitoring.filters.logistId;
  ui.monitoringVehicleFilter.value = state.monitoring.filters.vehicleId;
  ui.monitoringVehicleTypeFilter.value = state.monitoring.filters.vehicleType;
  ui.monitoringTrailerTypeFilter.value = state.monitoring.filters.trailerType;
  ui.monitoringOnlyMine.checked = state.monitoring.filters.onlyMine;
  ui.monitoringRoadDrying.checked = state.monitoring.filters.roadDrying;
}

function renderFmsMaintenancePlanSelect(select, vehicleId = "") {
  const selectedValue = select.value;
  const plans = state.fms.maintenancePlans.filter((item) => item.status !== "cancelled" && (!vehicleId || item.vehicleId === vehicleId));
  select.innerHTML = `<option value="">Без плана</option>${plans.map((item) => `
    <option value="${item.id}">${escapeHtml(`${lookupVehicleName(item.vehicleId) || item.vehicleId} · ${cleanOperationalText(item.reason)}`)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderFmsServiceWorkSelect(select, vehicleId = "", allowEmpty = false) {
  const selectedValue = select.value;
  const works = state.fms.serviceWorks.filter((item) => !vehicleId || item.vehicleId === vehicleId);
  select.innerHTML = `${allowEmpty ? `<option value="">Не выбран</option>` : ""}${works.map((item) => `
    <option value="${item.id}">${escapeHtml(`${lookupVehicleName(item.vehicleId) || item.vehicleId} · ${cleanOperationalText(item.servicePoint || displayLabel(item.type))} · ${displayLabel(item.status)}`)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function syncLoadFormOptions() {
  renderLoadPartnerSelect(ui.loadOfferPartnerId, true);
  renderLoadPartnerSelect(ui.loadResponsePartnerId, true);
  renderLoadOfferSelect(ui.loadResponseOfferId, true);
  syncLoadOrderForm();
}

function renderLoadPartnerSelect(select, allowEmpty = false) {
  const selectedValue = select.value;
  select.innerHTML = `${allowEmpty ? `<option value="">Не выбран</option>` : ""}${state.loads.partners.map((partner) => `
    <option value="${partner.id}">${escapeHtml(`${partner.name} · рейтинг ${partner.rating.toFixed(1)}`)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function renderLoadOfferSelect(select, allowEmpty = false) {
  const selectedValue = select.value;
  const selectedPartnerId = ui.loadResponsePartnerId.value;
  const offers = state.loads.offers.filter((offer) => !selectedPartnerId || offer.partnerOrganizationId === selectedPartnerId);
  select.innerHTML = `${allowEmpty ? `<option value="">Не выбран</option>` : ""}${offers.map((offer) => `
    <option value="${offer.id}">${escapeHtml(lookupLoadOfferLabel(offer.id) || offer.id)}</option>
  `).join("")}`;
  restoreSelectValue(select, selectedValue);
}

function syncLoadOrderForm() {
  const auctionLabel = ui.loadOrderAuctionStep.closest("label");
  const isAuction = ui.loadOrderPriceMode.value === "auction";
  if (auctionLabel instanceof HTMLLabelElement) {
    auctionLabel.hidden = !isAuction;
  }
  ui.loadOrderAuctionStep.disabled = !isAuction;
  if (!isAuction) {
    ui.loadOrderAuctionStep.value = "";
    return;
  }
  if (!ui.loadOrderAuctionStep.value) {
    const priceAmount = toNumber(document.querySelector("#loadOrderPriceAmount").value);
    ui.loadOrderAuctionStep.value = String(priceAmount ? Math.max(Math.round(priceAmount * 0.01), 500) : 500);
  }
}

function syncCommunicationScopeOptions() {
  const scopeType = ui.communicationScopeType.value;
  const selectedValue = ui.communicationScopeId.value;
  const rows = scopeType === "driver"
    ? state.masterData.drivers.map((item) => ({ id: item.id, label: item.fullName }))
    : scopeType === "vehicle"
      ? state.masterData.vehicles.map((item) => ({ id: item.id, label: item.plateNumber }))
      : state.orders.map((item) => ({ id: item.id, label: item.number }));
  ui.communicationScopeId.innerHTML = rows.map((item) => `<option value="${item.id}">${escapeHtml(item.label)}</option>`).join("");
  restoreSelectValue(ui.communicationScopeId, selectedValue || state.selectedOrderId);
}

function syncCommunicationSettingsForm() {
  const topic = ui.communicationSettingsTopic.value;
  const settings = state.communications.settings.find((item) => item.topic === topic);
  if (!settings) return;
  document.querySelector("#communicationBrowserEnabled").checked = Boolean(settings.browserEnabled);
  document.querySelector("#communicationMobileEnabled").checked = Boolean(settings.mobileEnabled);
  document.querySelector("#communicationEmailEnabled").checked = Boolean(settings.emailEnabled);
  document.querySelector("#communicationPushEnabled").checked = Boolean(settings.pushEnabled);
  document.querySelector("#communicationQuietHoursEnabled").checked = Boolean(settings.quietHoursEnabled);
  document.querySelector("#communicationQuietHoursFrom").value = settings.quietHoursFrom || "22:00";
  document.querySelector("#communicationQuietHoursTo").value = settings.quietHoursTo || "07:00";
}

function syncCommunicationRuleForm() {
  const code = document.querySelector("#communicationRuleCode").value;
  const rule = state.communications.rules.find((item) => item.code === code);
  if (!rule) return;
  document.querySelector("#communicationRuleEnabled").checked = Boolean(rule.enabled);
  document.querySelector("#communicationRuleChannels").value = (rule.channels || []).join(",");
  document.querySelector("#communicationRuleRoles").value = (rule.assignRoleCodes || []).join(",");
  document.querySelector("#communicationRuleUsers").value = (rule.assignUserIds || []).join(",");
  document.querySelector("#communicationRuleDelayThreshold").value = String(rule.delayThresholdMin ?? 15);
  document.querySelector("#communicationRuleOverdueGrace").value = String(rule.overdueGraceMin ?? 15);
}

function syncAdminModuleOptions() {
  const selectedValue = ui.adminModuleKey.value;
  const modules = state.adminPlatform.modules || [];
  ui.adminModuleKey.innerHTML = modules.map((item) => `
    <option value="${item.key}">${escapeHtml(adminModuleLabel(item))}</option>
  `).join("");
  restoreSelectValue(ui.adminModuleKey, selectedValue || modules[0]?.key || "");
}

function syncAdminModuleForm() {
  const module = state.adminPlatform.modules.find((item) => item.key === ui.adminModuleKey.value);
  if (!module) return;
  ui.adminModuleEdition.value = module.minimumEdition;
  ui.adminModuleEnabled.checked = Boolean(module.enabled);
  ui.adminModuleEarlyAccess.checked = Boolean(module.earlyAccessFlagKey && isFeatureFlagEnabled(module.earlyAccessFlagKey));
}

function syncAdminFieldKeyOptions(preferredValue) {
  const entityType = ui.adminFieldEntity.value;
  const definitions = state.adminPlatform.fieldCatalog?.[entityType] || [];
  const selectedValue = preferredValue || ui.adminFieldKey.value;
  ui.adminFieldKey.innerHTML = definitions.map((item) => `
    <option value="${item.fieldKey}">${escapeHtml(item.label)}</option>
  `).join("");
  restoreSelectValue(ui.adminFieldKey, selectedValue || definitions[0]?.fieldKey || "");
}

function syncAdminFieldSchemaForm() {
  const entityType = ui.adminFieldEntity.value;
  const fieldKey = ui.adminFieldKey.value;
  const definition = getFieldDefinition(entityType, fieldKey);
  const schema = getFieldSchema(entityType, fieldKey);
  if (!definition) return;
  ui.adminFieldVisible.checked = schema?.visible ?? true;
  ui.adminFieldRequired.checked = schema?.required ?? false;
  ui.adminFieldHelpText.value = schema?.helpText || "";
  ui.adminFieldVisible.disabled = definition.configurableVisibility === false || !hasPermission("admin_platform.manage");
  ui.adminFieldRequired.disabled = definition.configurableRequired === false || !hasPermission("admin_platform.manage");
}

function syncAdminServiceUserSystemOptions() {
  const selectedValue = ui.adminServiceUserSystemId.value;
  ui.adminServiceUserSystemId.innerHTML = `<option value="">Не выбран</option>${state.integrations.systems.map((item) => `
    <option value="${item.id}">${escapeHtml(item.code)}</option>
  `).join("")}`;
  restoreSelectValue(ui.adminServiceUserSystemId, selectedValue);
}

function syncAdminBillingDocumentOptions() {
  const selectedPayment = ui.adminBillingPaymentDocumentId.value;
  const selectedWriteOff = ui.adminBillingWriteOffDocumentId.value;
  const options = (state.adminPlatform.billingDocuments || []).map((item) => `
    <option value="${item.id}">${escapeHtml(`${item.number} · ${formatMoney(item.amount, item.currency)}`)}</option>
  `).join("");
  ui.adminBillingPaymentDocumentId.innerHTML = `<option value="">Выберите документ</option>${options}`;
  ui.adminBillingWriteOffDocumentId.innerHTML = `<option value="">Выберите документ</option>${options}`;
  restoreSelectValue(ui.adminBillingPaymentDocumentId, selectedPayment);
  restoreSelectValue(ui.adminBillingWriteOffDocumentId, selectedWriteOff);
}

function restoreSelectValue(select, value) {
  if (!value) {
    select.value = "";
    return;
  }

  if (Array.from(select.options).some((option) => option.value === value)) {
    select.value = value;
    return;
  }

  select.value = "";
}

function renderSummaryCard(title, body, meta = "") {
  return `
    <article class="card">
      <div class="card-head">
        <h3>${escapeHtml(title)}</h3>
      </div>
      <p>${escapeHtml(body)}</p>
      ${meta ? `<div class="meta-line">${meta}</div>` : ""}
    </article>
  `;
}

function renderMetricCard(label, value, caption) {
  return `
    <article class="metric-card">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(String(value))}</strong>
      <p>${escapeHtml(caption)}</p>
    </article>
  `;
}

function renderInlineStat(label, value) {
  return `
    <div class="inline-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(String(value))}</strong>
    </div>
  `;
}

function getTrailerTypeOptions() {
  return Array.from(new Set(
    state.masterData.trailers
      .map((item) => String(item.trailerType || "").trim())
      .filter(Boolean)
  )).sort((left, right) => left.localeCompare(right, "ru"));
}

function renderField(field, value) {
  const renderedValue = field.type === "number"
    ? escapeAttribute(value ?? "")
    : escapeAttribute(value ?? "");

  if (field.type === "select") {
    return `
      <label>
        ${escapeHtml(field.label)}
        <select name="${escapeHtml(field.key)}">
          ${field.options.map((option) => `
            <option value="${escapeHtml(option)}" ${option === value ? "selected" : ""}>${escapeHtml(option)}</option>
          `).join("")}
        </select>
      </label>
    `;
  }

  if (field.suggestionSource === "trailerTypes") {
    const datalistId = `registry-${state.activeRegistry}-${field.key}-options`;
    const options = getTrailerTypeOptions();
    return `
      <label>
        ${escapeHtml(field.label)}
        <input
          name="${escapeHtml(field.key)}"
          value="${renderedValue}"
          ${field.required ? "required" : ""}
          placeholder="${escapeAttribute(field.placeholder || "")}"
          ${options.length ? `list="${escapeAttribute(datalistId)}"` : ""}
        >
        ${options.length
          ? `
              <datalist id="${escapeAttribute(datalistId)}">
                ${options.map((option) => `<option value="${escapeAttribute(option)}"></option>`).join("")}
              </datalist>
            `
          : ""}
      </label>
    `;
  }

  return `
    <label>
      ${escapeHtml(field.label)}
      <input name="${escapeHtml(field.key)}" ${field.type === "number" ? `type="number"` : ""} value="${renderedValue}" ${field.required ? "required" : ""} placeholder="${escapeAttribute(field.placeholder || "")}">
    </label>
  `;
}

function renderSelectMarkup(name, records, displayValue, allowEmpty = false) {
  return `
    <select name="${escapeHtml(name)}">
      ${allowEmpty ? `<option value="">Не выбрано</option>` : ""}
      ${records.map((record) => `
        <option value="${record.id}">${escapeHtml(displayValue(record.id) || record.id)}</option>
      `).join("")}
    </select>
  `;
}

function renderDocumentSelect(name, documents) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите документ</option>
      ${documents.map((item) => `
        <option value="${item.id}">${escapeHtml(item.title)}</option>
      `).join("")}
    </select>
  `;
}

function renderRouteTemplateSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите шаблон</option>
      ${state.routeTemplates.map((item) => `
        <option value="${item.id}">${escapeHtml(item.name)}</option>
      `).join("")}
    </select>
  `;
}

function renderEdoConnectionSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите подключение</option>
      ${state.documentsConnections.map((item) => `
        <option value="${item.id}">${escapeHtml(`${displayLabel(item.provider)} / ${item.name}`)}</option>
      `).join("")}
    </select>
  `;
}

function renderCertificateSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите сертификат</option>
      ${state.certificates.map((item) => `
        <option value="${item.id}">${escapeHtml(item.subjectName)}</option>
      `).join("")}
    </select>
  `;
}

function renderEtrnSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите ЭТрН</option>
      ${state.orderWorkspace.etrns.map((item) => `
        <option value="${item.id}">${escapeHtml(item.number)}</option>
      `).join("")}
    </select>
  `;
}

function renderEtrnTitleSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Выберите титул</option>
      ${state.orderWorkspace.etrnTitles.map((item) => `
        <option value="${item.id}">${escapeHtml(`${lookupEtrnNumber(item.etrnId) || item.etrnId} / ${item.role}`)}</option>
      `).join("")}
    </select>
  `;
}

function renderEdoSendSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Последняя отправка</option>
      ${state.orderWorkspace.edoSends.map((item) => `
        <option value="${item.id}">${escapeHtml(`${lookupDocumentTitle(item.documentId) || item.documentId} / ${item.providerStatus}`)}</option>
      `).join("")}
    </select>
  `;
}

function renderEtrnSendSelect(name) {
  return `
    <select name="${escapeHtml(name)}">
      <option value="">Последняя отправка</option>
      ${state.orderWorkspace.etrnSends.map((item) => `
        <option value="${item.id}">${escapeHtml(`${lookupEtrnNumber(item.etrnId) || item.etrnId} / ${item.providerStatus}`)}</option>
      `).join("")}
    </select>
  `;
}

function renderTable(columns, rows, emptyText) {
  if (!rows.length) return `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
  return `
    <table>
      <thead>
        <tr>${columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            ${columns.map((column) => `<td>${column.render(row)}</td>`).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function getFilteredMonitoringVehicles() {
  const filters = state.monitoring.filters;
  let vehicles = [...state.masterData.vehicles];
  if (filters.vehicleId) vehicles = vehicles.filter((vehicle) => vehicle.id === filters.vehicleId);
  if (filters.vehicleType) {
    const query = filters.vehicleType.toLowerCase();
    vehicles = vehicles.filter((vehicle) => String(vehicle.vehicleType || "truck").toLowerCase().includes(query));
  }
  if (filters.logistId) {
    vehicles = vehicles.filter((vehicle) => {
      const location = getMonitoringLocationByVehicleId(vehicle.id);
      const orderId = location?.activeOrder?.id;
      const order = orderId ? state.orders.find((item) => item.id === orderId) : null;
      return order?.responsibleUserId === filters.logistId;
    });
  }
  if (filters.onlyMine && state.me) {
    const selectedVehicleIds = new Set(state.monitoring.locations
      .filter((location) => {
        const orderId = location.activeOrder?.id;
        const order = orderId ? state.orders.find((item) => item.id === orderId) : null;
        return order?.responsibleUserId === state.me.id;
      })
      .map((location) => location.vehicle?.id)
      .filter(Boolean));
    vehicles = selectedVehicleIds.size ? vehicles.filter((vehicle) => selectedVehicleIds.has(vehicle.id)) : [];
  }
  if (filters.trailerType) {
    const query = filters.trailerType.toLowerCase();
    const vehicleIds = new Set(state.monitoring.locations
      .filter((location) => String(location.trailer?.trailerType || "").toLowerCase().includes(query))
      .map((location) => location.vehicle?.id)
      .filter(Boolean));
    vehicles = vehicles.filter((vehicle) => vehicleIds.has(vehicle.id));
  }
  return vehicles;
}

function filteredDiagnostics(orderId) {
  const detail = state.orderWorkspace.detail;
  const vehicleId = detail?.assignments.find((item) => item.vehicleId)?.vehicleId;
  return state.orderWorkspace.diagnostics.filter((entry) => entry.orderId === orderId || (vehicleId && entry.vehicleId === vehicleId));
}

function formatScopeSummary(thread) {
  if (!thread) return "—";
  const label = displayLabel(thread.scopeType);
  if (thread.scopeType === "order") return `${label}: ${lookupOrderNumber(thread.scopeId) || thread.scopeId}`;
  if (thread.scopeType === "vehicle") return `${label}: ${lookupVehicleName(thread.scopeId) || thread.scopeId}`;
  if (thread.scopeType === "driver") return `${label}: ${lookupDriverName(thread.scopeId) || thread.scopeId}`;
  return `${label}: ${thread.scopeId}`;
}

function requireSelectedOrderDetail() {
  if (!state.orderWorkspace.detail) throw new Error("Сначала выберите заявку.");
  return state.orderWorkspace.detail;
}

function requireIntegrationSystem() {
  const system = state.integrations.systems[0];
  if (!system) throw new Error("Сначала создайте систему обмена.");
  return system;
}

function hasPermission(permission) {
  return state.permissions.includes(permission);
}

function syncPermissionBoundControls() {
  const formRules = [
    [ui.orderForm, "orders.create"],
    [ui.planningBoardForm, "planning.manage"],
    [ui.planningServiceWindowForm, "planning.manage"],
    [ui.planningCommentForm, "planning.manage"],
    [ui.planningRecommendationForm, "planning.recommend"],
    [ui.fmsMaintenancePlanForm, "fms.manage"],
    [ui.fmsServiceWorkForm, "fms.manage"],
    [ui.fmsInspectionForm, "fms.evidence"],
    [ui.fmsReleaseForm, "fms.release"],
    [ui.loadOrderForm, "loads.manage"],
    [ui.loadPartnerForm, "loads.manage"],
    [ui.loadOfferForm, "loads.manage"],
    [ui.loadResponseForm, "loads.manage"],
    [ui.reportForm, "reports.read"],
    [ui.integrationForm, "integrations.manage"],
    [ui.integrationProviderForm, "integrations.manage"],
    [ui.communicationSettingsForm, "communications.manage"],
    [ui.communicationRuleForm, "communications.manage"],
    [ui.communicationScheduleForm, "communications.manage"],
    [ui.communicationThreadForm, "communications.manage"],
    [ui.communicationMessageForm, "communications.manage"]
  ];

  formRules.forEach(([form, permission]) => applyPermissionBoundElement(form, permission));

  const dynamicFormRules = {
    "crm-card": "crm.manage",
    "crm-request": "crm.manage",
    "crm-interaction": "crm.manage",
    "crm-claim": "crm.manage",
    "order-point": "orders.update",
    "order-assignment": "orders.assign",
    "order-comment": "orders.update",
    "route-calculate": "routes.calculate",
    "route-template-create": "routes.manage",
    "route-template-calculate": "routes.calculate",
    "tracking-connect": "tracking.manage",
    "document-generate": "documents.generate",
    "document-upload": "files.upload",
    "document-edo-connection": "documents.manage",
    "document-certificate": "documents.certificates",
    "document-edo-send": "documents.send",
    "document-edo-status": "documents.read",
    "document-original": "documents.manage",
    "document-etrn": "documents.etrn",
    "document-etrn-title-sign": "documents.sign",
    "document-etrn-title-send": "documents.send",
    "document-etrn-status": "documents.read",
    "finance-price": "finance.manage_prices",
    "finance-expense": "finance.manage_expenses",
    "finance-invoice": "finance.manage_payments",
    "finance-payment": "finance.manage_payments"
  };

  Object.entries(dynamicFormRules).forEach(([kind, permission]) => {
    document.querySelectorAll(`form[data-form="${kind}"]`).forEach((form) => applyPermissionBoundElement(form, permission));
  });

  const actionRules = {
    "crm-request-convert": "crm.manage",
    "registry-edit": "master_data.manage",
    "registry-archive": "master_data.manage",
    "carrier-quality-recalculate": "master_data.manage",
    "order-status-apply": "orders.change_status",
    "order-copy": "orders.create",
    "order-return-draft": "orders.change_status",
    "order-cancel": "orders.change_status",
    "route-approve": "routes.manage",
    "execution-evaluate": "execution.manage",
    "tracking-simulate": "tracking.manage",
    "tracking-pull-provider": "tracking.manage",
    "planning-recommendation": "planning.recommend",
    "fms-service-complete": "fms.manage",
    "fms-service-quality-check": "fms.evidence",
    "fms-service-release": "fms.release",
    "integration-task-run": "integrations.manage",
    "integration-task-retry": "integrations.manage",
    "integration-provider-test": "integrations.manage",
    "integration-provider-send": "integrations.manage",
    "integration-dead-letter-replay": "integrations.manage",
    "communication-task-close": "communications.manage",
    "communication-schedule-run": "communications.manage"
  };

  Object.entries(actionRules).forEach(([action, permission]) => {
    document.querySelectorAll(`button[data-action="${action}"]`).forEach((button) => applyPermissionBoundElement(button, permission));
  });
}

function applyPermissionBoundElement(element, permission) {
  if (!(element instanceof HTMLElement)) return;
  const allowed = !permission || hasPermission(permission);
  element.hidden = !allowed;
  element.setAttribute("data-permission", permission || "");
  if (element instanceof HTMLFormElement) {
    toggleFormDisabled(element, !allowed);
    return;
  }
  if ("disabled" in element) element.disabled = !allowed;
}

function getAdminModuleEffective(module) {
  const earlyAccessEnabled = Boolean(module.earlyAccessFlagKey && isFeatureFlagEnabled(module.earlyAccessFlagKey));
  return {
    editionAllowed: true,
    earlyAccessEnabled,
    licenseActive: true,
    available: Boolean(module.enabled)
  };
}

function isFeatureFlagEnabled(flagKey) {
  return Boolean(flagKey && state.featureFlags.find((item) => item.key === flagKey)?.enabled);
}

function getFieldDefinition(entityType, fieldKey) {
  return (state.adminPlatform.fieldCatalog?.[entityType] || []).find((item) => item.fieldKey === fieldKey) || null;
}

function getFieldSchema(entityType, fieldKey) {
  return state.adminPlatform.fieldSchemas.find((item) => item.entityType === entityType && item.fieldKey === fieldKey) || null;
}

function fieldEntityLabel(entityType) {
  return {
    order: "Форма заявки",
    cargo: "Блок груза",
    order_point: "Точка маршрута",
    bid: "Ставка перевозчика"
  }[entityType] || "Форма";
}

function adminModuleLabel(module) {
  return adminModuleCopy(module.key).label || module.label || module.key;
}

function adminModuleDescription(module) {
  return adminModuleCopy(module.key).description || module.description || "Рабочий раздел платформы.";
}

function adminModuleCopy(key) {
  return {
    start: { label: "Быстрый старт", description: "Первичная настройка компании и первая заявка" },
    orders: { label: "Заявки", description: "Жизненный цикл рейсов и назначения транспорта" },
    routing: { label: "Маршруты", description: "Адреса, маршруты и маршрутные шаблоны" },
    tracking: { label: "Мониторинг", description: "Координаты машин и диагностика подключений" },
    execution: { label: "Контроль рейсов", description: "ETA, инциденты и события по маршруту" },
    planning: { label: "Планирование", description: "Доска доступности и рекомендации по технике" },
    fms: { label: "Эксплуатация", description: "ТО, сервисные работы и готовность техники" },
    loads: { label: "Загрузки", description: "Внешние заявки, аукционы и подбор транспорта" },
    communications: { label: "Чаты и уведомления", description: "Входящие, задачи и переписка по заявкам" },
    mobile_driver: { label: "Кабинет водителя", description: "Мобильный рабочий путь водителя" },
    documents: { label: "Документы", description: "Шаблоны, ЭДО, ЭТрН и оригиналы" },
    finance: { label: "Финансы", description: "Ставки, счета, оплаты и дебиторка по рейсам" },
    reports: { label: "Отчеты", description: "Управленческая аналитика и выгрузки" },
    integrations: { label: "Интеграции", description: "Обмен с внешними системами и сопоставление данных" },
    fuel: { label: "Топливо", description: "Топливные карты, планы и заправки" }
  }[key] || {};
}

function isFieldVisible(entityType, fieldKey) {
  return getFieldSchema(entityType, fieldKey)?.visible ?? true;
}

function isFieldRequired(entityType, fieldKey) {
  return getFieldSchema(entityType, fieldKey)?.required ?? false;
}

function readDynamicTextValue(entityType, fieldKey, rawValue) {
  if (!isFieldVisible(entityType, fieldKey)) return undefined;
  const value = String(rawValue ?? "").trim();
  return value || undefined;
}

function readDynamicNumberValue(entityType, fieldKey, rawValue) {
  if (!isFieldVisible(entityType, fieldKey)) return undefined;
  return toNumber(rawValue);
}

function readDynamicDateTimeValue(entityType, fieldKey, rawValue) {
  if (!isFieldVisible(entityType, fieldKey)) return undefined;
  return toIsoValue(rawValue);
}

function readNamedFieldValue(form, name) {
  return form.querySelector(`[name='${name}']`)?.value ?? "";
}

function renderDynamicOrderPointField(fieldKey, label, controlMarkup) {
  if (!isFieldVisible("order_point", fieldKey)) return "";
  const helpText = getFieldSchema("order_point", fieldKey)?.helpText;
  return `
    <label>
      ${escapeHtml(`${label}${isFieldRequired("order_point", fieldKey) ? " *" : ""}`)}
      ${controlMarkup}
      ${helpText ? `<small>${escapeHtml(helpText)}</small>` : ""}
    </label>
  `;
}

function renderCatalogGroup(title, items, emptyMessage) {
  const rows = Array.isArray(items) ? items : [];
  return `
    <div class="list-item">
      <div class="list-item-head">
        <strong>${escapeHtml(title)}</strong>
        ${renderStatusBadge(rows.length, rows.length ? "info" : "warning")}
      </div>
    </div>
    ${rows.length
      ? rows.map((item) => `
          <div class="list-item">
            <strong>${escapeHtml(item.name)}</strong>
            <p>${escapeHtml(item.description || "—")}</p>
          </div>
        `).join("")
      : `<div class="empty-state">${escapeHtml(emptyMessage)}</div>`}
  `;
}

function lookupBillingDocumentNumber(documentId) {
  return state.adminPlatform.billingDocuments.find((item) => item.id === documentId)?.number;
}

function billingStatusTone(status) {
  if (status === "active") return "success";
  if (status === "trial" || status === "grace") return "success";
  return "danger";
}

function toggleFormDisabled(form, disabled) {
  if (!(form instanceof HTMLFormElement)) return;
  Array.from(form.elements).forEach((element) => {
    if ("disabled" in element) element.disabled = disabled;
  });
}

function applyOrderDynamicSchema() {
  [
    ["order", "number", document.querySelector("#orderNumber")],
    ["order", "customerId", ui.orderCustomerId],
    ["order", "responsibleUserId", ui.orderResponsibleUserId],
    ["cargo", "name", document.querySelector("#orderCargoName")],
    ["cargo", "weightKg", document.querySelector("#orderCargoWeightKg")],
    ["cargo", "volumeM3", document.querySelector("#orderCargoVolumeM3")],
    ["cargo", "places", document.querySelector("#orderCargoPlaces")],
    ["cargo", "temperatureMode", document.querySelector("#orderCargoTemperatureMode")],
    ["cargo", "hazardClass", document.querySelector("#orderCargoHazardClass")],
    ["order", "priceAmount", document.querySelector("#orderPriceAmount")],
    ["order", "plannedStartAt", document.querySelector("#orderPlannedStartAt")],
    ["order", "plannedEndAt", document.querySelector("#orderPlannedEndAt")],
    ["order_point", "addressText", document.querySelector("#orderLoadingAddress")],
    ["order_point", "addressText", document.querySelector("#orderUnloadingAddress")]
  ].forEach(([entityType, fieldKey, control]) => {
    applyFieldControlState(control, entityType, fieldKey);
  });
}

function applyFieldControlState(control, entityType, fieldKey) {
  if (!(control instanceof HTMLElement)) return;
  const label = control.closest("label");
  if (!(label instanceof HTMLLabelElement)) return;
  const visible = isFieldVisible(entityType, fieldKey);
  const required = isFieldRequired(entityType, fieldKey);
  const helpText = getFieldSchema(entityType, fieldKey)?.helpText || "";
  const textNode = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
  if (!label.dataset.baseLabel) {
    label.dataset.baseLabel = textNode?.textContent?.trim() || label.textContent?.trim() || fieldKey;
  }
  if (textNode) textNode.textContent = `${label.dataset.baseLabel}${required ? " *" : ""}\n`;
  label.hidden = !visible;
  if ("required" in control) control.required = visible && required;
  control.title = helpText;
}

function lookupUserName(userId) {
  return state.users.find((user) => user.id === userId)?.fullName;
}

function lookupVehicleName(vehicleId) {
  return state.masterData.vehicles.find((vehicle) => vehicle.id === vehicleId)?.plateNumber;
}

function lookupTrailerName(trailerId) {
  return state.masterData.trailers.find((trailer) => trailer.id === trailerId)?.plateNumber;
}

function lookupDriverName(driverId) {
  return state.masterData.drivers.find((driver) => driver.id === driverId)?.fullName;
}

function lookupCounterpartyName(counterpartyId) {
  return state.masterData.counterparties.find((item) => item.id === counterpartyId)?.name;
}

function lookupOrderNumber(orderId) {
  return state.orders.find((order) => order.id === orderId)?.number;
}

function lookupLoadPartnerName(partnerId) {
  return state.loads.partners.find((partner) => partner.id === partnerId)?.name;
}

function lookupLoadOfferLabel(offerId) {
  const offer = state.loads.offers.find((item) => item.id === offerId);
  if (!offer) return "";
  return compactText(offer.vehiclePlateNumber, offer.driverName, formatMoney(offer.askAmount, offer.currency));
}

function lookupDocumentTitle(documentId) {
  return state.orderWorkspace.documents.find((item) => item.id === documentId)?.title;
}

function lookupRouteTemplateName(templateId) {
  return state.routeTemplates.find((item) => item.id === templateId)?.name;
}

function lookupEtrnNumber(etrnId) {
  return state.orderWorkspace.etrns.find((item) => item.id === etrnId)?.number;
}

function findEtrnTitle(titleId) {
  return state.orderWorkspace.etrnTitles.find((item) => item.id === titleId);
}

function setBanner(tone, message) {
  ui.banner.hidden = false;
  ui.banner.dataset.tone = tone;
  ui.banner.textContent = message;
}

function populateTimezoneSelects() {
  const options = buildTimezoneOptions();
  syncTimezoneSelect(document.querySelector("#signupTimezone"), defaultTimezone, options);
  syncTimezoneSelect(ui.organizationTimezone, defaultTimezone, options);
}

function syncTimezoneSelect(select, selectedValue = defaultTimezone, options = buildTimezoneOptions()) {
  if (!select) return;
  const knownValues = new Set(options.map((item) => item.value));
  const allOptions = knownValues.has(selectedValue) || !selectedValue
    ? options
    : [...options, { value: selectedValue, label: selectedValue }];
  select.innerHTML = allOptions
    .map((item) => `<option value="${escapeAttribute(item.value)}">${escapeHtml(item.label)}</option>`)
    .join("");
  select.value = selectedValue || defaultTimezone;
}

function buildTimezoneOptions() {
  const options = [{ value: defaultTimezone, label: "UTC+03:00 - Москва" }];
  for (let offsetMinutes = -12 * 60; offsetMinutes <= 14 * 60; offsetMinutes += 60) {
    if (offsetMinutes === 3 * 60) continue;
    const value = formatUtcOffset(offsetMinutes);
    options.push({ value, label: value });
  }
  return options;
}

function formatUtcOffset(offsetMinutes) {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${minutes}`;
}

function setDefaultDateInputs() {
  const now = new Date();
  const plusDay = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const plusThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const plusMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const plusYear = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

  document.querySelector("#orderPlannedStartAt").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#orderPlannedEndAt").value = toDateTimeLocal(plusDay.toISOString());
  ui.planningFrom.value = toDateTimeLocal(now.toISOString());
  ui.planningTo.value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#planningWindowStart").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#planningWindowEnd").value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#fmsMaintenanceStart").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#fmsMaintenanceEnd").value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#fmsServiceStart").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#fmsServiceEnd").value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#fmsReleaseValidUntil").value = toDateTimeLocal(plusMonth.toISOString());
  document.querySelector("#loadOrderAvailableFrom").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#loadOrderAvailableTo").value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#loadOfferAvailableFrom").value = toDateTimeLocal(now.toISOString());
  document.querySelector("#loadOfferAvailableTo").value = toDateTimeLocal(plusDay.toISOString());
  document.querySelector("#reportFrom").value = now.toISOString().slice(0, 10);
  document.querySelector("#reportTo").value = plusThreeDays.toISOString().slice(0, 10);
  document.querySelector("#adminBillingFrom").value = now.toISOString().slice(0, 10);
  document.querySelector("#adminBillingTo").value = plusYear.toISOString().slice(0, 10);
  document.querySelector("#adminBillingDocumentFrom").value = now.toISOString().slice(0, 10);
  document.querySelector("#adminBillingDocumentTo").value = plusMonth.toISOString().slice(0, 10);
}

function canAccessSection(sectionId) {
  if (sectionId === "access") return true;
  if (!state.sessionActive || !state.me) return false;
  const requiredPermissions = sectionAccessRules[sectionId];
  if (!requiredPermissions) return true;
  return requiredPermissions.length === 0 || requiredPermissions.some((permission) => hasPermission(permission));
}

function isSectionVisible(sectionId) {
  if (sectionId === "access") return !state.sessionActive || !state.me;
  return canAccessSection(sectionId);
}

function defaultSectionHash() {
  if (!state.sessionActive || !state.me) return "#access";
  if (canAccessSection("overview")) return "#overview";
  const firstWorkspaceLink = Array.from(document.querySelectorAll(".sidebar-nav a[href^='#']")).find((link) => {
    const sectionId = link.getAttribute("href")?.slice(1) ?? "";
    return sectionId !== "access" && canAccessSection(sectionId);
  });
  return firstWorkspaceLink?.getAttribute("href") ?? "#access";
}

function navigateToWorkspace() {
  window.location.hash = defaultSectionHash();
}

function resolveActiveSectionId() {
  const requestedSectionId = (window.location.hash || "").slice(1);
  if (requestedSectionId && isSectionVisible(requestedSectionId)) return requestedSectionId;
  return defaultSectionHash().slice(1);
}

function syncNavigationVisibility() {
  document.body.classList.toggle("is-auth-screen", !state.sessionActive || !state.me);
  const activeSectionId = resolveActiveSectionId();
  const activeHash = `#${activeSectionId}`;
  const links = Array.from(document.querySelectorAll(".sidebar-nav a[href^='#']"));
  links.forEach((link) => {
    const sectionId = link.getAttribute("href")?.slice(1) ?? "";
    const pageActive = link.getAttribute("href") === activeHash;
    link.hidden = !isSectionVisible(sectionId);
    link.classList.toggle("active", pageActive);
    if (pageActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  document.querySelectorAll(".shell-main > section.panel[id]").forEach((section) => {
    const pageVisible = isSectionVisible(section.id) && section.id === activeSectionId;
    section.hidden = !pageVisible;
    section.setAttribute("aria-hidden", pageVisible ? "false" : "true");
    section.classList.toggle("is-active-page", pageVisible);
  });

  document.querySelectorAll(".utility-bar a[href^='#']").forEach((link) => {
    const href = link.getAttribute("href") ?? "";
    const requiredPermissions = utilityAccessRules[href] ?? [];
    link.hidden = !state.sessionActive || !requiredPermissions.some((permission) => hasPermission(permission));
  });

  syncNavGroups();
  if ((window.location.hash || "") !== activeHash) window.location.hash = activeHash;
}

function syncNavGroups() {
  const groups = Array.from(document.querySelectorAll(".sidebar-nav .nav-group"));
  groups.forEach((group) => {
    let hasVisibleLink = false;
    let next = group.nextElementSibling;
    while (next && !next.classList.contains("nav-group")) {
      if (next.matches?.("a") && !next.hidden) {
        hasVisibleLink = true;
        break;
      }
      next = next.nextElementSibling;
    }
    group.hidden = !hasVisibleLink;
  });
}

function setupNavigation() {
  syncNavigationVisibility();
  window.addEventListener("hashchange", syncNavigationVisibility);
}

function downloadBase64File(filename, contentType, base64) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const blob = new Blob([bytes], { type: contentType });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  scheduleObjectUrlRevoke(url);
}

function downloadTextFile(filename, contentType, content) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  scheduleObjectUrlRevoke(url);
}

function triggerDownload(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function scheduleObjectUrlRevoke(url) {
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Не удалось прочитать файл ${file.name}`));
    reader.onload = () => {
      const result = String(reader.result || "");
      const [, base64 = ""] = result.split(",", 2);
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
}
