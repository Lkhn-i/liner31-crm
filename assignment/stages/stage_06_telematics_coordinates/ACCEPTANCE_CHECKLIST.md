# Acceptance Checklist

- [x] Реализована модель трекера.
- [x] Трекер можно привязать к автомобилю.
- [x] Реализован прием мобильных координат.
- [x] Реализован mock/pilot `MonitoringAdapter`.
- [x] Raw telemetry хранится отдельно от normalized telemetry.
- [x] Повторная точка не создает дубль normalized telemetry.
- [x] Источник координаты явно виден в normalized telemetry.
- [x] Трек можно запросить по автомобилю.
- [x] Трек можно запросить по заявке.
- [x] При отсутствии данных создается diagnostic event.
- [x] Ошибки приема попадают в диагностический журнал.
- [x] Добавлен EGTS/relay stub.
- [x] Есть API/Store тесты для ключевых сценариев.

## Verification Commands

```bash
npm run lint
npm test
npm run migrate:list
npm run health:local
```
