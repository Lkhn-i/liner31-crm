# Acceptance Checklist

- [x] Есть явная Windows x64 packaging command для desktop-клиента.
- [x] Build config выпускает NSIS installer как основной Windows artifact.
- [x] Installer config содержит app name `CargoRun Desktop`.
- [x] Installer config содержит стабильный `appId`.
- [x] Добавлена иконка приложения и установщика.
- [x] Добавлена генерация icon assets.
- [x] Добавлена ручная проверка обновлений.
- [x] Auto update отключен по умолчанию и включается явным feed URL.
- [x] Manual installer update остается fallback-путем.
- [x] Есть выделенная папка логов через Electron logs path.
- [x] Есть действие открытия папки логов.
- [x] Есть диагностика подключения и runtime-состояния.
- [x] Есть экспорт логов для поддержки.
- [x] Support export не запускается автоматически.
- [x] Support export редактирует распространенные секреты в логах.
- [x] Desktop installer/update/log слой не трогает API stores, БД, Redis, MinIO и document storage.
- [x] Добавлены automated tests для update flow, diagnostics и support export boundary.

## Проверено Локально

- [x] `npm run lint`
- [x] `npm test`
- [x] `./node_modules/.bin/electron --version`
- [x] `npm run desktop:icons`
- [x] `npm run desktop:pack`

## Требует Windows Проверки

- [ ] `npm run desktop:dist:win`
- [ ] fresh install на чистом Windows-профиле;
- [ ] upgrade поверх предыдущей версии без потери server URL;
- [ ] поведение при недоступном update feed;
- [ ] open logs folder и support export после установки.
