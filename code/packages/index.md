# Packages Index

Shared packages for runtime apps.

## Nodes

- [shared](shared/) - shared contracts used by API, web, mobile and desktop clients.

## Rules

- Сюда выносится только то, что реально нужно нескольким приложениям.
- Domain-specific implementation stays in `apps/api/src/<domain>`.
- При изменении shared contract обновляй `packages/shared/test`.
