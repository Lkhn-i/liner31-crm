# Liner31 CRM: task tree

## Root goal

Собрать полноценную CRM/TMS платформу для транспортной компании: единый сервер компании является источником истины, web/macOS/Windows/mobile работают через один API, а роли логиста, старшего логиста, бухгалтера, помощника бухгалтера, администратора, водителя, механика, менеджера и руководителя закрывают реальные рабочие процессы компании.

## Current state and main gap

Проект уже имеет широкий runtime-каркас: API, worker, web, mobile, desktop, LAN/local-server kit, PostgreSQL/Redis/MinIO контур, TMS orders, master-data, documents, finance, reports, integrations и support-модули. Главный разрыв с vision сейчас не в количестве модулей, а в зрелости: роли не совпадают с целевой моделью, часть данных еще живет в snapshot/in-memory/file paths, заявка не стала единым центром всех процессов, база перевозчиков неполная, документы и интеграции требуют production-grade поведения.

## P0. Roles, RBAC and first launch

- [x] Добавить first-class роль `executive/director` для руководителя компании.
- [x] Добавить first-class роль `accounting_assistant` для помощника бухгалтера.
- [x] Добавить first-class роль `mechanic` для механика.
- [x] Развести `organization_admin` и `executive/director`: админ управляет платформой, руководитель управляет бизнесом.
- [x] Обновить shared role contracts и default permissions под целевой состав ролей.
- [x] Обновить server-side RBAC checks для новых ролей и запрещенных действий.
- [x] Обновить navigation visibility в web/mobile/desktop под новые роли.
- [x] Добавить тесты на permission matrix для всех целевых ролей.
- [x] Обновить документацию по ролям, правам и ограничениям.
- [x] Сделать first-run flow создания организации после установки или подключения сервера.
- [x] Сделать создание первого административного аккаунта без ручных правок БД.
- [x] Добавить user provisioning: логины, временные пароли, приглашения, сброс пароля, блокировка.
- [x] Добавить управление сессиями и устройствами сотрудников на сервере.
- [x] Скрыть IP, порты и технические параметры сервера от обычных пользователей.
- [x] Сделать admin-managed server profile или rollout config для desktop/web/mobile клиентов.
- [x] Добавить audit events для создания пользователей, смены ролей, сброса пароля, invite/revoke и login/device событий.
- [x] Добавить support-access модель с reason, сроком действия и audit trail.

## P0. Server as source of truth

- [x] Зафиксировать список критичных серверных сущностей: организации, пользователи, роли, сессии, справочники, заявки, назначения, документы, платежи, execution facts, integration logs.
- [x] Убрать snapshot bridge как основной runtime path для критичных бизнес-сущностей.
- [x] Перевести организации, пользователей, роли и сессии на durable server repositories.
- [x] Перевести заявки, рейсы, назначения и статусы исполнения на durable server repositories.
- [x] Перевести перевозчиков, клиентов, водителей, автомобили, прицепы и адреса на durable server repositories.
- [x] Перевести document metadata и document payload links на durable server repositories.
- [x] Перевести счета, акты, платежные статусы, дебиторку и финансовые связи на durable server repositories.
- [x] Перевести tracking state, incidents и operational events на server-owned storage.
- [x] Оставить snapshot/file/in-memory режимы только как явно помеченный dev/demo compatibility layer.
- [x] Проверить restart API/worker без потери пользователей, заявок, документов, оплат и справочников.
- [x] Проверить backup/restore компании вместе с бизнес-данными и документами.
- [x] Добавить диагностику, которая показывает, какие домены repository-backed, а какие еще временные.
- [x] Зафиксировать правило: все бизнес-мутации проходят через API, а не через прямой доступ клиента к БД/файлам.
- [x] Зафиксировать правило: desktop/web/mobile cache не является каноническим состоянием компании.

## P0. Company server rollout and first-day onboarding

