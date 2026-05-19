# Web Productization

Документ фиксирует ownership и рабочие сценарии `apps/web` после Stage 20.

## Purpose

`apps/web` больше не является demo-shell. Это локально runnable операторский кабинет для существующего ядра платформы: core, master-data, TMS, planning, routing, tracking, documents, finance, reports, integrations, Start, Fuel, FMS, Loads, communications, admin и support.

## Tree

```text
apps/web
├── server.ts
└── public
    ├── index.html
    ├── styles.css
    └── app.js
```

## Node Contracts

### `server.ts`

- Purpose: раздача статического web-приложения и health endpoint.
- Public interface: `GET /health`, `GET /`, `GET /<asset>`, same-origin `/api/*` proxy.
- Dependencies: файловая система, `public/`, shared browser-shell helpers and public API base.
- Invariant: не содержит бизнес-логики; прокси только прокидывает публичный API и держит bearer/refresh tokens в server-side shell session.

### `public/index.html`

- Purpose: navigation skeleton и DOM ownership для основных разделов кабинета.
- Public interface: стабильные `id` и `data-action` hooks для `app.js`.
- Invariant: Start, monitoring, order workspace, reports, integrations, support и marketplace/FMS контуры являются first-class разделами, а не набором демо-кнопок.

### `public/styles.css`

- Purpose: рабочая, плотная, операционная layout-система кабинета.
- Dependencies: только DOM structure из `index.html`.
- Invariant: UI остается utilitarian; таблицы, рабочие панели и формы важнее декоративных блоков.

### `public/app.js`

- Purpose: browser-side orchestration поверх публичного API.
- Public interface: DOM event handlers, local session persistence, selected-order context.
- Dependencies: только same-origin `/api/*`; shell server выбирает API через `CARGORUN_API_BASE` или `CARGORUN_PUBLIC_BASE_URL`.
- Invariant: никакой доменной истины не хранится вне API; browser state можно пересобрать через `refreshWorkspace`.

## Supported Flows

- signup/login/logout и bootstrap рабочего кабинета;
- быстрый старт для малого перевозчика: onboarding summary, quick setup, первая заявка, первый документ, простая финансовая панель и return-load suggestions;
- org profile, users, invitations, feature flags;
- master-data list/create/edit/archive/export;
- planning board, service windows, comments, recommendations;
- orders registry и selected order workspace;
- route calculate/approve and route templates;
- top-level monitoring: фильтры по логисту/ТС/типам, карта, provider catalog, Wialon connection, diagnostics и мобильный fallback через existing tracking data;
- document generate, attachment upload/download, EDO connections/send/status, originals, certificates, ETRN, ETRN title sign/send/status;
- price changes, expenses, invoices, payments, receivables;
- online reports, report jobs, exports;
- integration systems, sync tasks, logs, mappings, delivery providers, dead letters;
- admin entitlements, dynamic forms, service users, billing plan;
- fuel plan/fact demo, FMS release-to-trip control, loads marketplace/auctions/forwarding;
- communications/rules/assistant, support tickets, recovery jobs, API log and audit.

## Boundaries

- `apps/web` владеет только UX, navigation и client-side orchestration.
- `apps/api` владеет permissions, lifecycle rules, mutations и доменными инвариантами.
- `packages/shared` меняется только если новый contract нужен нескольким runtime siblings.
- Browser `localStorage` допустим для UI selection/cache, но не для bearer или refresh tokens.

## Current Limits

- Нет component framework, typed client SDK и browser E2E suite.
- Нет отдельных persona-specific кабинетов для manager/accountant/support beyond shared operator shell.
- Нет offline/cache стратегии beyond browser storage.
- Fuel, FMS, mobile и support покрыты как web surfaces, но не как отдельные production-grade кабинеты с собственными навигационными оболочками.
