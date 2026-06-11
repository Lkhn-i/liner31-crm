export const storageKeys = {
  selectedOrderId: "cargorun.web.selectedOrderId",
  selectedLoadOrderId: "cargorun.web.selectedLoadOrderId",
  sessionHint: "liner31.web.hasSession"
};

export const reportPathMap = {
  orders: "orders",
  plan_fact: "plan-fact",
  drivers: "drivers",
  counterparties: "counterparties",
  logisticians: "logisticians",
  receivables: "receivables"
};

export const monitoringProviderCatalog = [
  {
    code: "wialon",
    label: "Виалон (Wialon)",
    supported: true,
    defaultBaseUrl: "https://hst-api.wialon.com",
    defaultAuthType: "login_password",
    authTypes: ["login_password", "api_token"],
    defaultConnectionName: "Wialon основной"
  },
  { code: "autograph", label: "Автограф (AutoGraph)", supported: false },
  { code: "omnicomm", label: "Омникомм (Omnicomm)", supported: false },
  { code: "gelios", label: "Гелиос (Gelios)", supported: false },
  { code: "fort_monitor", label: "ФортМонитор", supported: false },
  { code: "glonasssoft", label: "ГлонассСофт", supported: false },
  { code: "geostron", label: "Геострон", supported: false },
  { code: "axenta", label: "Акцента (Axenta)", supported: false },
  { code: "gdemoi", label: "Где мои", supported: false },
  { code: "navixy", label: "Навикса (Navixy)", supported: false },
  { code: "scout", label: "Скаут (Scout)", supported: false },
  { code: "pilot", label: "Пилот", supported: false }
];

export const roleCatalog = {
  organization_admin: {
    label: "Руководитель",
    description: "Полный доступ к компании, сотрудникам, настройкам и отчетам."
  },
  executive: {
    label: "Executive",
    description: "Управленческая панель с отчетами, маржой, SLA и исключениями без администрирования платформы."
  },
  director: {
    label: "Директор",
    description: "Контроль бизнеса, финансовых показателей, исполнения и загрузки ресурсов без настроек платформы."
  },
  executive_director: {
    label: "Executive / Director",
    description: "Управленческий workspace для маржи, дебиторки, SLA, парка и проблемных очередей."
  },
  senior_logistician: {
    label: "Старший логист",
    description: "Операционный контроль, планирование, заявки, транспорт и просмотр сотрудников."
  },
  logistician: {
    label: "Логист",
    description: "Заявки, маршруты, мониторинг, документы и рабочие коммуникации."
  },
  manager: {
    label: "Менеджер",
    description: "Клиенты, заявки, отчеты и создание обычных сотрудников без администраторских прав."
  },
  accountant: {
    label: "Бухгалтер",
    description: "Финансы, документы, счета, оплаты и отчетность."
  },
  accounting_assistant: {
    label: "Помощник бухгалтера",
    description: "Первичная подготовка документов и сверка финансовых строк без финального закрытия."
  },
  finance_assistant: {
    label: "Финансовый ассистент",
    description: "Первичная бухгалтерия, проверка счетов и подготовка выгрузок в режиме ограниченных действий."
  },
  mechanic: {
    label: "Механик",
    description: "Готовность транспорта, сервисные работы, осмотры, ремонты и выпуск."
  },
  fleet_mechanic: {
    label: "Механик автопарка",
    description: "Рабочий контур автопарка, readiness, сервисные документы и технические блокировки."
  },
  driver: {
    label: "Водитель",
    description: "Назначенные рейсы, маршрут, статусы выполнения и документы."
  },
  support: {
    label: "Поддержка",
    description: "Помощь пользователям, журнал событий и диагностика обращений."
  },
  integration_user: {
    label: "Служебный доступ",
    description: "Ограниченный доступ для обмена данными с внешними системами."
  },
  system_admin: {
    label: "Администратор системы",
    description: "Техническое обслуживание всей платформы."
  }
};

