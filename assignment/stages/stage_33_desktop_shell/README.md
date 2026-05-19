# Этап 33 / LAN-07. Desktop Shell

## Цель

Создать первый установленный desktop-клиент для локальной сети без переноса бизнес-логики на рабочие станции.

Desktop на этом этапе является оболочкой: он запускается как Electron-приложение, показывает экран подключения, проверяет локальный сервер и открывает текущий web-интерфейс внутри окна приложения.

## Реализовано

- добавлен Electron entrypoint в `code/apps/desktop/main/main.mjs`;
- добавлен preload-слой с узким allowlist IPC API;
- добавлен экран подключения в `code/apps/desktop/renderer`;
- адрес web shell сохраняется в Electron `userData`;
- проверка сервера выполняет запросы к `/health`, `/api/v1/client/contract` и `/`;
- если введен API-only адрес без web shell, desktop показывает ошибку;
- добавлена команда `npm run dev:desktop`;
- добавлены тесты `code/apps/desktop/test/server-connection.test.mjs`;
- обновлены `.env.example`, runtime-документы и навигация.

## Не входит в этап

- перенос бизнес-логики в desktop;
- прямой доступ desktop к PostgreSQL, Redis, MinIO/S3 или файловому хранилищу документов;
- offline-first режим;
- packaging installer;
- secure OS token store implementation.

## Команды

Из `code/`:

```bash
npm run dev:api
npm run dev:web
npm run dev:desktop
npm run lint
npm test
```

## Tree Boundary

`apps/desktop/main` владеет Electron lifecycle, окном, IPC и проверкой сервера.

`apps/desktop/renderer` владеет только экраном подключения и не получает Node.js доступ.

`apps/desktop/src` сохраняет API-only адаптер и конфиг-guard для будущих desktop-сценариев.

Сервер остается source of truth для заказов, документов, финансов, прав и аудита.
