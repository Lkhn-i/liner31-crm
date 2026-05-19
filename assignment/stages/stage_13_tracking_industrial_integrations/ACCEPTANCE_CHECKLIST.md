# Acceptance Checklist

- [x] Реализован bounded subtree Stage 13 в runtime-коде.
- [x] Зафиксирован Wialon `login_password` provider connection contract.
- [x] Описан endpoint `POST /api/v1/tracking/vehicles/:vehicleId/connect-provider`.
- [x] Описаны и реализованы provider endpoints для `test`, `sensors` и `pull`.
- [x] Описаны `TrackerSensor`, `TrackerLog` и `VehicleConnectionStatus`.
- [x] Описан upgrade пути `POST /api/v1/tracking/egts/relay` от stub к parsing.
- [x] Описано mobile fallback поведение при provider failure.
- [x] Обновлены project indexes и `code/docs` navigation.
- [x] Добавлена миграция `0015_tracking_industrial_integrations.sql` и обновлен `code/db/index.md`.
- [x] Добавлены API-тесты `tracking-industrial.test.ts`.
- [x] Добавлена web-панель подключения Wialon/автомобиля.

## Verification Commands

```bash
rtk npm run lint
rtk node --test apps/api/test/tracking-industrial.test.ts
rtk npm test
rtk npm run migrate:list
rtk rg -n "Stage 13|Industrial|connect-provider|provider-connections|connection-status|fallback|EGTS" \
  index.md \
  code/docs/index.md \
  code/docs/TRACKING_TELEMATICS.md \
  code/docs/TRACKING_INDUSTRIAL_INTEGRATIONS.md \
  code/apps/api/src/index.md \
  code/db/index.md \
  assignment/stages/stage_13_tracking_industrial_integrations/README.md \
  assignment/stages/stage_13_tracking_industrial_integrations/ACCEPTANCE_CHECKLIST.md
```
