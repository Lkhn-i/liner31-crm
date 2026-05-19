# Acceptance Checklist

- [x] Desktop переиспользует текущий web UI внутри Electron window.
- [x] Выбор сервера остается отдельным локальным экраном.
- [x] Web UI запускается в выделенной Electron session partition.
- [x] Смена сервера очищает desktop cookies/storage/cache.
- [x] Есть ручная очистка desktop-сессии.
- [x] Shell IPC не доступен удаленному web UI.
- [x] Навигация внутри окна ограничена выбранным server origin.
- [x] Внешние ссылки открываются вне Electron window.
- [x] Бизнес-логика не переносится в desktop.
- [x] Добавлены security boundary тесты.
