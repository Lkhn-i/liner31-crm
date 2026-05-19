# Acceptance Checklist

- [x] Водитель может войти в mobile driver по отдельному endpoint.
- [x] Пользователь без роли driver не проходит mobile driver login.
- [x] Водитель видит только назначенные ему рейсы.
- [x] Карточка рейса содержит точки маршрута и навигационные ссылки.
- [x] Мобильный статус меняет статус заявки через TMS.
- [x] Мобильный статус записывается в отдельное событие.
- [x] Координата с телефона попадает в tracking и трек заказа.
- [x] Фото документа создает file metadata и привязку к заказу.
- [x] Сообщение водителя сохраняется в mobile chat и уведомляет логистов.
- [x] Push subscription регистрируется и обновляется по deviceId.
- [x] Есть API/store тесты на ключевые сценарии этапа.

## Verification Commands

```bash
npm run lint
npm test
npm run migrate:list
npm run health:local
```
