# Documents EDI Originals

Stage 14 extends the `documents` bounded context with EDI sending, Diadoc sandbox integration and original document delivery tracking.

## Ownership

- `apps/api/src/documents/types.ts` owns EDI/original tracking contracts.
- `apps/api/src/documents/adapters.ts` owns sandbox provider adapters: Diadoc, Russian Post and CDEK.
- `apps/api/src/documents/store.ts` owns provider connections, EDI sends, EDI status events, original deliveries and delivery history.
- `apps/api/src/documents/routes.ts` owns HTTP routes and permission checks.
- `tms` remains the owner of orders; Documents reads an order only to validate tenant/order ownership.
- `core` remains the owner of users, files and credentials references. Passwords are never returned, only `credentialsRef`.

## EDI Provider Connections

First provider:

- `diadoc`

API:

- `GET /api/v1/documents/edo/connections`
- `POST /api/v1/documents/edo/connections`
- `POST /api/v1/documents/edo/connections/:connectionId/test`

Connection fields:

- `provider`
- `name`
- `boxId`
- `baseUrl`
- `login`
- `credentialsRef`
- `status`
- `lastCheckedAt`
- `lastError`

## EDI Sending

API:

- `GET /api/v1/documents/:documentId/edo`
- `POST /api/v1/documents/:documentId/edo/send`
- `POST /api/v1/documents/:documentId/edo/status`
- `GET /api/v1/documents/:documentId/edo/history`

Provider statuses are stored separately from internal document statuses.

Mapping:

- `queued`, `sent`, `delivered` -> internal `sent`
- `signed` -> internal `signed`
- `rejected`, `failed` -> internal `rejected`

Sending uses an idempotency key. Repeating the same document/connection/key returns the existing send and does not create a duplicate provider send record.

## Original Delivery Tracking

Providers:

- `russian_post`
- `cdek`

API:

- `GET /api/v1/documents/orders/:orderId/originals`
- `GET /api/v1/documents/:documentId/originals`
- `POST /api/v1/documents/:documentId/originals`
- `POST /api/v1/documents/originals/:deliveryId/refresh`
- `GET /api/v1/documents/originals/:deliveryId/history`

Each original delivery stores:

- provider
- tracking number
- planned delivery date
- current status
- last provider status timestamp
- provider error if refresh fails
- append-only status history

`provider + trackingNumber` is unique inside an organization, matching the SQL model and preventing two delivery records for the same physical original.

## Status Lifecycle

Stage 14 adds `rejected` to `OrderDocumentStatus`.

Allowed additional transitions:

- `generated` -> `rejected`
- `attached` -> `rejected`
- `approved` -> `rejected`
- `sent` -> `rejected`
- `rejected` -> `sent`, `archived`

Signed documents are not downgraded by later provider failures.

## Errors

Provider failures do not hide the cause:

- EDI send/status failure is returned in `EdoDocumentSend.errorMessage`.
- Original tracking failure is returned in `OriginalDelivery.errorMessage`.
- EDI and delivery events keep the provider message and details.

## Current Limits

- Diadoc, Russian Post and CDEK are sandbox adapters, not production SDK clients.
- There is no scheduler yet; provider statuses are refreshed through explicit API calls.
- Legal ETRN, certificates, CAdES sandbox and Astral EPD status exchange are covered by `DOCUMENTS_LEGAL_ETRN.md`.
