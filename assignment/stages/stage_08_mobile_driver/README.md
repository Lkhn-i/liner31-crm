# Этап 8. Мобильное приложение водителя

## Цель

Дать водителю отдельный мобильный контур: вход, список назначенных рейсов, карточку рейса, смену статусов, координаты, фото документов, чат с диспетчером и push-заглушку.

## Дерево изменений

- `code/apps/api/src/mobile-driver`
  - Новый узел этапа.
  - Отвечает за водительский профиль, назначенные рейсы, мобильные статусы, координаты, фото-документы, чат, push и ссылки навигации.
  - Публичный интерфейс: `MobileDriverStore`, mobile driver HTTP routes.
- `code/apps/mobile`
  - Водительский shell и same-origin proxy на API.
- `code/apps/api/src/core`
  - Демо-пользователь водителя и права mobile driver.
  - Источник файлов, уведомлений, пользователей и сессий.
- `code/apps/api/src/master-data`
  - Демо-водитель связан с `usr_demo_driver`.
- `code/apps/api/src/tms`
  - Источник заявок, точек, назначений и истории статусов.
- `code/apps/api/src/tracking`
  - Принимает мобильные координаты через публичный ingest.
- `code/apps/api/src/routing`
  - Источник маршрутов, геозон и навигационных координат.
- `code/apps/api/src/execution-control`
  - Источник сводки по событиям, ETA и инцидентам рейса.
- `code/packages/shared`
  - Добавлены права `mobile_driver.*`.

## Реализовано

- Мобильная авторизация водителя:
  - отдельный endpoint входа;
  - проверка роли `driver`;
  - проверка связанного активного профиля водителя.
- Список назначенных рейсов:
  - водитель видит только заявки, где есть assignment на его `driverId`;
  - карточка содержит заказ, назначение, ТС, следующую точку, маршрут и навигационные ссылки.
- Детальная карточка рейса:
  - точки;
  - назначения;
  - версии маршрута;
  - геозоны;
  - execution summary;
  - мобильные статусы;
  - фото документов;
  - чат.
- Смена статусов из мобильного приложения:
  - `start`, `arrive_loading`, `loaded`, `in_transit`, `arrive_unloading`, `unloaded`, `complete`;
  - запись `MobileStatusEvent`;
  - запись в историю TMS;
  - уведомление логистам.
- Координаты:
  - отправка координат с устройства;
  - привязка к заказу, ТС, пользователю водителя и deviceId;
  - попадание в трек заказа через tracking.
- Фото документов:
  - создание file metadata;
  - создание `mobile_document_photo`;
  - привязка к заказу и опционально к точке;
  - уведомление логистам.
- Чат:
  - сообщение водителя по заказу;
  - запись мобильного сообщения;
  - дублирование в комментарий TMS;
  - уведомление логистам.
- Push:
  - регистрация подписки устройства;
  - in-memory/SQL-ready модель push notifications.
- Mobile shell:
  - login form;
  - список рейсов;
  - карточка рейса;
  - кнопки статусов;
  - форма координат;
  - форма фото-документа;
  - чат;
  - регистрация push.

## API

- `POST /api/v1/mobile/auth/login`
- `GET /api/v1/mobile/driver/trips`
- `GET /api/v1/mobile/driver/trips/:orderId`
- `POST /api/v1/mobile/driver/trips/:orderId/status`
- `POST /api/v1/mobile/driver/location`
- `GET /api/v1/mobile/driver/trips/:orderId/documents/photos`
- `POST /api/v1/mobile/driver/trips/:orderId/documents/photos`
- `GET /api/v1/mobile/driver/trips/:orderId/chat`
- `POST /api/v1/mobile/driver/trips/:orderId/chat`
- `POST /api/v1/mobile/driver/push/register`
- `GET /api/v1/mobile/driver/push/notifications`

## Инварианты

- Пользователь без роли `driver` не может войти в mobile driver.
- Driver user должен быть связан с активной записью водителя в master data.
- Водитель не может читать или менять рейс, который ему не назначен.
- Мобильная координата проходит через Tracking, а не записывается в TMS напрямую.
- Мобильный статус меняет заявку только через TMS state machine.
- Файл документа создается через Core file metadata.
- Mobile module не владеет маршрутами, геозонами, телематикой или заявками.

## Результат

Водительский онлайн-контур работает end-to-end на уровне API/store и локального mobile shell. Диспетчер получает статусы, документы, координаты и сообщения через существующие платформенные узлы.