export const displayLabels = {
  active: "Активно",
  archived: "Архив",
  approved: "Согласовано",
  assigned: "Назначено",
  accepted: "Принято",
  available: "Доступно",
  available_until: "Доступно до",
  at_risk: "Есть риск",
  blocked: "Заблокировано",
  browser: "Браузер",
  busy: "Занято",
  cancelled: "Отменено",
  car: "Легковая",
  carrier: "Перевозчик",
  carrier_selected: "Перевозчик выбран",
  connected: "Подключено",
  consignee: "Грузополучатель",
  contract_request: "Заявка-договор",
  completed: "Завершено",
  converted: "Перенесено",
  created: "Создано",
  customer: "Заказчик",
  degraded: "Есть проблемы",
  diagnostic: "Диагностика",
  delivered: "Доставлено",
  diadoc: "Диадок",
  disabled: "Отключено",
  draft: "Черновик",
  email: "Почта",
  enabled: "Включено",
  early_access: "Ранний доступ",
  enterprise: "Корпоративный",
  error: "Ошибка",
  expired: "Истекло",
  failed: "Ошибка",
  fixed: "Фиксированная",
  forecast_delay: "Риск опоздания",
  free: "Свободно",
  grace: "Льготный период",
  hidden: "Скрыто",
  in_progress: "В работе",
  in_service: "В сервисе",
  in_transit: "В пути",
  in_work: "В работе",
  inactive: "Неактивно",
  kpi_digest: "KPI-дайджест",
  late: "Опаздывает",
  line: "Линия",
  long_stop: "Долгая стоянка",
  maintenance: "Плановое ТО",
  manual: "Вручную",
  manual_release: "Ручное решение",
  mechanic: "Механик",
  missing_data: "Нет данных",
  missing_coordinates: "Нет координат",
  mobile: "Мобильное",
  new: "Новое",
  not_configured: "Не настроено",
  offline: "Офлайн",
  on_time: "По графику",
  open: "Открыто",
  order: "Заявка",
  organization_admin: "Руководитель",
  executive: "Executive",
  director: "Директор",
  executive_director: "Executive / Director",
  accounting_assistant: "Помощник бухгалтера",
  finance_assistant: "Финансовый ассистент",
  fleet_mechanic: "Механик автопарка",
  optional: "Необязательно",
  overdue: "Просрочено",
  overdue_point: "Просрочена точка",
  other: "Другое",
  paid: "Оплачено",
  partial_success: "Частично выполнено",
  pending: "Ожидает",
  planned: "Запланировано",
  post_service: "После сервиса",
  pre_trip: "Перед рейсом",
  pro: "Профи",
  push: "Всплывающее уведомление",
  quality_check: "Проверка готовности",
  queued: "В очереди",
  read: "Прочитано",
  ready: "Готово",
  rejected: "Отклонено",
  required: "Обязательно",
  released: "Освобождено",
  repair: "Ремонт",
  report_job: "Отчетная задача",
  resolved: "Решено",
  route_deviation: "Отклонение от маршрута",
  safety: "Безопасность",
  school: "Базовый",
  senior_logistician: "Старший логист",
  searching_transport: "Поиск транспорта",
  selected: "Выбрано",
  sent: "Отправлено",
  sent_stub: "Тестовая отправка",
  service_window: "Сервисное окно",
  service_window_completed: "Сервисное окно завершено",
  shift_handover_completed: "Передача смены завершена",
  shipper: "Грузоотправитель",
  signed: "Подписано",
  success: "Успешно",
  supplier: "Поставщик",
  system_admin: "Администратор системы",
  suspended: "Приостановлена",
  suppressed_quiet_hours: "Тихие часы",
  tracking: "Мониторинг",
  titles_prepared: "Титулы готовы",
  standard: "Рабочий режим",
  trial: "Активно",
  trialing: "Активно",
  truck: "Тягач",
  unknown: "Неизвестно",
  logistician: "Логист",
  manager: "Менеджер",
  accountant: "Бухгалтер",
  driver: "Водитель",
  support: "Поддержка",
  integration_user: "Служебный доступ",
  van: "Фургон",
  vehicle: "Машина",
  warning: "Внимание",
  waybill: "Путевой лист",
  weekly_summary: "Еженедельная сводка",
  wash: "Мойка",
  visible: "Видимо",
  winner: "Победитель",
  workspace: "Рабочая область",
  withdrawn: "Отозвано"
};

