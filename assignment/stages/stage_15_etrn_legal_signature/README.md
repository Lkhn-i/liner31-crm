# Этап 15. ЭТрН и юридически значимая подпись

## Цель

Добавить юридический контур документов: ЭТрН, титулы участников, сертификаты, CAdES-подпись, отправку титулов оператору ИС ЭПД и хранение признака неизменяемости подписанного исходного документа.

## Формат этапа

Этап выполнен как расширение runtime-узла `documents`. Заказы остаются во владении `tms`, файлы и credentials reference остаются во владении `core`.

## Дерево изменений

- `code/apps/api/src/documents`
  - `types.ts` - сертификаты, ЭТрН, титулы, подписи, signed-lock, operator sends/events.
  - `adapters.ts` - sandbox CAdES и Astral EPD adapter.
  - `store.ts` - жизненный цикл ЭТрН, подписи, отправка и статусы.
  - `routes.ts` - публичные HTTP routes и permissions.
- `code/packages/shared`
  - Добавлены permissions `documents.certificates`, `documents.sign`, `documents.etrn`.
- `code/db`
  - Добавлена миграция `0017_etrn_legal_signature.sql`.
- `code/docs`
  - Добавлен модульный документ `DOCUMENTS_LEGAL_ETRN.md`.
- `code/apps/web`
  - Добавлен ручной сценарий: сертификат -> ЭТрН -> подпись -> Astral EPD -> статус -> lock.

## Runtime Interfaces

### Certificates

- `GET /api/v1/documents/certificates`
- `POST /api/v1/documents/certificates`
- `POST /api/v1/documents/certificates/:certificateId/check`

### ETRN

- `GET /api/v1/documents/orders/:orderId/etrn`
- `POST /api/v1/documents/orders/:orderId/etrn`
- `GET /api/v1/documents/etrn/:etrnId`
- `GET /api/v1/documents/etrn/:etrnId/titles`
- `GET /api/v1/documents/etrn/:etrnId/events`
- `GET /api/v1/documents/etrn/:etrnId/sends`

### Signing And EPD

- `POST /api/v1/documents/etrn/:etrnId/titles/:titleId/sign`
- `POST /api/v1/documents/etrn/:etrnId/titles/:titleId/send`
- `POST /api/v1/documents/etrn/:etrnId/status`
- `POST /api/v1/documents/signatures/:signatureId/verify`
- `GET /api/v1/documents/:documentId/signed-locks`

## Acceptance

- ЭТрН создается по заявке и исходному документу.
- Создаются 4 титула участников: грузоотправитель, перевозчик, грузополучатель, водитель.
- Сертификат хранит `credentialsRef`, а не PIN.
- Титул подписывается через CAdES sandbox, подпись проверяется.
- Источник получает signed-lock, который не перезаписывается следующими титулами.
- Титул отправляется в Astral EPD sandbox.
- Повторная отправка с тем же idempotency key не создает дубль.
- Статус `accepted` от оператора обновляет титул; все принятые титулы переводят ЭТрН в `completed`.

## Проверки

```bash
node --test code/apps/api/test/documents.test.ts
npm --prefix platform test
```
