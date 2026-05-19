# Secrets

## Rule

Secrets must never be committed to the repository.

Use `.env.example` for names and local placeholders only.

## Secret categories

- Database credentials.
- Redis credentials.
- Object storage credentials.
- Email provider credentials.
- Push provider credentials.
- ERP/1C API keys.
- Monitoring provider credentials.
- EDI provider credentials.
- Signing/certificate secrets.

## Storage

local:

- `.env`, ignored by git.

dev/stage/prod:

- managed secret store from the hosting provider;
- Kubernetes secrets only if encrypted at rest and access is controlled;
- never plain values in manifests.

## Logging

Forbidden in logs:

- tokens;
- passwords;
- full API keys;
- private certificate material;
- full raw external payloads when they contain personal data.

Allowed:

- masked identifier;
- secret reference id;
- provider name;
- connection status.