- [x] Описать штатный lifecycle сервера компании: установка, первый запуск, обновление, backup, restore, диагностика, перенос.
- [x] Сделать server readiness check для PostgreSQL, Redis, MinIO/object storage, API, worker и web/mobile/desktop endpoints.
- [x] Сделать понятный admin screen для состояния сервера, версий, storage, очередей и интеграций.
- [x] Добавить upgrade path для схемы данных и runtime-конфигурации.
- [x] Добавить rollback или recovery procedure после неудачного обновления.
- [x] Добавить restore drill после установки, чтобы проверить восстановление организации, заявок, документов и пользователей.
- [x] Сделать first-day onboarding: минимальные справочники -> первая заявка -> первый документ -> простая финансовая картина.
- [x] Добавить checklist первичной настройки организации: юридические лица, сотрудники, транспорт, водители, клиенты, перевозчики, шаблоны документов.
- [x] Добавить стартовый demo/sample dataset только как обучающий режим, не смешивая его с реальной компанией.
- [x] Добавить понятные ошибки подключения для web/desktop/mobile, если сервер недоступен.

## P0. Integration bootstrap minimum

- [x] Зафиксировать минимальный integration contract для import/export заявок, справочников, статусов и финансовых данных.
- [x] Добавить `integration_user` provisioning для технических API-only пользователей.
- [x] Добавить idempotency keys для входящих интеграционных мутаций.
- [x] Добавить audit для всех import/export и webhook-like событий.
- [x] Добавить Excel import/export как первый управляемый путь загрузки заявок и справочников.
- [x] Добавить минимальный 1С/ERP exchange contract, даже если первый provider работает в ограниченном режиме.
- [x] Добавить минимальный maps/geocoding/routing provider path для расчета маршрута в заявке.
- [x] Добавить минимальный tracking source: mobile coordinates или первый telematics provider.
- [x] Добавить минимальный email/push delivery path для уведомлений по заявке и задачам.
- [x] Добавить operator-visible integration logs, retries и ошибки без ручного чтения raw runtime logs.

## P0. Order as central CRM/TMS object

- [x] Расширить карточку заявки полями: номер, источник, клиент, грузовладелец, перевозчик или привлеченный партнер.
- [x] Добавить в карточку заявки ответственного логиста и менеджера.
- [x] Добавить точки маршрута: загрузка, выгрузка, промежуточные, таможня, граница.
- [x] Добавить груз, требования, временные окна, цену, НДС/без НДС и условия оплаты.
- [x] Добавить назначение автомобиля, прицепа, водителя и readiness ограничения.
- [x] Добавить маршрут, расстояние, плановое время, ETA и фактический трек.
- [x] Добавить документы, фото, ЭДО/ЭТрН, оригиналы и статусы комплектности.
- [x] Добавить расходы, счета, акты, оплаты, дебиторку и маржинальность.
- [x] Добавить чат, комментарии, задачи, историю изменений и audit в карточку заявки.
- [x] Поддержать ручное создание заявки логистом.
- [x] Поддержать импорт заявки из 1С/ERP.
- [x] Поддержать импорт заявки из Excel/API.
- [x] Поддержать создание заявки из marketplace/loads/forwarding.
- [x] Поддержать копирование существующей заявки.
- [x] Поддержать предварительный запрос от клиента или менеджера.
- [x] Зафиксировать lifecycle: request -> order -> planning -> dispatch -> execution -> documents -> cash -> close.
- [x] Добавить server-side status guards, чтобы заявка не проходила дальше без обязательных условий.
- [x] Записывать каждое изменение заявки: кто, что, когда, откуда и почему изменил.
- [x] Сделать end-to-end сценарий `заявка -> рейс -> документы -> оплата`.

## P0. Documents on server

- [x] Реализовать единый binary upload path через API и серверное хранилище.
- [x] Реализовать единый binary download path через API с проверкой прав.
- [x] Хранить document metadata на сервере.
- [x] Хранить document payload на сервере или в server-owned object storage.
- [x] Привязать документы к организации, заявке, контрагенту, ТС, платежу или сервисному событию.
- [x] Хранить uploader, версию, статус, дату, source и checksum документа.
- [x] Запретить workstation-owned документы как источник истины.
- [x] Разрешить клиентский cache только как вторичную read-only копию.
- [x] Добавить server-side права на просмотр, загрузку, замену, отправку и удаление документов.
- [x] Добавить audit событий upload/download/replace/send/delete.
- [x] Добавить retention и immutability rules для закрытых рейсов и legal documents.
- [x] Добавить document completeness model для рейса.
- [x] Добавить генерацию документов из шаблонов на сервере.
- [x] Добавить связь документов с финансовым закрытием и бухгалтерией.
- [x] Добавить обработку ошибок ЭДО, подписи и доставки оригиналов как рабочих задач.

