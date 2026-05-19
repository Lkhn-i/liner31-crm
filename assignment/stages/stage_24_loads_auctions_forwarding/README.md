# Этап 24. Loads, Auctions и Forwarding

## Цель

Зафиксировать Stage 24 как отдельный sibling runtime-контур `loads`, который владеет маркетплейсными заказами, откликами, аукционами, экспедированием и наймом перевозчика, но не подменяет собой внутренний `tms`.

Ключевая задача этапа: связать marketplace hiring flow с операционным исполнением через узкий conversion seam, сохранив разные owner-узлы и разные жизненные циклы.

## Scope текущего прохода

Текущий проход закрывает Stage 24 end-to-end:

- runtime-реализация живет в `code/apps/api/src/loads`;
- HTTP version зафиксирован как `stage_24_loads_auctions_forwarding`;
- тестовый контур покрывает store, routes и runtime snapshot;
- web-контур `loads` реализован как отдельная навигационная ветка и workspace, не смешанный с текущим TMS order registry.

## Дерево этапа

- `assignment/stages/stage_24_loads_auctions_forwarding`
  - Stage-артефакты текущего прохода.
- `code/docs/LOADS_AUCTIONS_FORWARDING.md`
  - Runtime-документ по ownership, API и инвариантам `loads`.
- `code/apps/api/src/loads`
  - Отдельный sibling API node: `types.ts`, `store.ts`, `routes.ts`.
- `code/apps/api/src/runtime/local-state.ts`
  - Local runtime snapshot seam для `loads` state.
- `code/apps/api/src/tms`
  - Узкий conversion target без передачи ownership marketplace lifecycle.
- `code/apps/web`
  - Отдельный `loads` contour с собственной навигацией, реестром, selection workspace и конверсией в `tms`.

## Текущий implementation direction

- `loads` владеет собственными сущностями:
  - `load orders`;
  - `partner organizations`;
  - `available transport offers`;
  - `carrier responses`;
  - `watched orders`;
  - `forwarding selection plans`.
- `loads` держит отдельные lifecycle/state families:
  - marketplace order status;
  - response/bid status;
  - transport offer status;
  - selection plan status.
- `tms` не получает ownership этих сущностей и принимает только conversion payload для создания внутренней operational order.
- Права модуля разделены по назначению:
  - `loads.read`;
  - `loads.manage`;
  - `loads.auctions`;
  - `loads.forwarding`.
- Stage 19 runtime snapshot уже хранит `loads` subtree в `runtime-state.json` вместе с `orderSequence`.
- Web productization для `loads` уже идет отдельным UX-контуром с собственной навигацией и workspace.

## Границы ownership

- `loads`
  - Владеет внешним заказом на перевозку, hiring flow, shortlist/selection и marketplace-facing read models.
- `tms`
  - По-прежнему владеет внутренними operational orders, points, assignments, state machine, comments и history.
- `master-data`
  - По-прежнему владеет counterparties; `loads` может только привязать `partner organization` к `counterpartyId`.
- `core`
  - По-прежнему владеет auth, sessions, RBAC, audit и permission enforcement.
- `apps/web`
  - Владеет отдельным UX-контуром `loads`, но не domain truth и не lifecycle rules.

## Инварианты

- Нельзя схлопывать `marketplace order`, `carrier response`, `transport offer`, `selection plan` и внутренний `tms order` в одну упрощенную сущность.
- `loads` и `tms` связаны, но остаются разными owner-узлами.
- Conversion в `tms` остается узким и однонаправленным: `loads -> TMS createOrder`.
- Selection/winner logic живет в `loads`, а operational execution lifecycle живет в `tms`.
- `watched orders` являются user-scoped helper projection, а не новым shared workflow owner.
- Отдельный web-contour для `loads` обязателен; нельзя просто встроить marketplace flow в существующий TMS orders registry.

## Критерий runtime-закрытия Stage 24

- marketplace и `tms` реально связаны, но не теряют собственные lifecycle boundaries;
- отклики, аукционы и forwarding selection не ломают внутреннюю модель заявки;
- `loads` owns partner/offer/response/selection artifacts целиком;
- runtime snapshot может переживать локальный restart без потери `loads` subtree;
- web получает отдельный `loads` surface, а не дополнительную вкладку в `tms`.

## Результат текущего прохода

- Создан отдельный Stage 24 artifact set.
- Реализован sibling runtime-контур `code/apps/api/src/loads`.
- Добавлен отдельный web workspace для `loads` в `code/apps/web/public`.
- `code/docs/index.md` дополнен ссылкой на Stage 24 domain doc.
- Ownership, permission seam, snapshot seam и conversion invariants вынесены в отдельные документы и синхронизированы с кодом.
