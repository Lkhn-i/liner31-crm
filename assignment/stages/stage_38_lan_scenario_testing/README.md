# Этап 38 / LAN-12. Сценарное тестирование LAN-контура

Статус: implemented. Этап добавляет ручную приемку LAN-контура и автоматический local-lan scenario check без Docker.

## Цель

Зафиксировать реальный end-to-end сценарий для текущей архитектуры CargoRun в локальной сети:

- один локальный сервер компании;
- два desktop-клиента на разных рабочих станциях;
- один web-клиент в браузере;
- создание заявки одним пользователем;
- видимость заявки вторым пользователем;
- работа с документом по заявке;
- проверка role/permission boundary;
- проверка audit trail;
- проверка restart persistence;
- проверка backup/restore.

Этап собирает в одном месте приемочный сценарий поверх уже реализованных LAN-этапов 28-37 и добавляет запускаемый сценарный check для API/runtime границы.

## Дерево владения

```text
assignment/stages/stage_38_lan_scenario_testing
├── README.md
└── ACCEPTANCE_CHECKLIST.md

code
├── tools
│   └── lan-scenario-check.ts
├── docs
│   └── LAN_SCENARIO_TESTING.md
└── packages/shared
    └── api-contract.ts
```

Этот этап владеет сценарием приемки и тонким test harness. Он не меняет:

- runtime ownership между `api`, `worker`, `web`, `desktop`, `mobile`, `postgres`, `redis`, `minio`.

## Опорные этапы

- [Этап 28 / LAN-01. Архитектура локального сервера и desktop-клиентов](../stage_28_lan_desktop_architecture/README.md)
- [Этап 31 / LAN-04. Отдельное хранение документов](../stage_31_document_storage_boundary/README.md)
- [Этап 34 / LAN-08. Desktop Web Wrapper](../stage_34_desktop_web_wrapper/README.md)
- [Этап 35 / LAN-09. Локальный кэш и офлайн-режим](../stage_35_desktop_offline_cache/README.md)
- [Этап 36 / LAN-10. Установщик и обновления desktop-клиента](../stage_36_desktop_installer_updates/README.md)
- [Этап 37 / LAN-11. Локальный сервер как отдельный комплект установки](../stage_37_local_server_install_kit/README.md)

Дополнительные runtime-опоры:

- [LAN Server and Desktop Clients](../../../code/docs/LAN_DESKTOP_ARCHITECTURE.md)
- [Local Server Installation](../../../code/docs/LOCAL_SERVER_INSTALLATION.md)
- [Document Storage](../../../code/docs/DOCUMENT_STORAGE.md)
- [LAN Scenario Testing](../../../code/docs/LAN_SCENARIO_TESTING.md)
- [Support, Observability, Security and Quality](../../../code/docs/SUPPORT_OBSERVABILITY_SECURITY_QUALITY.md)

## Автоматическая Проверка

Из корня проекта:

```bash
npm run test:lan
```

Из `code/`:

```bash
npm run test:lan
```

Команда поднимает реальный API server handler в `local-lan` профиле на временном loopback-порту, но использует LAN-facing конфигурацию:

- `CARGORUN_PUBLIC_BASE_URL=http://192.168.1.10:4100`;
- отдельные web/mobile/desktop origins;
- строгий CORS allowlist;
- file-backed core/TMS/master-data/runtime snapshot;
- local document storage;
- отдельный probe-процесс для restart/restore проверки.

Автоматический check закрывает сценарии:

- desktop A создает заявку;
- desktop B и web видят ту же заявку;
- документ прикрепляется через documents API и открывается другим клиентом;
- роль `logistician` не может создавать пользователей;
- audit содержит login/order/file events;
- документный payload не утекает в audit;
- после restart данные читаются заново;
- после restore baseline backup post-backup заявка исчезает.

Ограничение: это локальный simulator без Docker и без физических `WS-01/WS-02/WS-03`. Для демонстрации в реальной сети остается ручной чеклист ниже.

## Тестовая топология

| Узел | Роль в сценарии | Что проверяем |
|---|---|---|
| `SRV-01` | Один компьютер с локальным сервером | `server:*` install kit, API `:4100`, web `:4200`, mobile `:4300`, PostgreSQL, Redis, MinIO, `app_data`, backup/restore |
| `WS-01` | Desktop-клиент A | Создание заявки и документа |
| `WS-02` | Desktop-клиент B | Видимость тех же данных вторым сотрудником |
| `WS-03` | Web-клиент в браузере | Независимый web entrypoint, role checks, audit review |

Рекомендуемое распределение пользователей:

- Desktop A: `logistician` или `organization_admin` с `orders.create`, `orders.read`, `documents.read`, `documents.manage` или `documents.generate`.
- Desktop B: `senior_logistician` или `organization_admin`, чтобы гарантированно видеть созданную заявку в рамках организации.
- Web client: `manager`, `organization_admin` или `support`, в зависимости от того, нужен read-only просмотр или audit/support проверка.

Причина такого подбора: права остаются server-side boundary. Клиент может скрывать кнопки, но истинная проверка идет на API.

## Предусловия

Из `code/`:

```bash
cp infra/local-server/.env.example infra/local-server/.env
npm run server:config
npm run server:config:local
npm run server:up
npm run server:migrate
npm run server:seed
```

Обязательные настройки:

- заменить `192.168.1.10` на реальный LAN-адрес сервера;
- задать сильные `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `CARGORUN_INTERNAL_API_TOKEN`;
- оставить PostgreSQL, Redis, MinIO и Mailpit loopback-only;
- подключать desktop-клиенты к `http://<server-lan-address>:4200`;
- проверять LAN-доступ к `http://<server>:4100/health`, `http://<server>:4200/health`, `http://<server>:4300/health`.

