# 07. API Contract Draft

## Общие правила API

Base URL:

- `/api/v1`

Формат:

- JSON.
- UTC timestamps в ISO 8601.
- Pagination: `limit`, `cursor` или `page`.
- Filtering через query params.
- Ошибки в едином формате.

Auth:

- `Authorization: Bearer <token>`.
- Mobile clients используют тот же token flow, но с device registration.
- Integration users используют scoped API keys или client credentials.

Error format:

```json
{
  "error": {
    "code": "ORDER_INVALID_STATUS",
    "message": "Заявку нельзя завершить из текущего статуса",
    "details": {
      "currentStatus": "draft"
    },
    "requestId": "req_123"
  }
}
```

Idempotency:

- `Idempotency-Key` header для create/update external operations.
- `clientActionId` для mobile offline actions.
- `externalId` для integration imports.

## Auth API

```http
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
POST /api/v1/auth/password/reset/request
POST /api/v1/auth/password/reset/confirm
GET  /api/v1/me
```

## Organizations and users

```http
GET    /api/v1/organizations/current
PATCH  /api/v1/organizations/current

GET    /api/v1/users
POST   /api/v1/users
GET    /api/v1/users/{id}
PATCH  /api/v1/users/{id}
POST   /api/v1/users/{id}/disable

GET    /api/v1/roles
POST   /api/v1/roles
PATCH  /api/v1/roles/{id}
GET    /api/v1/permissions
```

## Master Data API

Vehicles:

```http
GET    /api/v1/vehicles
POST   /api/v1/vehicles
GET    /api/v1/vehicles/{id}
PATCH  /api/v1/vehicles/{id}
POST   /api/v1/vehicles/{id}/archive
```

Drivers:

```http
GET    /api/v1/drivers
POST   /api/v1/drivers
GET    /api/v1/drivers/{id}
PATCH  /api/v1/drivers/{id}
POST   /api/v1/drivers/{id}/archive
```

Trailers:

```http
GET    /api/v1/trailers
POST   /api/v1/trailers
GET    /api/v1/trailers/{id}
PATCH  /api/v1/trailers/{id}
POST   /api/v1/trailers/{id}/archive
```

Counterparties:

```http
GET    /api/v1/counterparties
POST   /api/v1/counterparties
GET    /api/v1/counterparties/{id}
PATCH  /api/v1/counterparties/{id}
POST   /api/v1/counterparties/{id}/points
```

Import/export:

```http
POST   /api/v1/import/vehicles/excel
POST   /api/v1/import/drivers/excel
POST   /api/v1/import/orders/excel
GET    /api/v1/import-jobs/{id}
GET    /api/v1/export/templates/{entityType}
```

## Orders API

```http
GET    /api/v1/orders
POST   /api/v1/orders
GET    /api/v1/orders/{id}
PATCH  /api/v1/orders/{id}
POST   /api/v1/orders/{id}/copy
POST   /api/v1/orders/{id}/ready
POST   /api/v1/orders/{id}/start
POST   /api/v1/orders/{id}/cancel
POST   /api/v1/orders/{id}/complete
POST   /api/v1/orders/{id}/return-to-draft
GET    /api/v1/orders/{id}/history
```

Order points:

```http
GET    /api/v1/orders/{id}/points
POST   /api/v1/orders/{id}/points
PATCH  /api/v1/orders/{id}/points/{pointId}
DELETE /api/v1/orders/{id}/points/{pointId}
POST   /api/v1/orders/{id}/points/reorder
```

Assignments:

```http
GET    /api/v1/orders/{id}/assignments
POST   /api/v1/orders/{id}/assignments
PATCH  /api/v1/orders/{id}/assignments/{assignmentId}
GET    /api/v1/availability/vehicles
GET    /api/v1/availability/drivers
```

Sample create order:

```json
{
  "customerId": "cnt_123",
  "plannedStartAt": "2026-05-15T06:00:00Z",
  "plannedEndAt": "2026-05-16T18:00:00Z",
  "cargo": {
    "name": "Паллетный груз",
    "weightKg": 12000,
    "volumeM3": 40
  },
  "points": [
    {
      "type": "loading",
      "addressText": "Москва, пример 1",
      "plannedArrivalFrom": "2026-05-15T06:00:00Z",
      "plannedArrivalTo": "2026-05-15T09:00:00Z"
    },
    {
      "type": "unloading",
      "addressText": "Санкт-Петербург, пример 2",
      "plannedArrivalFrom": "2026-05-16T09:00:00Z",
      "plannedArrivalTo": "2026-05-16T18:00:00Z"
    }
  ]
}
```

## Routing API

