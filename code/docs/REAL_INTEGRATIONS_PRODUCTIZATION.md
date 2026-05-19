# Real Integrations Productization

Stage 26 переводит `integrations` из demo ERP-sync узла в productized subsystem для внешнего обмена, outbound delivery и operator monitoring.

## Ownership

- `apps/api/src/integrations/*`
  - владеет sync systems, external mappings, import/export tasks, task idempotency, delivery providers, delivery attempts, dead letters, replay, operator feed и monitoring overview.
- `apps/api/src/tracking/*`
  - остается owner telemetry и industrial provider lifecycle; `integrations` читает только published monitoring activity.
- `apps/api/src/documents/*`
  - остается owner EDI/originals/ETRN flows; `integrations` читает только published operator activity.
- `apps/api/src/communications/*`
  - владеет inbox/rules/chats, но использует `integrations` как outbound send surface для email/push.
- `apps/web/public/*`
  - дает operator workspace для systems, providers, attempts, dead letters, alerts и operator feed.

## Runtime Node

```text
apps/api/src/integrations
├── types.ts      # sync, delivery, dead-letter and monitoring contracts
├── adapters.ts   # file/api sync adapters and delivery provider adapter
├── store.ts      # IntegrationsStore ownership and replay/idempotency logic
└── routes.ts     # /api/v1/integrations HTTP boundary
```

Parent-path wiring:

- `apps/api/src/routes.ts`
  - publishes Stage 26 API marker `stage_26_integrations_productization`.
- `apps/api/src/runtime/local-state.ts`
  - snapshots systems, mappings, tasks, logs, providers, attempts, dead letters and activity maps.
- `apps/api/src/communications/store.ts`
  - sends email/push through `integrations` without taking ownership of provider runtime.
- `apps/api/src/index.md`
  - documents the node as a shared integration runtime rather than ERP-only MVP.

## Main Contracts

### Sync

- `SyncSystem`
  - external system card with `transport`, `authType`, `secretRefs`, `settings` and lifecycle status.
- `SyncTask`
  - queued/running/completed sync job with `idempotencyKey`, `externalObjectId`, `maxAttempts`, `result`, `errors` and optional `deadLetterId`.
- `ExternalMapping`
  - explicit external/internal identity seam.
- `SyncLogEntry`
  - append-only object log for import/export attempts.

### Delivery

- `DeliveryProvider`
  - email/push provider card with transport/auth/base URL/status.
- `DeliveryAttempt`
  - idempotent outbound send/test record with provider message id, error and optional DLQ link.
- `DeliverySendInput`
  - explicit recipient/body/idempotency contract for operator send and communications-triggered outbound delivery.

### Resilience and Monitoring

- `IntegrationDeadLetter`
  - failed sync or delivery record with replay metadata and source payload.
- `IntegrationActivity`
  - normalized operator feed row across integrations, tracking and documents.
- `IntegrationMonitoringOverview`
  - top-level monitoring summary with totals, alerts and latest feed rows.

## Runtime API

```text
GET    /api/v1/integrations/systems
POST   /api/v1/integrations/systems
PATCH  /api/v1/integrations/systems/:id
POST   /api/v1/integrations/systems/:id/import/:entity
POST   /api/v1/integrations/systems/:id/export/:entity
GET    /api/v1/integrations/tasks
GET    /api/v1/integrations/tasks/:id
POST   /api/v1/integrations/tasks/:id/run
POST   /api/v1/integrations/tasks/:id/retry
GET    /api/v1/integrations/logs
GET    /api/v1/integrations/mappings
GET    /api/v1/integrations/delivery/providers
POST   /api/v1/integrations/delivery/providers
PATCH  /api/v1/integrations/delivery/providers/:id
POST   /api/v1/integrations/delivery/providers/:id/test
POST   /api/v1/integrations/delivery/providers/:id/send
GET    /api/v1/integrations/delivery/attempts
GET    /api/v1/integrations/dead-letters
POST   /api/v1/integrations/dead-letters/:id/replay
GET    /api/v1/integrations/operator-feed
GET    /api/v1/integrations/alerts
GET    /api/v1/integrations/monitoring
```

## Core Flows

### Sync Execution

- import/export task creation is explicit and idempotent by `systemId + direction + entityType + idempotencyKey`;
- sync rows are logged per object, not only per job;
- exhausted failed sync tasks move into DLQ with replay payload.

### Delivery Execution

- provider test and send both write delivery attempts;
- send idempotency is explicit at provider level through `idempotencyKey`;
- failed outbound attempts can open DLQ entries and be replayed later.

### Operator Monitoring

- `integrations` builds its own activity rows from sync logs, delivery attempts and open dead letters;
- `tracking` and `documents` contribute only through published read-model methods;
- alerts and monitoring overview stay aggregated in the `integrations` node so web/mobile do not couple directly to sibling internals.

## Web Surface

`apps/web/public` now exposes a dedicated `#integrations` workspace with:

- sync systems and run/retry task controls;
- delivery provider create/test/send actions;
- delivery attempts table;
- dead-letter replay surface;
- monitoring overview, alerts and operator feed.

## Invariants

- `integrations` does not take ownership of telemetry, EDI documents or communications inbox state.
- Sibling domains are read through published contracts only; no direct map reach-through.
- Retry/replay must preserve explicit idempotency contracts instead of hiding duplicate sends behind implicit behavior.
- File/API transport modes stay under the same owner node and do not fork business logic.
- Operator monitoring is aggregated centrally so failure visibility does not depend on a single UI surface.
