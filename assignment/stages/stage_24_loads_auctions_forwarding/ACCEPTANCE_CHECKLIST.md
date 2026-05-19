# Acceptance Checklist

- [x] Создан `assignment/stages/stage_24_loads_auctions_forwarding/README.md`.
- [x] Создан `assignment/stages/stage_24_loads_auctions_forwarding/ACCEPTANCE_CHECKLIST.md`.
- [x] Создан `code/docs/LOADS_AUCTIONS_FORWARDING.md`.
- [x] `code/docs/index.md` ссылается на Stage 24 domain doc.
- [x] Stage README фиксирует Stage 24 как отдельный sibling node `loads`, а не расширение `tms`.
- [x] Stage README описывает ownership boundaries между `loads`, `tms`, `master-data`, `core` и отдельным `apps/web` contour.
- [x] Runtime doc покрывает marketplace orders, partner organizations, transport offers, carrier responses, watched orders и selection plans.
- [x] Runtime doc фиксирует permission family `loads.read`, `loads.manage`, `loads.auctions`, `loads.forwarding`.
- [x] Runtime doc фиксирует узкий однонаправленный conversion seam `loads -> TmsStore.createOrder(...)`.
- [x] Runtime doc фиксирует поддержку local runtime snapshot для `loads` subtree.
- [x] В документации явно закреплено, что lifecycle `loads` отделен от operational TMS lifecycle.
- [x] Текущий проход закрывает runtime, tests, docs и отдельный web contour для `loads`.

## Verification Commands

```bash
rtk rg -n "Stage 24|Loads, Auctions and Forwarding|loads.read|loads.manage|loads.auctions|loads.forwarding|conversion seam|runtime snapshot|separate loads contour" \
  '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/assignment/stages/stage_24_loads_auctions_forwarding' \
  '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code/docs/LOADS_AUCTIONS_FORWARDING.md' \
  '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code/docs/index.md'

rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' run lint

rtk npm --prefix '/Users/ilyalikhonin/Desktop/Лайнер 31/cargorun/code' test
```
