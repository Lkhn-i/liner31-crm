# Documents Basic

Stage 9 adds the first-release documents boundary without EDI, signatures or financial document accounting.

## Ownership

- `apps/api/src/documents/types.ts` owns document contracts.
- `apps/api/src/documents/store.ts` owns templates, generated documents, attachments, document status history and email log stubs.
- `apps/api/src/documents/routes.ts` owns HTTP routes and permission checks.
- `core` remains the owner of file metadata.
- `tms` remains the owner of orders, points, assignments and order lifecycle.
- `master-data` remains the owner of vehicles and drivers used in simple waybill content.
- `mobile-driver` remains the owner of driver photo upload metadata. Documents reads those photos through Core file metadata.

## Document Types

- `contract_request`: generated from a template and order snapshot.
- `waybill`: simple first-release waybill generated from order, assignment, driver and vehicle data.
- `attachment`: manually attached order file.
- `driver_photo`: mobile driver photo surfaced in the order documents contour.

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

## Permissions

- `documents.read`: read templates, order documents, files, status history and email logs.
- `documents.generate`: generate contract requests and waybills.
- `documents.manage`: create/update templates, attach files and change document statuses.
- `documents.send`: send documents through the email stub.

## Versioning

Each generated or attached order document has a `version`. Re-generating a document of the same type for the same order creates the next version and a new Core file metadata record. The old document content and `dataSnapshot` remain unchanged even if the source order changes later.

## Status Lifecycle

Supported document statuses:

- `draft`
- `generated`
- `attached`
- `approved`
- `sent`
- `signed`
- `archived`

Allowed transitions:

- `generated` -> `approved`, `sent`, `archived`
- `attached` -> `approved`, `sent`, `archived`
- `approved` -> `sent`, `signed`, `archived`
- `sent` -> `signed`, `archived`
- `signed` -> `archived`

Every status change appends a `DocumentStatusEvent`.

## Email Logging

The first release uses an `email_stub` provider. Sending validates the recipient, appends `DocumentEmailLog`, and moves the document to `sent`. Real SMTP, bounce tracking and EDI delivery are later integration stages.

## Driver Photo Integration

Driver photos uploaded by the mobile app create Core file records with `entityType = mobile_document_photo` and `entityId = orderId`. `DocumentsStore.listOrderFiles` includes those records as `source = mobile_driver`, so logisticians see them in the document contour without moving ownership out of the mobile module.

## Stage 23 Mobile Product Line

- Driver remains the capture surface for on-trip proof media and creates evidence through Core files first.
- `mobile-logist` should read the same document/file projections for review, forwarding and incident context instead of introducing a parallel mobile document store.
- `mobile-manager` should stay read-mostly and consume document state as part of operational summaries, not as a separate document owner.
- Binary media/object hardening is part of Stage 23 direction, but document ownership stays split between `mobile-driver`, `core/files` and `documents`.

## Stage 9 Limits

- Rendered files are HTML/text metadata records, not binary PDF/DOCX objects.
- Email delivery is stubbed.
- EDI and original tracking are added later in [Documents EDI Originals](DOCUMENTS_EDI_ORIGINALS.md).
- Digital signatures, invoices, acts, VAT and receivables logic are outside this stage.
