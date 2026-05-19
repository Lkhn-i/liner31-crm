# Web App Index

`apps/web` - операторский web-кабинет Liner31 CRM, работающий поверх публичного API.

## Узлы

- `server.ts` - минимальный HTTP entrypoint для раздачи статических файлов и `/health`.
- `public/index.html` - каркас кабинета и DOM-узлы рабочих разделов.
- `public/styles.css` - операционная layout-модель и UI states.
- `public/app.js` - client-side orchestration, session, navigation и API flows.

## Поддерживаемые контуры

- access и session;
- organization, users, invitations, feature flags;
- CR Start: быстрый старт, минимальная настройка справочников, первая заявка, первый документ, простая финансовая сводка и обратные грузы;
- master-data registries;
- planning board;
- orders registry и selected order workspace;
- top-level monitoring: фильтры транспорта, карта, GPS/ГЛОНАСС connections, provider catalog и diagnostics;
- route templates, EDO, certificates и ETRN title actions;
- communication inbox, channel settings, rule tasks, assistant digests и chat workspace;
- documents, finance, reports, integrations, delivery providers и dead letters;
- admin entitlements, dynamic form policy, service users и billing plan;
- fuel demo, FMS exploitation/maintenance, loads marketplace/auctions/forwarding;
- support tickets, recovery jobs, notifications, audit, API log и diagnostics.

## Инварианты

- Web не хранит канонический domain state и не читает API internals напрямую.
- Все business actions идут через HTTP API на `:4100`.
- Browser storage хранит только session tokens и UI context для выбранной заявки.
- Новые пользовательские разделы должны попадать в `public/index.html`, `public/app.js`, этот индекс и профильный документ из `code/docs`.
