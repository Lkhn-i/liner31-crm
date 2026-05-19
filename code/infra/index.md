# Infra Index

Infrastructure artifacts for local and deployment targets.

## Nodes

- [docker-compose.yml](../docker-compose.yml) - office server local runtime: PostgreSQL, Redis, MinIO and Mailpit.
- [local-server](local-server/index.md) - Docker Compose installation kit for a shared company LAN server.
- [k8s](k8s/README.md) - Kubernetes draft manifests and notes.

## Rules

- Infra files describe deployment/runtime concerns only.
- Domain behavior stays in `apps/api/src`.
- Infrastructure services stay loopback-bound by default unless a deployment document explicitly opens them.