```http
POST /api/v1/geocode
POST /api/v1/routes/calculate
GET  /api/v1/orders/{id}/routes
POST /api/v1/orders/{id}/routes/{routeVersionId}/approve
POST /api/v1/orders/{id}/routes/{routeVersionId}/manual-edit
```

Sample route request:

```json
{
  "points": [
    { "lat": 55.7558, "lon": 37.6173 },
    { "lat": 59.9343, "lon": 30.3351 }
  ],
  "vehicleProfile": {
    "weightKg": 20000,
    "heightM": 4.0,
    "avoidTolls": false
  }
}
```

## Tracking API

Telemetry ingest:

```http
POST /api/v1/telemetry/{syncSystemId}/points
POST /api/v1/telemetry/{syncSystemId}/points/batch
GET  /api/v1/vehicles/{id}/track?from=&to=
GET  /api/v1/orders/{id}/track
```

Sample point:

```json
{
  "externalVehicleId": "veh_1c_100",
  "eventTime": "2026-05-15T10:10:00Z",
  "lat": 55.7,
  "lon": 37.6,
  "speed": 62,
  "heading": 12,
  "accuracy": 15,
  "sensors": {
    "fuelLevelLiters": 320
  }
}
```

## Execution API

```http
GET  /api/v1/orders/{id}/execution
GET  /api/v1/orders/{id}/incidents
POST /api/v1/orders/{id}/incidents/{incidentId}/acknowledge
POST /api/v1/orders/{id}/incidents/{incidentId}/resolve
GET  /api/v1/orders/{id}/eta
```

## Mobile Driver API

```http
GET  /api/v1/mobile/driver/orders
GET  /api/v1/mobile/driver/orders/{id}
POST /api/v1/mobile/driver/orders/{id}/actions
POST /api/v1/mobile/driver/location
POST /api/v1/mobile/driver/documents
POST /api/v1/mobile/devices/register
```

Sample mobile action:

```json
{
  "clientActionId": "phone-123-action-456",
  "action": "arrived_loading",
  "orderPointId": "op_123",
  "clientCreatedAt": "2026-05-15T08:01:00Z",
  "location": {
    "lat": 55.7,
    "lon": 37.6,
    "accuracy": 20
  }
}
```

## Documents API

```http
GET    /api/v1/document-templates
POST   /api/v1/document-templates
GET    /api/v1/orders/{id}/documents
POST   /api/v1/orders/{id}/documents/generate
POST   /api/v1/orders/{id}/documents/upload
POST   /api/v1/documents/{documentId}/send-email
GET    /api/v1/documents/{documentId}/files/{fileId}
```

## Finance API

```http
GET   /api/v1/orders/{id}/finance
PATCH /api/v1/orders/{id}/price
POST  /api/v1/orders/{id}/expenses
GET   /api/v1/invoices
POST  /api/v1/orders/{id}/invoices
PATCH /api/v1/invoices/{id}
POST  /api/v1/invoices/{id}/payments
GET   /api/v1/receivables
```

## Reports API

```http
GET  /api/v1/reports
POST /api/v1/reports/{code}/run
GET  /api/v1/report-runs/{id}
GET  /api/v1/report-runs/{id}/download
```

Report codes MVP:

- `orders_registry`.
- `plan_fact`.
- `drivers`.
- `counterparties`.
- `logisticians`.
- `receivables`.

## Integrations API

```http
GET    /api/v1/sync-systems
POST   /api/v1/sync-systems
GET    /api/v1/sync-systems/{id}
PATCH  /api/v1/sync-systems/{id}
POST   /api/v1/sync-systems/{id}/test
GET    /api/v1/integration-jobs
GET    /api/v1/integration-jobs/{id}
POST   /api/v1/integration-jobs/{id}/retry
GET    /api/v1/external-mappings
```

## Events draft

Domain events:

- `order.created`.
- `order.updated`.
- `order.status_changed`.
- `order.assigned`.
- `route.calculated`.
- `driver.action_received`.
- `telemetry.point_received`.
- `execution.incident_opened`.
- `execution.incident_closed`.
- `document.generated`.
- `document.sent`.
- `integration.job_finished`.

Event envelope:

```json
{
  "eventId": "evt_123",
  "eventType": "order.status_changed",
  "organizationId": "org_123",
  "occurredAt": "2026-05-15T10:00:00Z",
  "payload": {},
  "metadata": {
    "source": "mobile",
    "actorId": "usr_123",
    "requestId": "req_123"
  }
}
```

## Что уточнить перед реализацией

- REST или GraphQL для web UI.
- Формат cursor pagination.
- Тип ID: UUID/ULID.
- Money representation: integer minor units or decimal.
- OpenAPI generation process.
- API versioning policy для mobile.
