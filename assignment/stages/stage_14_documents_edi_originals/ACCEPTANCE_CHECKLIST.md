# Acceptance Checklist

- [x] Диадок connection хранит `credentialsRef`, а не пароль.
- [x] Диадок connection можно проверить через sandbox adapter.
- [x] Документ отправляется в ЭДО через `POST /api/v1/documents/:documentId/edo/send`.
- [x] Повторная отправка с тем же idempotency key возвращает существующий send.
- [x] Provider statuses `sent`, `signed`, `rejected`, `failed` маппятся во внутренние статусы документа.
- [x] Provider error сохраняется в `EdoDocumentSend.errorMessage` и EDI history.
- [x] Оригинал документа можно трекать через `russian_post`.
- [x] Оригинал документа можно трекать через `cdek`.
- [x] `provider + trackingNumber` не дублируется в runtime и SQL.
- [x] История статусов отправления append-only и доступна через API.
- [x] Плановая дата доставки оригинала сохраняется.
- [x] Добавлена миграция `0016_documents_edi_originals.sql` и обновлен `code/db/index.md`.
- [x] Web shell содержит ручной сценарий создания документа, отправки в Диадок и трекинга оригинала.

## Проверка

```bash
node --test code/apps/api/test/documents.test.ts
npm --prefix code/apps/api test
```
