# Acceptance Checklist

- [x] Создан `assignment/stages/stage_26_integrations_productization/README.md`.
- [x] Создан `assignment/stages/stage_26_integrations_productization/ACCEPTANCE_CHECKLIST.md`.
- [x] Создан `code/docs/REAL_INTEGRATIONS_PRODUCTIZATION.md`.
- [x] `code/docs/index.md` ссылается на Stage 26 domain doc.
- [x] `assignment/index.md` содержит быстрый вход в Stage 26.
- [x] Runtime node `code/apps/api/src/integrations` отделен как productized subsystem, а не ERP-only MVP.
- [x] Stage marker обновлен до `stage_26_integrations_productization`.
- [x] `integrations` владеет delivery providers, attempts, dead letters и replay.
- [x] `integrations` агрегирует operator feed и monitoring через published read models.
- [x] `communications` использует `integrations` как outbound send surface.
- [x] Local runtime snapshot сохраняет и восстанавливает integrations subtree.
- [x] Web имеет отдельный `#integrations` workspace для systems, providers, attempts, DLQ, alerts и operator feed.
- [x] API tests покрывают delivery, replay, idempotency и monitoring endpoints.

## Verification Commands

```bash
rtk node --check '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code/apps/web/public/app.js'
rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' run lint
rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' test
```