## P0. Unified reference data and carrier database

- [x] Сделать единую карточку клиента, грузовладельца, перевозчика, партнера и контрагента.
- [x] Добавить в карточку ИНН, КПП, контакты, адреса, реквизиты, договоренности, тарифы и документы.
- [x] Добавить типы контрагентов и возможность одной карточке иметь несколько ролей.
- [x] Добавить поиск по названию, ИНН, телефону, email и external ID.
- [x] Добавить нормализацию названий и реквизитов.
- [x] Добавить dedupe detection по ИНН/КПП/телефону/email/external ID.
- [x] Добавить merge flow для дублей с сохранением истории и связей.
- [x] Добавить archive вместо физического удаления для ключевых справочников.
- [x] Добавить verification status перевозчика и контрагента.
- [x] Добавить историю изменений карточки.
- [x] Связать карточку перевозчика с заявками, документами, оплатами, инцидентами и качеством исполнения.
- [x] Добавить carrier quality score и причины блокировки перевозчика.
- [x] Добавить правила исправления ошибочно заведенных карточек.
- [x] Проверить, что import/export не создает неконтролируемые дубли.
- [x] Объединить `master-data counterparties` и `loads partners` через явную модель, не ломая границы `loads` и `tms`.

## P0. Core workflow regression

- [x] Добавить regression сценарий `Request to Order`.
- [x] Добавить regression сценарий `Plan to Dispatch`.
- [x] Добавить regression сценарий `Dispatch to Execute`.
- [x] Добавить regression сценарий `Execute to Documents`.
- [x] Добавить regression сценарий `Documents to Cash`.
- [x] Добавить regression сценарий `Fleet to Availability`.
- [x] Добавить regression сценарий `Issue to Resolution`.
- [x] Проверять в regression pack роли и forbidden actions.
- [x] Проверять в regression pack document access и document server storage.
- [x] Проверять в regression pack restart API/worker.
- [x] Проверять в regression pack backup/restore.
- [x] Проверять в regression pack multi-client consistency.
- [x] Проверять деградацию web/desktop при недоступности сервера.
- [x] Проверять mobile offline/retry только для разрешенных driver actions.
- [x] Починить локальный Node/runtime toolchain, если проверки блокируются системными библиотеками.

## P1. Role-specific workspaces

- [ ] Сделать web workspace для `organization_admin`.
- [ ] Сделать web workspace для `executive/director`.
- [ ] Сделать web workspace для `manager`.
- [ ] Сделать web workspace для `logistician`.
- [ ] Сделать web workspace для `senior_logistician`.
- [ ] Сделать web workspace для `accountant`.
- [ ] Сделать web workspace для `accounting_assistant`.
- [ ] Сделать web workspace для `mechanic`.
- [ ] Сделать web workspace для `support`.
- [ ] Убрать зависимость ключевых пользовательских workflows от raw JSON/API log панелей.
- [ ] Добавить role-specific dashboards, default filters и task queues.
- [ ] Добавить empty/loading/error states для основных ролевых экранов.
- [ ] Проверить, что UI только прячет действия, а финальное решение о доступе принимает сервер.

## P1. CRM and commercial office

- [ ] Сделать рабочий контур менеджера по клиентам, перевозчикам и коммерческим договоренностям.
- [ ] Добавить pre-order/client request entity для входящего запроса до полноценной заявки.
- [ ] Добавить историю взаимодействий с клиентом, грузовладельцем, перевозчиком и партнером.
- [ ] Добавить договоренности, тарифы, условия оплаты и специальные требования в CRM-карточки.
- [ ] Добавить claims/complaints по клиентам, перевозчикам и рейсам.
- [ ] Связать manager workflow с созданием заявки и контролем проблемных рейсов.
- [ ] Добавить коммерческие отчеты по клиентам, направлениям, перевозчикам, менеджерам и маржинальности.
- [ ] Проверить, что manager не получает platform-admin права по умолчанию.

