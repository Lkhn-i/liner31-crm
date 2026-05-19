# Этап 31 / LAN-04. Отдельное хранение документов

## Цель

Оформить документы как отдельный серверный storage-контур: рабочие компьютеры сотрудников могут хранить только локальный кэш, а основное хранилище документов остается на локальном сервере.

## Tree Ownership

```text
code/apps/api/src
├── core
│   ├── file-storage.ts      # adapter interface and memory/local/s3 boundary
│   ├── object-storage.ts    # backward-compatible exports
│   ├── store.ts             # file metadata and server-side access checks
│   └── routes.ts            # generic file API restrictions
└── documents
    ├── store.ts             # document-owned file creation through domain workflow
    ├── routes.ts            # document attachment API
    └── types.ts             # attachment payload contract
```

## Что Реализовано

- Выделен файловый слой `core/file-storage.ts`.
- Добавлен `LocalFileStorage` adapter для серверного local-storage.
- Добавлен `S3FileStorage` boundary как будущий adapter без клиентских секретов.
- Старый `object-storage.ts` сохранен как совместимый facade для тестов и старых импортов.
- `CARGORUN_DOCUMENT_STORAGE_MODE` и `CARGORUN_DOCUMENT_STORAGE_DIR` добавлены в `.env.example`.
- Generic `/api/v1/files` больше не принимает document-owned `entityType`.
- Документы прикрепляются через `/api/v1/documents/orders/:orderId/attachments`.
- Attachment API принимает `base64` payload и сохраняет контент через серверный storage layer.
- `readFileContent` проверяет организацию и права на сервере; document-owned entity types читаются по `documents.read`.
- Desktop cache-only правило оформлено в runtime-документации.

## Acceptance Criteria

- Desktop не является source of truth для документов.
- Документный файл нельзя загрузить напрямую через generic files API.
- Документ можно прикрепить через documents API.
- Контент документа читается только через API и только после server-side permission check.
- Local adapter хранит payload независимо от filename и не позволяет path traversal.
- S3-compatible storage может быть добавлен как новый adapter без изменения API-контракта.

## Verification

Проверки этапа:

```bash
npm run lint
npm test
```
