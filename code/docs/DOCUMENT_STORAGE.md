# Document Storage

## Purpose

Документы не хранятся на рабочих компьютерах сотрудников как источник истины. Desktop-клиент может держать только локальный кэш уже открытых файлов. Основное хранилище документов принадлежит локальному серверу.

## Ownership Tree

```text
document storage
├── server API
│   ├── file metadata and access policy
│   ├── document attachment endpoints
│   └── content download endpoints
├── server storage adapter
│   ├── memory adapter for tests
│   ├── local-storage adapter for office server
│   └── s3-storage adapter boundary for future implementation
└── desktop client
    └── local cache of opened documents only
```

## Runtime Contract

- documents are attached through `/api/v1/documents/orders/:orderId/attachments`;
- generated documents and legal documents are created by server-side document workflows;
- generic `/api/v1/files` rejects document-owned entity types;
- file content is read through API only;
- every content read checks organization scope and server-side permissions;
- desktop does not read PostgreSQL, Redis, MinIO or local server folders directly.

## Storage Modes

`CARGORUN_DOCUMENT_STORAGE_MODE` controls payload storage:

- `memory` - tests and safe local-dev default;
- `local` - local server filesystem storage under `CARGORUN_DOCUMENT_STORAGE_DIR`;
- `s3` - reserved adapter boundary for future S3-compatible storage implementation.

Legacy `CARGORUN_OBJECT_STORAGE_MODE=file` still maps to `local` for compatibility.

Example for local office server:

```bash
CARGORUN_DOCUMENT_STORAGE_MODE=local
CARGORUN_DOCUMENT_STORAGE_DIR=.liner31-crm-data/documents
```

## API Rules

Allowed document payload entrypoints:

- document attachment API;
- document generation API;
- mobile driver document photo API;
- legal signature/ETRN server workflow.

Rejected generic file entities:

- `generated_document`;
- `order_document`;
- `mobile_document_photo`;
- `document`;
- `certificate`;
- `etrn`;
- `etrn_title`;
- `legal_signature`.

## Desktop Cache Rules

Desktop cache may store:

- recently opened document bytes;
- preview thumbnails;
- checksum/etag metadata;
- last-opened timestamps.

Desktop cache must not store:

- canonical document metadata;
- permissions;
- audit history;
- primary document repository;
- files that have not been received through the authenticated API.

Cache invalidation must be driven by server metadata such as file id, storage key, updated timestamp or a future checksum field.

## Future S3 Adapter

The file-storage interface is intentionally storage-provider-neutral. A future `s3-storage` adapter should implement the same `put/get` contract and keep all access checks in the API layer. S3/MinIO credentials must stay on the server and must never be shipped to desktop, web or mobile clients.