## P1. Admin platform productization

- [ ] Довести управление модулями организации до рабочей admin-поверхности.
- [ ] Довести entitlements и feature flags до понятной модели включения функций.
- [ ] Добавить dynamic/custom fields там, где бизнесу нужны настраиваемые поля без изменения кода.
- [ ] Добавить service users для интеграций с ограниченными правами и audit.
- [ ] Добавить настройки шаблонов документов, справочников, ролей и notification rules в admin workspace.
- [ ] Добавить billing/license/module visibility, если продукт будет поставляться разным организациям с разным набором модулей.
- [ ] Добавить admin audit dashboard по изменениям настроек, модулей, ролей и интеграций.
- [ ] Проверить, что admin-platform не смешивается с ежедневной работой логиста или руководителя.

## P1. Finance and accounting office

- [ ] Добавить полный lifecycle закрытия: документы -> счет -> акт -> оплата -> дебиторка -> закрытие.
- [ ] Развести права бухгалтера и помощника бухгалтера.
- [ ] Разрешить помощнику бухгалтера готовить первичные документы и черновики без финального закрытия.
- [ ] Разрешить бухгалтеру проводить финальные финансовые действия.
- [ ] Добавить проверку комплектности документов перед финансовым закрытием.
- [ ] Добавить статусы счетов, актов, оплат и задолженности.
- [ ] Добавить receivables view и просрочки оплат.
- [ ] Добавить выгрузку или синхронизацию с 1С/учетной системой.
- [ ] Добавить финансовые отчеты по заявкам, клиентам, перевозчикам и направлениям.
- [ ] Добавить audit для финансовых действий и корректировок.

## P1. Mechanic, FMS and readiness

- [ ] Сделать рабочий список задач механика.
- [ ] Добавить заявки водителя на неисправности.
- [ ] Добавить сервисные работы, ТО, осмотры, ремонты и пересменки.
- [ ] Добавить фото, акты, сервисные документы и комментарии по ремонту.
- [ ] Добавить readiness status для автомобиля, прицепа и сцепки.
- [ ] Блокировать назначение неисправного транспорта без разрешенного server-side override.
- [ ] Связать readiness с planning board и карточкой заявки.
- [ ] Добавить историю эксплуатации и простоев.
- [ ] Добавить отчеты по парку, ремонтам, простоям и готовности.
- [ ] Добавить интеграционные точки для fleet service systems.

## P1. Planning, dispatch and execution control

- [ ] Довести planning board до рабочей поверхности диспетчеризации.
- [ ] Добавить проверку доступности транспорта, водителя и прицепа перед назначением.
- [ ] Добавить conflict detection для назначений.
- [ ] Добавить senior-logist override flow с причиной и audit.
- [ ] Добавить revision history планирования.
- [ ] Добавить handover между логистами или сменами.
- [ ] Добавить SLA и incident control по рейсам.
- [ ] Добавить контроль отсутствия координат, документов и статусов.
- [ ] Связать dispatch decisions с ETA, tracking, readiness и документами.
- [ ] Добавить операционные отчеты по логистам, загрузке и проблемным рейсам.

## P1. Integrations phase 1

- [ ] Подключить production-ready обмен с 1С/ERP для заявок, справочников, статусов и финансовых данных.
- [ ] Подключить Excel import/export для заявок и справочников.
- [ ] Подключить карты, геокодинг, маршрутизацию, ETA и расчет расстояний.
- [ ] Подключить первый GPS/ГЛОНАСС или EGTS path.
- [ ] Подключить mobile coordinates как fallback tracking source.
- [ ] Подключить первую топливную систему или fuel card provider.
- [ ] Подключить email delivery как реальный provider, а не stub.
- [ ] Подключить push delivery для mobile.
- [ ] Добавить secrets management для integration credentials.
- [ ] Добавить retries, polling, idempotency, replay и dead-letter для интеграций.
- [ ] Добавить operator monitoring интеграционных ошибок.
- [ ] Оставить stub/sandbox providers только как demo/test режимы.

## P1. Public API and webhook minimum

