# Дорожная карта довнедрения по коду и Research

Дата: 2026-05-12  
Основание:

- `assignment/CARGORUN_DEVELOPMENT_TZ.md`
- `assignment/stages/*`
- `code/*`
- `research/*`
- `research/real_access/*`

## Цель документа

Зафиксировать не абстрактное ТЗ, а практический порядок довнедрения платформы с учетом трех источников истины:

1. что уже реально реализовано в `code`;
2. что уже подтверждено исследованием в `research`;
3. что еще нужно добавить, чтобы платформа стала хорошо работающим продуктом, а не набором сильных API-модулей и demo-shell.

## 1. Текущее состояние проекта

### 1.1. Что уже сильное

По факту проект уже не является пустым каркасом. В backend есть широкое доменное покрытие:

- `core`
- `master-data`
- `tms`
- `routing`
- `tracking`
- `execution-control`
- `planning`
- `start`
- `fuel`
- `mobile-driver`
- `documents`
- `finance`
- `reports`
- `integrations`

Это подтверждается:

- модульной картой `code/apps/api/src/index.md`;
- композицией router в `code/apps/api/src/routes.ts`;
- миграциями `code/db/migrations/0001..0020`;
- тестами `code/apps/api/test/*.test.ts`.

Проверка состояния:

- `npm test` проходит полностью: `121/121`.

### 1.2. Что уже реализовано, но пока не доведено до product-grade

Главные ограничения текущего состояния:

1. Runtime остается transition runtime: локальные file-backed stores, snapshot state и file object storage еще не заменяют PostgreSQL/Redis/S3.
2. Worker выделен только для report jobs; notification/document/integration background topology еще не productized.
3. Web уже закрывает основной операторский контур, но еще нет отдельных persona-кабинетов, platform settings layer и полноценного E2E regression pack.
4. Mobile покрывает только driver-ветку.
5. Часть внешних интеграций и document flows пока sandbox/stub.
6. Отсутствуют несколько больших продуктовых bounded contexts из research:
   - `loads / auctions / forwarding`;
   - `fleet maintenance / exploitation / FMS`;
   - `admin / billing / support` как полноценный subtree;
   - `mobile logist` и `mobile manager`;
   - `dynamic fields`, `feature modules`, `task rules`, `organization ratings`, `assistant`.

### 1.3. Ключевой разрыв

Главный разрыв проекта сейчас не в том, что "не хватает еще одного endpoint".

Главный разрыв такой:

- backend-домены уже широкие;
- local runtime и web-кабинет уже достаточны для сквозных учебных сценариев;
- platform-layer, communications и missing business subtrees еще не доведены;
- часть важных бизнес-контуров из research вообще не начата как отдельные subtree.

Из этого следует правило порядка:

> после доведения runtime и web-кабинета нужно сначала закрывать platform-layer и коммуникации, и только потом безопасно расширять платформу новыми большими модулями.

## 2. Дерево оставшейся работы

```text
Make Platform Work Well
├── A. Runtime foundation hardening
│   ├── Postgres persistence
│   ├── Redis/queue worker
│   ├── object storage and file pipeline
│   ├── real sessions/secrets/config
│   └── observability and background execution
├── B. Productize existing TMS vertical slice
│   ├── real web cabinet for current domains
│   ├── usable registries/cards/forms
│   ├── binary upload flows
│   └── end-to-end operator workflows
├── C. Platform control layer
│   ├── notifications/chats/assistant
│   ├── task rules
│   ├── org settings and access management
│   ├── feature modules and entitlements
│   ├── dynamic field schema
│   └── platform billing/support
└── D. Missing business subtrees
    ├── mobile logist / manager
    ├── loads / auctions / forwarding
    ├── FMS / exploitation
    ├── real external integrations
    └── advanced analytics/support quality
```

## 3. Рекомендуемые следующие этапы

Ниже этапы даны как продолжение текущей линии после Stage 18.

### Этап 19. Persistence, Worker и Runtime Hardening

Статус: закрыт для перехода к Этапу 20 в local-runtime границе.

