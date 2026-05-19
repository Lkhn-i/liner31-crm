# Apps Index

`apps` содержит пользовательские и сервисные entrypoints.

## Узлы

- [API](api/index.md) - HTTP API, доменные modules, tests.
- [Worker](worker/) - фоновые server-side jobs.
- [Web](web/index.md) - операторский web-кабинет поверх публичного API.
- [Mobile](mobile/) - водительский mobile shell и API proxy.
- [Desktop](desktop/index.md) - Electron installed LAN client shell that opens web UI, keeps read-only offline cache, owns installer/log/update support and talks only through public server contracts.

## Границы

- API владеет серверной бизнес-логикой.
- Worker запускается рядом с API и не входит в пользовательские клиенты.
- Web, Mobile и Desktop вызывают API, но не дублируют domain state.
- Desktop открывает web shell внутри приложения, может читать локальный snapshot при недоступном сервере и владеет client-side packaging/supportability, но не переносит бизнес-логику на рабочую станцию.
- Общие типы выносятся в `../packages/shared`, если они нужны нескольким приложениям.