- [ ] Опубликовать минимальный API для создания, обновления и чтения заявок.
- [ ] Опубликовать минимальный API для статусов рейса и исполнения.
- [ ] Опубликовать минимальный API для справочников клиентов, перевозчиков, водителей и транспорта.
- [ ] Добавить webhook/event model для статусов заявки, документов, оплат и интеграционных ошибок.
- [ ] Добавить retries и delivery logs для webhooks.
- [ ] Добавить idempotency и dedupe для внешних API-запросов.
- [ ] Добавить scoped tokens или service credentials для external systems.
- [ ] Добавить API examples для интеграторов без чтения внутренних runtime-модулей.

## P1. Desktop clients

- [ ] Довести macOS desktop client до rollout-ready состояния.
- [ ] Довести Windows desktop client до rollout-ready состояния.
- [ ] Добавить secure token storage в desktop client.
- [ ] Добавить server config distribution через админа или rollout package.
- [ ] Добавить diagnostics screen для desktop.
- [ ] Добавить support export для логов и состояния клиента.
- [ ] Добавить update feed и процедуру обновления.
- [ ] Добавить документацию установки desktop для администратора.
- [ ] Проверить, что desktop не содержит отдельной бизнес-логики и не владеет документами.
- [ ] Проверить read-only offline cache как cache, а не локальную базу компании.

## P1. Mobile field tools

- [ ] Довести mobile driver client до самостоятельного рабочего контура.
- [ ] Дать водителю назначенные рейсы, маршрут, точки, контакты, инструкции и документы.
- [ ] Добавить разрешенные статусы водителя: выехал, прибыл, загрузился, в пути, выгрузился, завершил.
- [ ] Добавить отправку координат водителя.
- [ ] Добавить загрузку фото документов и evidence с mobile.
- [ ] Добавить чат водителя с логистом.
- [ ] Добавить создание заявки механику из mobile.
- [ ] Добавить offline/retry queue для статусов, координат и фото.
- [ ] Добавить idempotency для mobile retry, чтобы не плодить дубли.
- [ ] Сделать mobile logist surface для инцидентов, статусов и задач.
- [ ] Сделать mobile manager/executive surface для KPI, рисков и проблемных рейсов.
- [ ] Проверить, что mobile действия проходят server-side RBAC и audit.

## P2. Executive analytics and reports

- [ ] Собрать dashboard руководителя по выручке, марже и дебиторке.
- [ ] Добавить KPI по проблемным рейсам, опозданиям, отсутствию документов и неоплатам.
- [ ] Добавить аналитику по логистам, водителям, менеджерам и механикам.
- [ ] Добавить аналитику по автопарку, загрузке, простоям и readiness.
- [ ] Добавить аналитику по направлениям, клиентам, перевозчикам и качеству сервиса.
- [ ] Добавить drill-down от KPI до заявок, клиентов, рейсов, инцидентов и контрагентов.
- [ ] Добавить daily/weekly digests для руководителя.
- [ ] Проверить, что руководитель не получает системные настройки администратора по умолчанию.

## P2. EDI, ETRN and legal documents

- [ ] Подключить production Диадок или выбранный ЭДО provider.
- [ ] Подключить Астрал/ЭПД или выбранный legal provider path.
- [ ] Подключить ЭТрН flow.
- [ ] Подключить сертификаты и подпись через выбранный provider path.
- [ ] Добавить polling статусов legal documents.
- [ ] Добавить переотправку и replay legal document jobs.
- [ ] Добавить tracking бумажных оригиналов через Почту России/СДЭК или выбранный provider.
- [ ] Добавить WORM/retention для закрытых legal documents.
- [ ] Показывать ошибки ЭДО бухгалтерии и администратору как рабочие задачи.

## P2. Loads, auctions and forwarding

- [ ] Довести `loads` до контура привлеченного транспорта.
- [ ] Добавить onboarding партнера или перевозчика.
- [ ] Добавить публикацию заказа во внешнюю или внутреннюю витрину.
- [ ] Добавить отклики перевозчиков.
- [ ] Добавить auction/shortlist process.
- [ ] Добавить выбор победителя с audit.
- [ ] Добавить conversion из load/auction в TMS заявку.
- [ ] Связать partner quality history с будущими назначениями.
- [ ] Подготовить интеграцию с ATI.SU или выбранным marketplace provider.
- [ ] Сохранить границы между `loads/forwarding` и внутренним `tms` lifecycle.