#### Зачем

Сейчас почти весь runtime живет в singleton in-memory stores. Для учебного API это уже хорошо, но для "хорошо работающей" платформы этого недостаточно.

#### Что делать

1. Ввести repository layer под текущие store-модули без слома границ доменов:
   - сначала `core`;
   - затем `master-data`;
   - затем `tms`;
   - затем зависящие от них домены.
2. Перевести хранение:
   - organizations, users, sessions, roles, feature flags;
   - master data;
   - orders, points, assignments, history;
   - telemetry, incidents, documents, finance, reports, integrations.
3. Вынести async-jobs из API-процесса в отдельный worker:
   - report jobs;
   - integration sync tasks;
   - document send/status polling;
   - notification delivery;
   - heavy recalculations.
4. Подключить реальные runtime services:
   - PostgreSQL;
   - Redis;
   - S3-compatible storage;
   - secret/config strategy.
5. Сделать migration runner и startup checks обязательной частью runtime.

#### Почему именно сейчас

Если сначала добавлять новые крупные модули (`loads`, `FMS`, `admin`), то потом придется переписывать уже разросшиеся in-memory ветки во многих местах сразу.

#### Критерий завершения

- API-перезапуск не теряет данные.
- Jobs не исполняются через `queueMicrotask` внутри API.
- Binary files проходят через object storage, а не только через metadata records.

#### Фактическое закрытие Stage 19

Stage 19 закрыт как переходный local-runtime слой:

- `core`, `master-data`, `tms` получили явные `memory|file` persistence seams;
- report jobs вынесены в worker-aware contract и могут храниться в file repository;
- оставшиеся доменные stores checkpointed через `CARGORUN_RUNTIME_SNAPSHOT_MODE=file`;
- file uploads с `base64` payload сохраняются через `CARGORUN_OBJECT_STORAGE_MODE=file`;
- `npm run dev` поднимает согласованную конфигурацию API + worker + web + mobile.

Это не production-grade замена PostgreSQL/Redis/S3. Для Stage 20 этого достаточно: web-кабинет можно строить поверх API без потери состояния при локальном рестарте.

### Этап 20. Productize существующее ядро в Web

Статус: закрыт в текущей local-runtime границе, следующий этап - 21.

#### Зачем

Сейчас backend шире, чем web-кабинет. `apps/web` показывает demo-scenarios, но не полноценную операторскую систему.

#### Что делать

1. Заменить thin shell на реальный рабочий web-контур для уже существующих доменов:
   - auth / me / org;
   - users / roles / invitations;
   - vehicles / trailers / drivers / counterparties / addresses;
   - orders registry + card + timeline + comments;
   - routing + route versions + templates;
   - tracking status + vehicle connect + diagnostics;
   - execution incidents + ETA;
   - planning board;
   - documents / EDO / originals / ETRN;
   - finance;
   - reports;
   - integrations.
2. Убрать UI-заглушки вроде текущего `orders` table stub.
3. Сделать нормальные list/detail/edit/create flows вместо набора кнопок "сделать демо-действие".
4. Добавить настоящие file upload/download flows.
5. Добавить сквозной navigation model и рабочие фильтры.

#### Почему именно сейчас

Большая часть бизнес-логики уже есть. Самый дешевый следующий прирост ценности — довести существующие API в реальный продуктовый кабинет.

#### Критерий завершения

- логист может пройти полный цикл `справочники -> заявка -> маршрут -> мониторинг -> документы -> финансы -> отчет`;
- бухгалтер и руководитель видят свои контуры без обращения к raw JSON log.

#### Фактическое закрытие Stage 20

Stage 20 закрыт как productized web slice поверх уже существующего API:

- `apps/web/public/index.html` заменен на операторский кабинет с разделами `access`, `overview`, `team`, `directories`, `planning`, `orders`, `reports`, `integrations`, `activity`;
- `apps/web/public/app.js` переведен с demo-сценариев на реальные API-backed flows для auth, organization, users, invitations, feature flags, master-data, planning board, order workspace, documents, finance, reports и integrations;
- `apps/web/public/styles.css` дает рабочую layout-модель кабинета, а не демонстрационный экран;
- order workspace стал центральным рабочим узлом: `summary`, `route`, `monitoring`, `documents`, `finance`, `activity`;
- file upload/download flows проходят через публичные file/documents endpoints;
- raw API log оставлен как вспомогательный диагностический блок, а не как основной пользовательский интерфейс.

Это все еще vanilla-JS web app без выделенных persona-specific кабинетов и без E2E pack. Для школьной версии проекта этого достаточно, чтобы переходить к Stage 21.

### Этап 21. Коммуникации, уведомления и Rule Engine

Статус: обязателен, P0/P1.

#### Почему это важно

Research подтверждает, что CargoRun — это не только TMS, но и коммуникационный слой:

- `assistant`;
- `notifications`;
- `driver chats`;
- `car chats`;
- матрица каналов;
- `task-settings` для автоматических задач логистам.

#### Что делать

1. Выделить communication subtree:
   - notification center;
   - read/unread;
   - browser/mobile/email/push channels;
   - channel settings matrix.
2. Довести chat model:
   - order chat;
   - driver chat;
   - vehicle chat;
   - attachments.
3. Реализовать assistant/report delivery:
   - weekly summaries;
   - KPI digests;
   - configurable schedule.
4. Реализовать task rules engine:
   - route deviation;
   - missing coordinates;
   - long stop;
   - forecast delay;
   - overdue point;
   - assignment to users/groups by rule.

#### Зависимости

- этап 19;
- этап 20;
- execution-control, planning, tracking как источники событий.

#### Критерий завершения

- отклонение по рейсу создает не только incident, но и доставляемую задачу/уведомление;
- пользователь управляет каналами и quiet-hours;
- чаты работают как отдельный рабочий слой, а не как demo-only form.

#### Фактическое закрытие Stage 21

Stage 21 закрыт как отдельный `communications` platform-layer:

- добавлен API subtree `communications` с inbox, settings, rules, tasks, threads/messages, schedules и digest runs;
- `execution-control` публикует incidents, ETA и overdue-point evaluation в rule engine через automation sink;
- `mobile-driver` chat умеет работать через тот же communication backend и attachments;
- `apps/web` получил отдельный раздел `communications` вместо попытки прятать этот контур внутри legacy activity panel.

### Этап 22. Администрирование, Entitlements и Dynamic Forms

Статус: обязателен, P1.

#### Почему это важно

Это один из главных gaps между кодом и research. В исследовании подтвердились:

- `entityOptions`;
- `task-settings`;
- `organizationFeatureModules`;
- `profile/organization`;
- `profile/access`;
- platform billing;
- template/admin layer;
- service integration users.

#### Что делать

1. Собрать отдельный `admin-platform` subtree:
   - organization profile;
   - user access / invitations / blocked / service users;
   - sync systems admin;
   - route templates;
   - document templates;
   - classification / nomenclature types.
2. Реализовать entitlements / feature modules:
   - modules per organization;
   - tariff/edition flags;
   - early access toggles;
   - shared backend guard layer, а не точечные проверки только в `start/*`.
3. Реализовать dynamic field schema:
   - field visibility;
   - required flags;
   - per-entity config for order/bid/cargo/point.
4. Реализовать platform billing:
   - billing documents;
   - payments;
   - write-offs;
   - license period / status.

#### Почему не раньше этапа 19

Этот слой глубоко завязан на persistence, permissions и org-scoped settings.

#### Критерий завершения

- организация реально включает/выключает модули;
- обязательность полей не зашита в форму руками;
- admin не смешан с operational TMS logic.

#### Реализация в текущем проходе

- добавлен отдельный `apps/api/src/admin-platform` subtree;
- entitlement guard вынесен в shared permission hook и реально блокирует sibling APIs;
- `tms` получил `TmsFormPolicy`, поэтому required fields для order/cargo/point задаются схемой, а не захардкожены в форме;
- service users создаются как core-backed integration users с rotate/disable;
- platform billing отделен от freight finance;
- `apps/web` получил отдельный admin section для modules, dynamic forms, service users, billing и aggregated admin catalog.

