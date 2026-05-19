# Acceptance Checklist

- [x] Создан `assignment/stages/stage_27_support_observability_security_quality/README.md`.
- [x] Создан `assignment/stages/stage_27_support_observability_security_quality/ACCEPTANCE_CHECKLIST.md`.
- [x] Создан `code/docs/SUPPORT_OBSERVABILITY_SECURITY_QUALITY.md`.
- [x] `code/docs/index.md` ссылается на Stage 27 doc.
- [x] `assignment/index.md` содержит быстрый вход в Stage 27.
- [x] Root HTTP получил `x-request-id`, request logs и per-domain metrics.
- [x] Создан read-only node `code/apps/api/src/support`.
- [x] `core` поддерживает password reset, session list/revoke, rate limiting и file access checks.
- [x] `core` и `logger` маскируют sensitive payloads в audit/log output.
- [x] `reports` пишет audit trail по export/job queue/job completion.
- [x] Readiness и support workspace содержат backup checks.
- [x] Web имеет отдельный `#support` workspace.
- [x] Добавлен HTTP regression pack для support/security/operator journey.
- [x] Stage marker обновлен до `stage_27_support_observability_security_quality`.

## Verification Commands

```bash
rtk node --check '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code/apps/web/public/app.js'
rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' run lint
rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' test
```
