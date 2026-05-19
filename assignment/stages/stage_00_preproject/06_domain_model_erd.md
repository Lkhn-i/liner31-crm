# 06. Domain Model ERD Draft

## Назначение

Это черновая модель данных для MVP. Она не заменяет полноценное проектирование БД, но задает границы сущностей и связи между модулями.

## Mermaid ERD

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : has
    ORGANIZATION ||--o{ LEGAL_ENTITY : has
    ORGANIZATION ||--o{ VEHICLE : owns
    ORGANIZATION ||--o{ TRAILER : owns
    ORGANIZATION ||--o{ DRIVER : employs
    ORGANIZATION ||--o{ COUNTERPARTY : works_with
    ORGANIZATION ||--o{ ORDER : owns
    ORGANIZATION ||--o{ SYNC_SYSTEM : configures

    USER }o--o{ ROLE : assigned
    ROLE }o--o{ PERMISSION : grants

    VEHICLE ||--o{ VEHICLE_TRACKER_BINDING : has
    TRACKER ||--o{ VEHICLE_TRACKER_BINDING : bound_to
    VEHICLE ||--o{ ORDER_ASSIGNMENT : assigned
    TRAILER ||--o{ ORDER_ASSIGNMENT : assigned
    DRIVER ||--o{ ORDER_ASSIGNMENT : assigned

    COUNTERPARTY ||--o{ COUNTERPARTY_POINT : has
    COUNTERPARTY_POINT }o--|| ADDRESS : located_at
    ADDRESS ||--o{ GEOPOINT : resolved_to

    ORDER ||--o{ ORDER_POINT : has
    ORDER ||--o{ ORDER_CARGO : carries
    ORDER ||--o{ ORDER_ASSIGNMENT : uses
    ORDER ||--o{ ORDER_STATUS_EVENT : changes
    ORDER ||--o{ ROUTE_VERSION : routes
    ORDER ||--o{ DOCUMENT : documents
    ORDER ||--o{ EXPENSE : expenses
    ORDER ||--o{ INVOICE : invoices
    ORDER ||--o{ INCIDENT : incidents

    ORDER_POINT }o--|| ADDRESS : address
    ORDER_POINT }o--o| GEOFENCE : controls

    ROUTE_VERSION ||--o{ ROUTE_POINT : contains
    ROUTE_VERSION ||--o{ ETA_SNAPSHOT : predicts

    VEHICLE ||--o{ TRACK_POINT : produces
    TRACKER ||--o{ TELEMETRY_RAW_MESSAGE : receives
    TELEMETRY_RAW_MESSAGE ||--o| TRACK_POINT : normalized_to
    TRACK_POINT }o--o| ORDER : matched_to

    INCIDENT }o--|| ORDER : belongs_to
    INCIDENT }o--o| ORDER_POINT : related_to

    DOCUMENT }o--|| DOCUMENT_TEMPLATE : generated_from
    DOCUMENT ||--o{ DOCUMENT_FILE : has
    DOCUMENT ||--o{ EMAIL_DELIVERY : sent_by
    INVOICE ||--o{ PAYMENT : paid_by

    SYNC_SYSTEM ||--o{ INTEGRATION_JOB : runs
    SYNC_SYSTEM ||--o{ EXTERNAL_MAPPING : maps
    INTEGRATION_JOB ||--o{ INTEGRATION_JOB_RECORD : contains
```

Примечание: ERD является черновиком для обсуждения границ сущностей. Перед миграциями нужно уточнить типы полей, индексы и правила хранения геометрии.

## Core entities

### Organization

Поля:

- `id`.
- `name`.
- `status`.
- `timezone`.
- `defaultCurrency`.
- `createdAt`.
- `updatedAt`.

Связи:

- users.
- legal entities.
- all domain data.

### User

Поля:

- `id`.
- `organizationId`.
- `email`.
- `phone`.
- `fullName`.
- `status`.
- `lastLoginAt`.

Связи:

- roles.
- audit logs.

### Role / Permission

Поля:

- `id`.
- `organizationId` nullable for system roles.
- `name`.
- `code`.
- `permissions`.

## Master data entities

### Vehicle

Поля:

- `id`.
- `organizationId`.
- `plateNumber`.
- `vin`.
- `brand`.
- `model`.
- `vehicleType`.
- `capacityKg`.
- `volumeM3`.
- `status`.
- `externalMappings`.

### Trailer

Поля:

- `id`.
- `organizationId`.
- `plateNumber`.
- `type`.
- `capacityKg`.
- `volumeM3`.
- `status`.

### Driver

Поля:

- `id`.
- `organizationId`.
- `userId` optional.
- `fullName`.
- `phone`.
- `licenseNumber`.
- `status`.
- `externalMappings`.

### Counterparty

Поля:

- `id`.
- `organizationId`.
- `name`.
- `inn`.
- `kpp`.
- `type`: `shipper`, `consignee`, `carrier`, `customer`, `supplier`.
- `status`.

### Address / GeoPoint / Geofence

`Address`:

- normalized address text.
- original address text.
- country/region/city/street fields if available.

`GeoPoint`:

- lat.
- lon.
- source.
- confidence.

`Geofence`:

- type: circle/polygon.
- center/radius or geometry.
- purpose: order point, custom point, danger zone.

## TMS entities

### Order

Поля:

- `id`.
- `organizationId`.
- `number`.
- `source`: `manual`, `erp`, `api`, `excel`.
- `status`.
- `customerId`.
- `responsibleLogisticianId`.
- `plannedStartAt`.
- `plannedEndAt`.
- `price`.
- `currency`.
- `vatMode`.
- `createdAt`.
- `updatedAt`.

### OrderPoint

Поля:

- `id`.
- `orderId`.
- `type`: `loading`, `unloading`, `intermediate`, `customs`, `border`.
- `sequence`.
- `addressId`.
- `plannedArrivalFrom`.
- `plannedArrivalTo`.
- `actualArrivalAt`.
- `actualDepartureAt`.
- `status`.
- `contactName`.
- `contactPhone`.

### OrderAssignment

Поля:

- `id`.
- `orderId`.
- `vehicleId`.
- `trailerId`.
- `driverId`.
- `status`.
- `validFrom`.
- `validTo`.
- `createdBy`.

### OrderStatusEvent

Поля:

- `id`.
- `orderId`.
- `fromStatus`.
- `toStatus`.
- `source`: `web`, `mobile`, `system`, `integration`.
- `reason`.
- `createdBy`.
- `createdAt`.

## Routing and tracking entities

### RouteVersion

Поля:

- `id`.
- `orderId`.
- `status`.
- `source`.
- `distanceKm`.
- `durationMin`.
- `geometryRef`.
- `calculationParams`.
- `algorithmVersion`.
- `createdAt`.

### TrackPoint

Поля:

- `id`.
- `organizationId`.
- `vehicleId`.
- `trackerId`.
- `orderId` nullable.
- `source`.
- `eventTime`.
- `receivedAt`.
- `lat`.
- `lon`.
- `speed`.
- `heading`.
- `accuracy`.
- `quality`.

### TelemetryRawMessage

Поля:

- `id`.
- `organizationId`.
- `syncSystemId`.
- `source`.
- `externalVehicleId`.
- `externalPointId`.
- `payload`.
- `receivedAt`.
- `processingStatus`.
- `error`.

### Incident

Поля:

- `id`.
- `organizationId`.
- `orderId`.
- `orderPointId` nullable.
- `type`.
- `severity`.
- `status`.
- `source`.
- `description`.
- `openedAt`.
- `closedAt`.
- `closedBy`.
- `closeReason`.

## Documents and finance entities

### DocumentTemplate

Поля:

- `id`.
- `organizationId`.
- `name`.
- `type`.
- `version`.
- `fileRef`.
- `status`.

### Document

Поля:

- `id`.
- `organizationId`.
- `orderId`.
- `templateId`.
- `type`.
- `status`.
- `number`.
- `generatedAt`.
- `fixedAt`.

### Invoice / Payment / Expense

Минимальный MVP:

- `Invoice`: order, number, amount, vat, status, dueDate.
- `Payment`: invoice, amount, paidAt, source.
- `Expense`: order, type, amount, currency, comment.

## Integrations entities

### SyncSystem

Поля:

- `id`.
- `organizationId`.
- `name`.
- `type`.
- `provider`.
- `status`.
- `settings`.
- `secretsRef`.

### ExternalMapping

Поля:

- `id`.
- `organizationId`.
- `syncSystemId`.
- `entityType`.
- `entityId`.
- `externalId`.
- `externalPayloadHash`.

### IntegrationJob

Поля:

- `id`.
- `organizationId`.
- `syncSystemId`.
- `direction`.
- `operation`.
- `status`.
- `recordsTotal`.
- `recordsSuccess`.
- `recordsFailed`.
- `errorSummary`.

## Исправление перед реализацией

Перед созданием настоящих миграций:

- выбрать точные типы UUID/int;
- выбрать стратегию хранения geometry;
- выбрать стратегию хранения telemetry partitions;
- уточнить money type и НДС;
- уточнить soft delete/archiving для каждой сущности.