## P2. Routing, tracking and fuel economics

- [ ] Улучшить geocoding quality и address normalization.
- [ ] Добавить ограничения маршрута, платные дороги и route cost signals.
- [ ] Улучшить ETA quality и plan/fact tracking.
- [ ] Добавить geofences и контроль отклонений.
- [ ] Добавить fuel plan/fact.
- [ ] Добавить топливные карты, лимиты, цены и фактические заправки.
- [ ] Добавить данные датчиков топлива там, где доступен provider.
- [ ] Связать route/fuel economics с маржой заявки.
- [ ] Поднимать отклонения по маршруту, ETA и топливу как actionable incidents.

## P2. Security, support and observability

- [ ] Усилить session/device governance.
- [ ] Добавить secret rotation policy.
- [ ] Добавить logs/metrics retention policy.
- [ ] Добавить admin action control и audit.
- [ ] Добавить backup drill и restore drill как регулярный проверяемый процесс.
- [ ] Добавить operational alerts по API, worker, queue, integrations и storage.
- [ ] Добавить support diagnostics без раскрытия лишних данных.
- [ ] Проверить, что support-доступ ограничен временем, причиной и областью.
- [ ] Проверить, что секреты и токены не живут как demo-only поведение.

## P2. Typed API, SDK and browser E2E

- [ ] Формализовать публичный API contract.
- [ ] Добавить typed client SDK или OpenAPI-style генерацию.
- [ ] Перевести web на единый typed API layer.
- [ ] Перевести desktop на единый typed API layer.
- [ ] Перевести mobile на единый typed API layer.
- [ ] Добавить contract tests для критичных endpoints.
- [ ] Добавить browser E2E для login и role navigation.
- [ ] Добавить browser E2E для заявки, документов, справочников и финансов.
- [ ] Добавить browser E2E для desktop/web server unavailable states.
- [ ] Обновлять API docs вместе с изменением контрактов.

## P3. Automation and rule engine

- [ ] Добавить configurable reminders по документам, оплатам, рейсам и ТО.
- [ ] Добавить configurable escalations по инцидентам, SLA и просрочкам.
- [ ] Добавить daily digests для руководителя и старшего логиста.
- [ ] Добавить task rules для бухгалтерии, логистов, механика и support.
- [ ] Добавить assistant-style summaries по заявке, рейсу, клиенту и перевозчику.
- [ ] Проверить, что automation tenant-scoped и audit-friendly.
- [ ] Проверить, что automation не создает второй источник истины.

## P3. External API and ecosystem

- [ ] Расширить public API после минимального P1-контракта.
- [ ] Добавить partner onboarding для внешних интеграторов.
- [ ] Добавить SDK для публичного API.
- [ ] Добавить versioning и deprecation policy.
- [ ] Добавить public API diagnostics для support.

## P3. Frontend platform modernization

- [ ] Решить, нужен ли переход web на компонентный frontend stack.
- [ ] Выделить shared UI components для форм, таблиц, фильтров, статусов и модалок.
- [ ] Выделить role workspace subtrees.
- [ ] Добавить единые loading, empty и error states.
- [ ] Добавить accessibility checks для ключевых экранов.
- [ ] Добавить visual regression checks для desktop/mobile размеров.
- [ ] Провести миграцию постепенно, без заморозки продуктовой разработки.

## Suggested implementation order

1. P0: роли, RBAC, первый запуск и server source of truth.
2. P0: company server rollout, first-day onboarding и минимальный integration bootstrap.
3. P0: заявка как центральный объект, документы на сервере и единая база перевозчиков.
4. P0: end-to-end regression по core workflows.
5. P1: ролевые web workspaces, CRM/commercial office, admin-platform, finance/accounting, mechanic/FMS и planning/dispatch.
6. P1: реальные интеграции первой очереди, public API minimum, desktop rollout и mobile field tools.
7. P2: executive analytics, EDI/ETRN, loads/forwarding, routing/fuel, security и typed API.
8. P3: automation, external ecosystem и frontend modernization.