## Сценарий Приемки

### 1. Старт общего сервера

`SRV-01` поднимает один общий серверный контур. Сотрудники не получают прямой доступ к PostgreSQL, Redis, MinIO или серверной папке документов.

Ожидаемый результат:

- web и API доступны в LAN;
- worker работает рядом с API;
- инфраструктурные сервисы остаются локальными для сервера;
- все клиенты смотрят в один и тот же серверный origin.

### 2. Подключение трех клиентов

- На `WS-01` запускается desktop A и подключается к `http://<server>:4200`.
- На `WS-02` запускается desktop B и подключается к тому же адресу.
- На `WS-03` открывается браузер с тем же web shell.

Ожидаемый результат:

- desktop остается thin wrapper над web UI;
- browser client работает независимо от desktop;
- все три клиента используют один HTTP API и одну серверную сессию-модель.

### 3. Создание заявки на desktop A

Пользователь на `WS-01` с правом `orders.create` создает новую заявку через текущий web UI внутри desktop.

Нужно зафиксировать:

- номер или `id` заявки;
- автора;
- время создания;
- организацию;
- стартовый статус.

Ожидаемый результат:

- заявка создается на сервере, а не локально на рабочей станции;
- событие видно через тот же API другим клиентам организации;
- desktop не пишет primary order state в локальную БД.

### 4. Видимость заявки вторым пользователем

Пользователь на `WS-02` открывает список заявок и находит заявку, созданную на `WS-01`.

Ожидаемый результат:

- второй desktop-клиент видит ту же заявку в рамках своей организации и роли;
- если нужен refresh, данные приходят с сервера, а не из прямого peer-to-peer обмена;
- изменение, сделанное на `WS-01`, становится видимым и на `WS-02`.

### 5. Независимая проверка через web-клиент

Пользователь в браузере на `WS-03` открывает ту же заявку.

Ожидаемый результат:

- web-клиент показывает ту же серверную сущность, что и оба desktop-клиента;
- desktop и web остаются равноправными клиентами одного API;
- отсутствие desktop на машине не мешает работе с системой через браузер.

### 6. Документ по заявке

На заявке создается или прикрепляется документ:

- генерация требует `documents.generate`;
- ручное вложение и смена статуса требуют `documents.manage`;
- чтение документа требует `documents.read`.

Проверка:

- пользователь на `WS-01` создает или прикрепляет документ к созданной заявке;
- `WS-02` видит документ в той же заявке;
- `WS-03` открывает metadata и, при наличии прав, скачивает контент через API.

Ожидаемый результат:

- document metadata и payload остаются на сервере;
- desktop не читает серверные папки напрямую;
- документ проходит через document/file API boundary, а не через локальный filesystem клиента.

### 7. Role и permission boundary

Минимальный набор проверок:

- пользователь с `orders.create` может создать заявку;
- пользователь только с `orders.read` видит заявку, но не должен успешно создать или изменить ее;
- пользователь только с `documents.read` может открыть список/контент документа, но не должен менять статусы или прикреплять новый файл;
- пользователь с `audit.read` или `support.read` может смотреть audit/support данные, но не становится owner доменных данных.

Ожидаемый результат:

- UI может скрывать лишние действия;
- решающий контроль все равно происходит на API;
- попытка выполнить запрещенное действие дает отказ по серверным permissions, а не "тихо проходит" на клиенте.

### 8. Audit trail

После логина, создания заявки и работы с документом нужно проверить audit.

Допустимые точки просмотра:

- `GET /api/v1/audit-logs` для роли с `audit.read`;
- `GET /api/v1/support/audit` или support workspace для роли с `support.read`;
- web support workspace `#support`, если используется UI-путь.

Ожидаемый результат:

- видны события входа, создания заявки и документных действий;
- audit остается tenant-scoped;
- audit/log output не содержит raw `password`, `token`, `cookie`, `authorization`, `base64` payload.

### 9. Restart persistence

После создания заявки и документа сервер перезапускается:

```bash
npm run server:down
npm run server:up
```

Затем клиенты заново открывают заявку и документ.

Ожидаемый результат:

- заявка и документ не исчезают после restart;
- текущий study runtime сохраняет данные не только в PostgreSQL/Redis/MinIO volumes, но и в `app_data`, потому что часть доменных store пока file-backed;
- desktop-клиенты после повторного входа видят тот же shared state.

### 10. Backup и restore

После фиксации базового состояния выполняется backup:

```bash
npm run server:backup
```

Затем в системе делается заметное post-backup изменение: новая тестовая заявка, новый статус или новый документ. После этого на тестовом контуре или в maintenance window выполняется restore:

```bash
CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- /absolute/path/to/backup
```

Ожидаемый результат:

- restore возвращает сервер к снимку backup;
- baseline-заявка и baseline-документ остаются доступны;
- post-backup изменения откатываются;
- после restore снова доступны API/web/desktop сценарии;
- перед restore пользовательский трафик к API остановлен.

## Инварианты Этапа

- Один сервер в LAN остается source of truth для заявок, документов, ролей и audit.
- Desktop A, desktop B и web не расходятся по данным, если работают против одного и того же сервера.
- Роли и permissions проверяются только на сервере.
- Документы читаются через API и server-side permission checks.
- Restart persistence и backup/restore обязаны учитывать `app_data`, пока часть runtime stores еще file-backed.

## Граница Этапа

Этап не обещает:

- перенос всех доменных stores в PostgreSQL;
- новый desktop-native UI вместо текущего web wrapper;

Использование этого этапа простое: [ACCEPTANCE_CHECKLIST.md](./ACCEPTANCE_CHECKLIST.md) применяется как ручной прогон перед демонстрацией или приемкой LAN-контура.
