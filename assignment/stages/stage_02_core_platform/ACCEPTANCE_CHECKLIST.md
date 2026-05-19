# Acceptance Checklist

## Этап 2

- [x] Реализовано создание организации.
- [x] Реализован login.
- [x] Реализован refresh token.
- [x] Реализован logout.
- [x] Реализован current user endpoint.
- [x] Реализованы пользователи.
- [x] Реализовано отключение пользователя.
- [x] Реализованы приглашения.
- [x] Реализованы роли и permissions.
- [x] Реализована проверка permissions на API routes.
- [x] Реализован tenant isolation.
- [x] Реализован audit log.
- [x] Реализованы feature flags.
- [x] Реализованы file metadata records.
- [x] Реализованы internal notifications.
- [x] Добавлены SQL migrations.
- [x] Добавлены tests.
- [x] Добавлена документация.

## Подтверждено тестами

- [x] Admin может войти и получает permissions.
- [x] Пользователи ограничены своей организацией.
- [x] Logistician не имеет `users.create`.
- [x] Disabled user не может использовать старый access token.
- [x] Audit log фиксирует создание пользователя.
- [x] Feature flags ограничены организацией.

## Ограничения этапа

- [ ] Нет реального persistence runtime.
- [ ] Нет email-отправки приглашений.
- [ ] Нет binary upload в object storage.
- [ ] Нет production password policy.
- [ ] Нет 2FA.

Эти ограничения допустимы для этапа 2 и должны быть закрыты в последующих этапах перед production.
