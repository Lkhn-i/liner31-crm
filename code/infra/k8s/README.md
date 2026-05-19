# Kubernetes Draft

This directory is intentionally small in stage 1.

The first deployable target is Docker Compose for local development. Kubernetes manifests should be completed only after:

- runtime framework is finalized;
- API Dockerfile is created;
- web Dockerfile is created;
- migration strategy is selected;
- secrets provider is selected.

Initial production workloads expected later:

- `api` deployment and service;
- `web` deployment and service;
- worker deployment;
- migration job;
- ingress;
- external PostgreSQL;
- external Redis;
- external S3-compatible object storage.
