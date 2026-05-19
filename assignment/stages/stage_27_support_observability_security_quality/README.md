# Этап 27. Support, Observability, Security и Quality

## Цель

Закрыть Stage 27 как operability-layer поверх уже собранного CRM/TMS ядра: добавить support diagnostics, request telemetry, security recovery/revocation, backup checks и regression pack по основным user journeys.

Критерий этапа: система должна быть не только функциональной, но и наблюдаемой, сопровождаемой и тестируемой.

## Scope текущего прохода

Текущий проход закрывает Stage 27 end-to-end:

- root HTTP получил `request id`, request logs и per-domain metrics;
- `core` получил password reset, session list/revoke, rate limiting, audit masking и file access checks;
- создан отдельный support node `code/apps/api/src/support`;
- `reports` оставляет audit trail по export/job execution;
- web получил support workspace `#support`;
- добавлен HTTP regression pack по security/support/operator flow.

## Дерево этапа

- `assignment/stages/stage_27_support_observability_security_quality`
  - stage-артефакты текущего прохода.
- `code/docs/SUPPORT_OBSERVABILITY_SECURITY_QUALITY.md`
  - runtime-документ по support node, telemetry, password reset и regression pack.
- `code/apps/api/src/telemetry.ts`
  - request context, request log buffer и security counters.
- `code/apps/api/src/support`
  - owner node для support workspace и audit explorer.
- `code/apps/api/src/core`
  - auth recovery, session revocation, rate limiting, masked audit payloads, file access policy.
- `code/apps/api/src/reports`
  - audit coverage по export/job lifecycle.
- `code/apps/web/public`
  - operator/support workspace `#support`.

## Ownership boundaries

- `telemetry.ts`
  - владеет request context, request log buffer и security counters;
- `support`
  - владеет только read-only diagnostic aggregation и не становится owner доменных сущностей;
- `core`
  - остается owner identity/auth/session/file policy;
- `reports`
  - владеет report lifecycle, но audit пишет через `core`;
- `web`
  - thin adapter над support/security endpoints.

## Инварианты

- Нельзя хранить raw password/secret/token в audit payload или logs.
- Session revoke и password reset обязаны инвалидировать старые access tokens.
- Support workspace остается read-only; impersonation policy по умолчанию disabled.
- Backup checks не меняют source of truth и не подменяют настоящие repositories.
- Regression pack должен проверять не только happy path, но и supportability signals.

## Результат текущего прохода

- Stage marker поднят до `stage_27_support_observability_security_quality`.
- `x-request-id` и request telemetry доступны на каждом HTTP ответе.
- Password reset и session revoke работают как реальные recovery/security flows.
- Support workspace агрегирует audit, backups, integration diagnostics и security counters.
- Метрики и readiness содержат observability/backups signals.
- HTTP regression pack закрывает main operator journey и security/support flow.
