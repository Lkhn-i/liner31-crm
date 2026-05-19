# Этап 20. Web Productization

## Цель

Перевести `apps/web` из demo-shell в рабочий операторский кабинет поверх уже существующего API, не ломая доменные границы backend-узлов.

## Дерево изменений

- `assignment/stages/stage_20_web_productization`
  - Stage-артефакты, scope и acceptance текущего прохода.
- `code/apps/web/public/index.html`
  - Новый навигационный каркас кабинета: `access`, `overview`, `team`, `directories`, `planning`, `orders`, `reports`, `integrations`, `activity`.
- `code/apps/web/public/styles.css`
  - Операционная layout-модель кабинета, таблиц, панелей, order workspace и responsive states.
- `code/apps/web/public/app.js`
  - Client-side orchestration поверх публичного API: auth, session, registries, planning, order workspace, documents, finance, reports, integrations.
- `code/apps/api/src/routes.ts`
  - Версия API обновлена до `stage_20_web_productization`.
- `code/apps/web/index.md`
  - Документ ownership для web-приложения.
- `code/docs/WEB_PRODUCTIZATION.md`
  - Runtime-документ по web-узлу, supported flows и invariants.
- `code/README.md`, `code/index.md`, `code/apps/index.md`, `code/docs/index.md`, `assignment/index.md`, `index.md`
  - Синхронизация навигации и статуса этапа.

## Границы узла

- `apps/web`
  - Владеет navigation model, session persistence в браузере, list/detail/edit/create flows и order workspace поверх публичного HTTP API.
  - Не владеет бизнес-истиной для orders, routes, tracks, documents, finance или integrations.
- `apps/api`
  - Остается единственным источником истины для доменных данных и permission checks.
- `packages/shared`
  - Не получает новых UI-специфичных контрактов без необходимости для sibling runtime-узлов.

## Закрытые пользовательские контуры

- `access`
  - login, signup, logout, `me`, session summary.
- `team`
  - organization profile, users, roles, invitations, feature flags.
- `directories`
  - vehicles, trailers, drivers, counterparties, addresses: list/create/edit/archive/export.
- `planning`
  - planning board, service windows, comments, recommendations, planning events.
- `orders`
  - registry, filters, selected order context и central workspace.
- `order workspace`
  - `summary`: points, assignments, comments, lifecycle actions;
  - `route`: calculate, approve, route versions, geofences, route templates;
  - `monitoring`: provider connect, track simulation/pull, diagnostics, ETA/incidents;
  - `documents`: generate, attach, EDO connections, EDO send/status, originals, certificates, ETRN, ETRN title sign/send/status, file download;
  - `finance`: price history, expenses, invoices, payments, receivables, margin;
  - `activity`: history, notifications, audit context.
- `reports`
  - online report build, queue job, job status, export.
- `integrations`
  - integration systems, import/export tasks, task rerun/retry, logs, mappings.

## Инварианты

- Web работает только через публичные HTTP endpoints; прямой доступ к store singleton state запрещен.
- Primary UX больше не строится вокруг raw JSON log; API log остается только диагностическим блоком.
- Selected order context сохраняется между refresh через browser storage, но источник истины остается в API.
- File upload/download идут через `files` и `documents` endpoints, а не через локальные мок-данные.
- UI не вводит новую бизнес-логику жизненного цикла заявок, маршрутов, документов или финансов; он вызывает существующие API-команды.

## Критерий завершения

- логист проходит путь `справочники -> заявка -> маршрут -> мониторинг -> документы -> финансы -> отчет`;
- оператор управляет пользователями, инвайтами и organization profile без обращения к raw API;
- integration и report flows доступны из того же кабинета, а не из набора demo-кнопок.

## Ограничения после Stage 20

- Web все еще реализован как static vanilla-JS app без роутера и component framework.
- Нет отдельного persona-specific кабинета для бухгалтера, руководителя, support/admin.
- Нет E2E regression pack и browser automation acceptance внутри репозитория.
- Коммуникационный слой и task rules закрыты на Stage 21, а admin entitlements и dynamic forms закрыты на Stage 22; ограничение сохраняется только по отдельным persona-specific кабинетам и browser E2E.

## Результат текущего прохода

Stage 20 перевел проект из режима "сильный backend + demo-shell" в режим "локально runnable платформа с рабочим операторским кабинетом". Для школьной версии проекта этого достаточно, чтобы следующий этап делать уже как platform-layer поверх действующего UI и runtime.
