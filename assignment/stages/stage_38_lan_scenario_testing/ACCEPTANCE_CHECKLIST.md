# Acceptance Checklist

## Документация Этапа

- [x] Создан `assignment/stages/stage_38_lan_scenario_testing/README.md`.
- [x] Создан `assignment/stages/stage_38_lan_scenario_testing/ACCEPTANCE_CHECKLIST.md`.
- [x] Сценарий опирается на текущие LAN-этапы и runtime-документы.
- [x] Добавлен runtime-документ `code/docs/LAN_SCENARIO_TESTING.md`.
- [x] Навигация обновлена.

## Автоматический Local-LAN Check

- [x] Добавлен `code/tools/lan-scenario-check.ts`.
- [x] Добавлены команды `npm run test:lan` и `npm run lan:scenario`.
- [x] Check поднимает API в `local-lan` профиле на временном loopback-порту.
- [x] Check проверяет allowed origin и rejected origin.
- [x] Check проверяет public API contract для desktop/document routes.
- [x] Check логинит desktop A, desktop B и web-клиент с device metadata.
- [x] Check создает заявку desktop A.
- [x] Check подтверждает видимость заявки desktop B и web-клиентом.
- [x] Check подтверждает server-side role denial для logistician на `POST /api/v1/users`.
- [x] Check прикрепляет документ через documents API.
- [x] Check читает документный payload с другого клиента через file API.
- [x] Check подтверждает tenant isolation для документа.
- [x] Check подтверждает audit и support audit.
- [x] Check проверяет restart persistence отдельным probe-процессом.
- [x] Check проверяет restore baseline backup и откат post-backup изменения.

## Подготовка Контура

- [ ] На `SRV-01` создан `infra/local-server/.env` из `.env.example`.
- [ ] В `.env` подставлен реальный LAN-адрес сервера вместо `192.168.1.10`.
- [ ] Заданы рабочие secrets для PostgreSQL, MinIO и `CARGORUN_INTERNAL_API_TOKEN`.
- [ ] `npm run server:config`
- [ ] `npm run server:config:local`
- [ ] `npm run server:up`
- [ ] `npm run server:migrate`
- [ ] `npm run server:seed`
- [ ] `http://<server>:4100/health` доступен из LAN.
- [ ] `http://<server>:4200/health` доступен из LAN.
- [ ] `http://<server>:4300/health` доступен из LAN.
- [ ] Desktop A подключен к `http://<server>:4200`.
- [ ] Desktop B подключен к `http://<server>:4200`.
- [ ] Web-клиент открыт на `http://<server>:4200`.

## Shared Multi-Client Сценарий

- [ ] Пользователь на desktop A вошел под ролью с `orders.create`.
- [ ] На desktop A создана новая заявка.
- [ ] Зафиксированы `id`/номер заявки и время создания.
- [ ] Пользователь на desktop B вошел под ролью, которая должна видеть эту заявку в организации.
- [ ] Desktop B видит ту же заявку без прямого доступа к серверным хранилищам.
- [ ] Web-клиент видит ту же заявку как независимый third client.
- [ ] Изменение заявки на одном клиенте после refresh становится видимым на остальных клиентах.

## Документы

- [ ] Для созданной заявки сгенерирован или прикреплен документ.
- [ ] Действие выполнено пользователем с `documents.generate` или `documents.manage`.
- [ ] Desktop B видит тот же документ в контуре заявки.
- [ ] Web-клиент видит metadata документа и может читать контент при наличии `documents.read`.
- [ ] Документ не читается напрямую из серверной папки рабочими станциями пользователей.

## Roles и Permissions

- [ ] Пользователь с `orders.create` реально может создать заявку.
- [ ] Пользователь без `orders.create` не может создать заявку.
- [ ] Пользователь без `orders.update` не может изменить заявку.
- [ ] Пользователь только с `documents.read` не может прикрепить новый файл или менять статус документа.
- [ ] Read-only роль уровня `manager` или эквивалентная ей видит заявку, но не получает mutation rights.
- [ ] API возвращает permission denial для запрещенных действий, а не пропускает их на клиентском доверии.

## Audit

- [ ] Пользователь с `audit.read` или `support.read` открыл audit/support просмотр.
- [ ] В audit виден вход пользователя на клиент.
- [ ] В audit виден факт создания заявки.
- [ ] В audit виден документный action.
- [ ] Audit остается в границах организации.
- [ ] Audit/log output не содержит raw `password`, `token`, `cookie`, `authorization` или document `base64` payload.

## Restart Persistence

- [ ] Перед restart зафиксированы номер заявки и идентификатор документа.
- [ ] `npm run server:down`
- [ ] `npm run server:up`
- [ ] После restart пользователи снова открыли desktop/web-клиенты.
- [ ] Та же заявка доступна после restart.
- [ ] Тот же документ доступен после restart.
- [ ] Проверка учитывает, что текущий runtime опирается не только на PostgreSQL/Redis/MinIO, но и на volume `app_data`.

## Backup и Restore

- [ ] `npm run server:backup`
- [ ] Сохранен путь к созданному backup.
- [ ] После backup внесено заметное изменение в данные: новая заявка, новый статус или новый документ.
- [ ] Перед restore остановлен пользовательский трафик к API.
- [ ] `CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- /absolute/path/to/backup`
- [ ] После restore baseline-заявка снова доступна.
- [ ] После restore baseline-документ снова доступен.
- [ ] Post-backup изменения исчезли на тестовом контуре или в maintenance window.
- [ ] После restore health endpoints снова отвечают.

## Итог Приемки

- [ ] Один сервер обслуживает одновременно два desktop-клиента и один web-клиент.
- [ ] Заявки и документы остаются общими серверными сущностями, а не локальным state рабочих станций.
- [ ] Role/permission boundary подтвержден реальными запретами на API.
- [ ] Audit trail подтвержден для login/order/document flow.
- [ ] Restart persistence подтвержден.
- [ ] Backup/restore сценарий подтвержден.
