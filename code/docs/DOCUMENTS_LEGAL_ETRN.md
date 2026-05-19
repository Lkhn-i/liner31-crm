# Documents Legal ETRN

Stage 15 extends the `documents` bounded context with electronic transport waybills, participant titles, sandbox CAdES signatures and Astral EPD / GIS EPD status exchange.

## Ownership

- `apps/api/src/documents/types.ts` owns legal document contracts: certificates, ETRN, titles, legal signatures, signed locks and operator sends.
- `apps/api/src/documents/adapters.ts` owns sandbox adapters: `SandboxCadesSignatureAdapter` and `AstralEpdAdapter`.
- `apps/api/src/documents/store.ts` owns ETRN lifecycle, title signing, idempotent sends and status aggregation.
- `apps/api/src/documents/routes.ts` owns HTTP routes and permission checks.
- `core` owns users, files and `credentialsRef`. Certificate PINs and provider passwords are never returned.
- `tms` remains the source of the order. ETRN stores an immutable snapshot and does not mutate the order.

## Permissions

- `documents.read` - read certificates, ETRN state, events, sends and signed locks.
- `documents.certificates` - create and check certificates.
- `documents.etrn` - create ETRN packages for orders.
- `documents.sign` - sign titles and verify signatures.
- `documents.send` - send titles to the EPD operator and refresh provider statuses.

## API

Certificates:

- `GET /api/v1/documents/certificates`
- `POST /api/v1/documents/certificates`
- `POST /api/v1/documents/certificates/:certificateId/check`

ETRN:

- `GET /api/v1/documents/orders/:orderId/etrn`
- `POST /api/v1/documents/orders/:orderId/etrn`
- `GET /api/v1/documents/etrn/:etrnId`
- `GET /api/v1/documents/etrn/:etrnId/titles`
- `GET /api/v1/documents/etrn/:etrnId/events`
- `GET /api/v1/documents/etrn/:etrnId/sends`

Signing and operator exchange:

- `POST /api/v1/documents/etrn/:etrnId/titles/:titleId/sign`
- `POST /api/v1/documents/etrn/:etrnId/titles/:titleId/send`
- `POST /api/v1/documents/etrn/:etrnId/status`
- `POST /api/v1/documents/signatures/:signatureId/verify`
- `GET /api/v1/documents/:documentId/signed-locks`

## ETRN Lifecycle

1. A source order document is generated or supplied.
2. `createEtrn` creates one ETRN package and four title drafts: `shipper`, `carrier`, `consignee`, `driver`.
3. Each title is signed with an active certificate through sandbox CAdES.
4. The first successful signature creates a signed-document lock for the source document and file.
5. Signed titles are sent to `astral_epd` through an EDO connection.
6. Provider statuses are refreshed from Astral EPD / GIS EPD and mapped to title and ETRN aggregate statuses.

Aggregate status rules:

- any rejected title -> ETRN `rejected`
- all accepted titles -> ETRN `completed`
- some accepted titles -> ETRN `accepted`
- any sent title -> ETRN `sent`
- all signed titles -> ETRN `signed`
- draft titles prepared -> ETRN `titles_prepared`

## Invariants

- Certificate `pin` is converted to `credentialsRef` and is not returned.
- Duplicate certificate thumbprints are rejected per organization.
- A title can be signed once; repeated sign calls return the existing signature.
- Signed source documents get one lock per organization/document and that lock is not overwritten by later title signatures.
- EPD sends are idempotent by organization, ETRN, title, connection and idempotency key.
- Provider errors stay visible in send/title error fields and ETRN events.

## Current Limits

- CAdES is a deterministic sandbox adapter, not CryptoPro or a browser plugin.
- Astral EPD is a sandbox operator adapter, not a production IS EPD integration.
- Signed immutability is modeled as a logical lock in runtime and SQL. Production needs object-storage immutability or WORM retention policy.
- Provider polling is explicit through API calls; no scheduler is implemented yet.
