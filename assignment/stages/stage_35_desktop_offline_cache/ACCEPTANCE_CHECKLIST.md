# Acceptance Checklist

- [x] Desktop имеет read-only локальный кэш.
- [x] Кэш справочников включает ТС, прицепы, водителей, контрагентов и адреса.
- [x] Кэш последних заявок ограничен понятным лимитом.
- [x] Кэш документов хранит metadata, а не primary payload.
- [x] Есть отдельный экран просмотра офлайн-кэша.
- [x] Экран подключения показывает наличие кэша и умеет его открыть.
- [x] Обновление кэша идет только через allowlisted `GET` routes.
- [x] Кэш использует HttpOnly web-сессию из Electron partition, не renderer token storage.
- [x] Кэш не содержит очередь офлайн-мутаций.
- [x] Смена сервера и очистка desktop-сессии удаляют кэш.
- [x] Покрыты тестами allowlist, persistence, snapshot counts and no-mutations rule.