export function createRegistryConfigs({ escapeHtml, compactText, renderStatusBadge, statusTone }) {
  return {
    vehicles: {
      title: "Тягачи",
      subtitle: "Тягачи, колонны и базовая вместимость.",
      editable: true,
      fields: [
        { key: "plateNumber", label: "Госномер", required: true },
        { key: "brand", label: "Марка" },
        { key: "model", label: "Модель" },
        { key: "vehicleType", label: "Тип", placeholder: "truck" },
        { key: "capacityKg", label: "Грузоподъемность, кг", type: "number" },
        { key: "volumeM3", label: "Объем, м3", type: "number" }
      ],
      columns: [
        { label: "Госномер", render: (item) => escapeHtml(item.plateNumber || "—") },
        { label: "Модель", render: (item) => escapeHtml(compactText(item.brand, item.model)) },
        { label: "Тип", render: (item) => renderStatusBadge(item.vehicleType || "truck", "info") },
        { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
      ]
    },
    trailers: {
      title: "Прицепы",
      subtitle: "Реестр прицепов для назначения в рейс.",
      editable: true,
      fields: [
        { key: "plateNumber", label: "Госномер", required: true },
        { key: "trailerType", label: "Тип прицепа", suggestionSource: "trailerTypes" },
        { key: "capacityKg", label: "Грузоподъемность, кг", type: "number" },
        { key: "volumeM3", label: "Объем, м3", type: "number" }
      ],
      columns: [
        { label: "Госномер", render: (item) => escapeHtml(item.plateNumber || "—") },
        { label: "Тип", render: (item) => escapeHtml(item.trailerType || "—") },
        { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
      ]
    },
    drivers: {
      title: "Водители",
      subtitle: "Водители и проверка готовности к назначению.",
      editable: true,
      fields: [
        { key: "fullName", label: "ФИО", required: true },
        { key: "phone", label: "Телефон" },
        { key: "licenseNumber", label: "Номер прав" }
      ],
      columns: [
        { label: "ФИО", render: (item) => escapeHtml(item.fullName || "—") },
        { label: "Телефон", render: (item) => escapeHtml(item.phone || "—") },
        { label: "Права", render: (item) => escapeHtml(item.licenseNumber || "—") },
        { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
      ]
    },
    counterparties: {
      title: "Контрагенты",
      subtitle: "Заказчики, грузоотправители, получатели и поставщики.",
      editable: true,
      fields: [
        { key: "name", label: "Название", required: true },
        { key: "type", label: "Тип", type: "select", options: ["customer", "shipper", "consignee", "carrier", "supplier"] },
        { key: "inn", label: "ИНН" },
        { key: "kpp", label: "КПП" },
        { key: "contactName", label: "Контакт" },
        { key: "contactPhone", label: "Телефон контакта" }
      ],
      columns: [
        { label: "Название", render: (item) => escapeHtml(item.name || "—") },
        { label: "Тип", render: (item) => renderStatusBadge(item.type, "info") },
        { label: "ИНН/КПП", render: (item) => escapeHtml(compactText(item.inn, item.kpp)) },
        { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
      ]
    },
    addresses: {
      title: "Адреса",
      subtitle: "Нормализованные адреса и качество геокодинга.",
      editable: false,
      fields: [
        { key: "originalText", label: "Исходный адрес", required: true },
        { key: "normalizedText", label: "Нормализованный адрес", required: true }
      ],
      columns: [
        { label: "Исходный", render: (item) => escapeHtml(item.originalText || "—") },
        { label: "Нормализованный", render: (item) => escapeHtml(item.normalizedText || "—") },
        { label: "Источник", render: (item) => renderStatusBadge(item.source || "manual", "info") },
        { label: "Статус", render: (item) => renderStatusBadge(item.status, statusTone(item.status)) }
      ]
    }
  };
}
