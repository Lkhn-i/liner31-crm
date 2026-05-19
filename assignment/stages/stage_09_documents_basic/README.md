# Этап 9. Документы первого релиза

## Цель

Закрыть базовую работу с документами без ЭДО и финансового контура: шаблоны, генерация договор-заявки, простой путевой лист, вложения по заявке, статусы и лог email-отправки.

## Дерево изменений

- `code/apps/api/src/documents`
  - Новый узел этапа.
  - Отвечает за шаблоны, документы заявки, версии, статусы, email-log и представление файлов заявки.
  - Публичный интерфейс: `DocumentsStore`, documents HTTP routes.
- `code/apps/api/src/core`
  - Владелец `file_records`, пользователей и metadata файлов.
  - Documents создает и читает файлы только через CoreStore.
- `code/apps/api/src/tms`
  - Владелец заявки, точек, назначений и цены заявки.
  - Documents читает order details через публичный `TmsStore`.
- `code/apps/api/src/master-data`
  - Источник водителя и автомобиля для простого путевого листа.
- `code/apps/api/src/mobile-driver`
  - Владелец raw photo-документов водителя.
  - Documents видит такие фото через Core file metadata `entityType = mobile_document_photo`.
- `code/packages/shared`
  - Добавлены права `documents.manage` и `documents.send` к существующим `documents.read` и `documents.generate`.
- `code/db/migrations`
  - Добавлена целевая SQL-схема этапа.

## Реализовано

- Шаблоны документов:
  - создание;
  - обновление;
  - версии шаблонов по `code`;
  - статусы `draft`, `active`, `archived`;
  - переменные из `{{path.to.value}}`.
- Генерация документов:
  - договор-заявка `contract_request`;
  - простой путевой лист `waybill`;
  - snapshot заявки, точек, назначения, водителя и ТС;
  - отдельная версия документа при каждой генерации.
- Файлы:
  - сгенерированный файл создается как Core file metadata `generated_document`;
  - ручное вложение создает `order_document`;
  - файл прошлой версии не перезаписывается при изменении заявки.
- Статусы документов:
  - `generated`, `attached`, `approved`, `sent`, `signed`, `archived`;
  - история переходов в `DocumentStatusEvent`;
  - блокировка неверных переходов.
- Email:
  - отправка через stub;
  - каждая отправка пишет `DocumentEmailLog`;
  - отправка переводит документ в `sent`.
- Фото водителя:
  - файлы `mobile_document_photo` видны в списке файлов заявки.

## API

- `GET /api/v1/documents/templates`
- `POST /api/v1/documents/templates`
- `PATCH /api/v1/documents/templates/:templateId`
- `GET /api/v1/documents/orders/:orderId`
- `GET /api/v1/documents/orders/:orderId/files`
- `POST /api/v1/documents/orders/:orderId/generate`
- `POST /api/v1/documents/orders/:orderId/waybill`
- `POST /api/v1/documents/orders/:orderId/attachments`
- `GET /api/v1/documents/:documentId`
- `POST /api/v1/documents/:documentId/status`
- `GET /api/v1/documents/:documentId/history`
- `POST /api/v1/documents/:documentId/email`
- `GET /api/v1/documents/:documentId/email-logs`

## Инварианты

- Документ всегда tenant-scoped через `organizationId`.
- Документ всегда принадлежит заявке.
- Генерация не мутирует старую версию: создается новый `OrderDocument.version` и новый `fileId`.
- Snapshot данных заявки хранится внутри документа и не меняется после редактирования заявки.
- Email-отправка всегда логируется.
- Documents не отправляет документы в ЭДО и не считает деньги: это будущие этапы.

## Результат

По заявке можно сформировать договор-заявку и путевой лист, прикрепить документ, увидеть версии и статусы, отправить документ email-stub и увидеть фото документов водителя в контуре файлов заявки.
