# Этап 34 / LAN-08. Desktop Web Wrapper

## Цель

Оформить desktop-приложение как безопасную обертку над текущим web-интерфейсом, чтобы не писать новый операторский UI с нуля.

Целевая модель:

```text
Desktop shell
├── выбор сервера
├── безопасная сессия
├── окно приложения
└── внутри - текущий web UI
```

## Реализовано

- текущий web UI продолжает открываться внутри Electron `BrowserWindow`;
- desktop использует отдельную persistent session partition `persist:cargorun-desktop-shell`;
- при смене сервера desktop очищает cookies, localStorage, IndexedDB, CacheStorage, service workers и cache;
- экран подключения может вручную очистить desktop-сессию;
- shell IPC доступен только локальному `file://` экрану подключения;
- загруженный web UI не получает `window.cargorunDesktop`;
- навигация внутри окна ограничена выбранным web shell origin;
- внешние HTTP/HTTPS/mailto ссылки открываются через системный браузер;
- добавлены unit-тесты security boundary.

## Не входит в этап

- новый desktop-native интерфейс;
- перенос бизнес-логики из web/API;
- хранение primary документов или БД на рабочей станции;
- OS secure token vault для native API-клиента;
- offline-first режим.

## Проверки

Из `code/`:

```bash
npm run lint
npm test
./node_modules/.bin/electron --version
```

## Boundary Decision

На этом этапе безопасная сессия desktop - это web shell cookie/storage внутри выделенной Electron partition. Bearer/refresh tokens не попадают в renderer. Native `DesktopApiClient` остается подготовленным API-only адаптером, но не используется как основной UI runtime до появления OS secure store.
