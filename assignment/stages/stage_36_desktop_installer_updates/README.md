# Этап 36 / LAN-10. Установщик и обновления desktop-клиента

## Цель

Довести desktop-клиент до installable Windows-формата: сборка, установщик, иконка, название, обновления, папка логов, диагностика подключения и экспорт логов для поддержки.

## Дерево Владения

```text
code/apps/desktop
├── build
│   ├── icon.ico
│   └── icon.png
├── main
│   ├── auto-update.mjs
│   ├── desktop-log.mjs
│   ├── main.mjs
│   └── support-diagnostics.mjs
├── renderer
│   └── connect.*
└── test
    ├── auto-update.test.mjs
    └── support-diagnostics.test.mjs
```

Граница не менялась: desktop устанавливается и обновляется как клиент, но не становится источником бизнес-данных, документов, прав доступа или очередей.

## Реализовано

- добавлены `electron-builder`, `electron-updater`, `electron-log`;
- настроены `productName = CargoRun Desktop` и `appId = ru.cargorun.desktop`;
- добавлена Windows x64 NSIS-конфигурация установщика;
- добавлена генерация `icon.png` и `icon.ico`;
- добавлены root-команды `desktop:icons`, `desktop:pack`, `desktop:dist`, `desktop:dist:win`;
- добавлен app user model id для Windows;
- добавлена папка логов через Electron logs path и `electron-log`;
- добавлена диагностика подключения, кэша, обновлений, версии и папки логов;
- добавлено открытие папки логов;
- добавлен экспорт support logs в выбранную пользователем папку;
- support export редактирует распространенные формы `password`, `token`, `cookie`, `Authorization`;
- добавлена ручная проверка обновлений;
- auto update выключен по умолчанию и включается только через `CARGORUN_DESKTOP_UPDATE_URL`;
- добавлены unit-тесты update config/service, diagnostics, log export и redaction.

## Команды

Из `code/`:

```bash
npm run desktop:icons
npm run desktop:pack
npm run desktop:dist:win
```

`desktop:pack` проверяет упаковку без installer. `desktop:dist:win` предназначен для Windows/CI окружения, где нужно валидировать реальный NSIS installer.

## Настройки Обновлений

```bash
CARGORUN_DESKTOP_UPDATE_URL=http://192.168.1.10/releases/cargorun-desktop/
CARGORUN_DESKTOP_AUTO_UPDATE=true
CARGORUN_DESKTOP_LOG_LEVEL=info
```

Если URL не задан, проверка обновлений возвращает понятное состояние "канал не настроен". Ручное обновление через новый installer остается fallback-путем.

## Не Входит В Этап

- macOS/Linux installer;
- MSI/GPO enterprise deployment;
- code signing procurement;
- автоматическая отправка логов в облако;
- перенос бизнес-логики в desktop;
- упаковка серверной БД, Redis, MinIO или документов в desktop installer.

## Проверки

```bash
npm run lint
npm test
./node_modules/.bin/electron --version
npm run desktop:icons
npm run desktop:pack
```

Локально эти проверки пройдены. `desktop:pack` собрал unpackaged desktop-приложение в `code/apps/desktop/dist/mac-arm64`.

Windows installer нужно дополнительно проверять на Windows:

```bash
npm run desktop:dist:win
```