### Этап 23. Mobile Product Line: Driver Hardening + Logist + Manager

Статус: обязателен, P1.

#### Что уже есть

Есть хороший vertical slice `mobile-driver`, а в `core` уже появился shared mobile-access seam:

- `mobile_driver`, `mobile_logist`, `mobile_manager` client kinds;
- role bundles `driver`, `logist`, `manager`;
- session lifetime policy для web и mobile surfaces;
- session fields `clientType`, `deviceId`, `deviceLabel`, `mobileRoleBundle`.

#### Что отсутствует

- dedicated `mobile logist` routes/shell;
- dedicated `mobile manager` routes/shell;
- end-to-end scoped mobile login enforcement в существующей driver-ветке;
- offline queue;
- real push delivery;
- binary media pipeline;
- device/session rules.

#### Что делать

1. Довести driver mobile до product-grade:
   - offline queue;
   - retry/idempotency;
   - background sync;
   - real photo upload;
   - push provider integration.
2. Добавить `mobile-logist` subtree:
   - incident feed;
   - рейсы под риском;
   - chat with drivers;
   - quick actions;
   - notifications.
3. Добавить `mobile-manager` subtree:
   - KPI;
   - fleet activity;
   - revenue/profit snapshots;
   - weekly summary;
   - drill-down to critical trips.
4. Отделить mobile RBAC от web RBAC:
   - role bundles;
   - device binding;
   - session lifetime;
   - audit trail.

#### Критерий завершения

- мобильные роли разделены по продукту, а не сведены к одному shell;
- логист и руководитель реально могут работать вне desktop.

#### Документационное закрытие Stage 23

Текущий проход закрывает Stage 23 на уровне docs/artifacts и фиксирует реальное implementation direction:

- создан отдельный artifact set `assignment/stages/stage_23_mobile_product_line/*`;
- добавлен runtime-документ `code/docs/MOBILE_PRODUCT_LINE.md`;
- синхронизированы `MOBILE_DRIVER`, `CORE_PLATFORM`, `COMMUNICATIONS_RULES`, `TRACKING_TELEMATICS`, `EXECUTION_CONTROL`, `DOCUMENTS_BASIC`, `REPORTS_BASIC`;
- зафиксировано, что `mobile-driver` остается текущей runtime-базой, а `mobile_logist` / `mobile_manager` должны строиться как sibling surfaces поверх уже существующих owner-узлов;
- mobile RBAC, device/session lifetime и shared communication/report/tracking invariants вынесены в отдельный документ, а не размазаны по roadmap-пунктам.

### Этап 24. Loads, Auctions и Forwarding

Статус: очень важен, P1.

#### Почему это отдельный этап

Research подтверждает, что `Загрузки` — самостоятельный bounded context со своими:

- заказами;
- откликами;
- ставками;
- аукционами;
- перевозчиками;
- доступным транспортом;
- SSO и отдельной навигацией.

Это нельзя вшивать как "еще одну вкладку" внутрь обычных заявок.

#### Что делать

1. Ввести отдельную модель:
   - external order;
   - carrier response;
   - auction bid;
   - available transport offer;
   - watched orders;
   - partner organizations.
2. Развести жизненные циклы:
   - order marketplace;
   - operational bid/trip.
3. Реализовать conversion flow:
   - winning marketplace order -> internal operational bid.
4. Добавить planner for hired transport and external carrier selection.
5. Подготовить отдельный UI-контур, не смешанный с базовым реестром TMS.

#### Критерий завершения

- marketplace и TMS связаны, но остаются разными owner-узлами;
- аукцион/отклик не ломают внутреннюю модель заявки.

### Этап 25. FMS / Exploitation / Fleet Maintenance

Статус: важен, P1/P2.

#### Почему это нужно

Planning уже содержит service windows и handovers, но это только кусок эксплуатации. Research подтверждает более широкую ветку:

- service works;
- inspections;
- resource documents;
- mechanics;
- shifts;
- driver handover requests;
- technical readiness.

#### Что делать

1. Выделить отдельный `fms` subtree:
   - service works;
   - maintenance plans;
   - inspection records;
   - resource documents;
   - mechanic workflow;
   - release-to-trip readiness.
2. Связать `fms` с planning:
   - service windows;
   - handovers;
   - unavailability blocks.
3. Связать `fms` с mobile:
   - driver shift/handover requests;
   - readiness evidence;
   - service-point events.

#### Критерий завершения

- service status машины влияет на planning и assignments не через ручной комментарий, а через owned domain model.

### Этап 26. Productize Real Integrations

Статус: важен, P2.

#### Что уже есть

Хороший integration framework и sandbox adapters.

#### Что довнедрять

1. Реальные adapters и secrets handling для:
   - 1C / ERP;
   - Wialon;
   - Diadoc;
   - Russian Post;
   - CDEK;
   - push providers;
   - email providers.
2. Retry, dead-letter, replay и operator logs.
3. Idempotency contracts на уровне job/external object.
4. Integration monitoring and alerting.
5. File-based and API-based transport modes.

#### Критерий завершения

- интеграции живут как отдельная productized subsystem, а не как demo adapters.

### Этап 27. Analytics, Support, Security и Quality

Статус: обязателен перед любым "почти production" использованием, P2.

#### Что делать

1. Довести async reports на worker + snapshots + export audit.
2. Добавить support/admin tooling:
   - support logs;
   - entity audit explorers;
   - integration diagnostics;
   - safe impersonation policy, если понадобится.
3. Довести observability:
   - request id;
   - actor/org id in logs;
   - metrics per domain;
   - alerts;
   - backup/restore checks.
4. Довести security:
   - password reset;
   - secret masking;
   - session revocation;
   - file access checks;
   - rate limiting;
   - audit coverage of critical actions.
5. Добавить E2E regression pack по основным user journeys.

#### Критерий завершения

- система не только функциональна, но и наблюдаема, тестируема и сопровождаема.

## 4. Порядок внедрения для школьной версии

Если цель — не вся enterprise-платформа сразу, а сильная школьная версия уровня `CR START`, то оптимальный путь такой:

1. Этапы 19-20 уже закрыты: local runtime + полноценный web-кабинет для текущих доменов.
2. Этап 21 — уведомления, чаты, task rules.
3. Этап 22 — только базовая часть admin/feature modules/dynamic forms.
4. Этап 23 — mobile product line: driver hardening + mobile logist + mobile manager.
5. Этап 27 — observability, security, E2E.

Что можно отложить для второй очереди:

- Этап 24 `loads/auctions/forwarding`;
- Этап 25 `FMS`;
- тяжелые real integrations из этапа 26;
- часть advanced analytics поверх mobile manager, если KPI пока можно закрыть web dashboard.

## 5. Что не надо делать дальше

1. Не переписывать текущие доменные API с нуля.
   Нужна не смена архитектуры, а замена runtime-основания под уже неплохо разложенное дерево.

2. Не начинать с `loads` или `FMS`, пока текущее ядро остается in-memory и demo-oriented в UI.

3. Не смешивать `order/marketplace order/bid/trip` в одну упрощенную таблицу.

4. Не вшивать dynamic fields и task rules прямо в формы и handlers через ручные `if/else`.
   Для них нужен отдельный platform-layer.

5. Не оставлять background execution внутри API-процесса после перехода к persistence.

## 6. Итог

Правильная следующая стратегия для проекта такая:

- не расширять продукт вширь первым делом;
- сначала довести уже существующее ядро до runtime/product уровня;
- затем достроить platform-layer;
- только после этого входить в большие новые ветки `loads`, `FMS`, `advanced mobile`, `real integrations`.

В терминах приоритета:

- `P0`: незакрытый этап `21`;
- `P1`: этапы `22-25`;
- `P2`: этапы `26-27`.

Это даст не просто "больше функций", а рабочую платформу с правильной очередностью затрат.
