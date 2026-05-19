# Этап 3. Master Data

Статус: выполнено как рабочий API-срез справочников поверх in-memory store и SQL-схемы.

## Где результат

Основные изменения:

- `code/apps/api/src/master-data`
- `code/apps/api/src/routes.ts`
- `code/packages/shared/src/contracts.ts`
- `code/apps/api/src/core/policy.ts`
- `code/db/migrations/0005_master_data.sql`
- `code/docs/MASTER_DATA.md`

## Что реализовано

- Vehicles.
- Trailers.
- Drivers.
- Vehicle groups.
- Transport columns.
- Couplings.
- Counterparties.
- Addresses.
- Counterparty points.
- Geofences.
- Archive operation.
- Driver assignability check.
- Import rows draft with row-level errors.
- Export rows draft.
- Master data permissions.
- Tenant isolation for master data.

## Почему импорт сделан как JSON rows

Этап требует импорт/экспорт Excel, но на этой стадии важнее зафиксировать:

- шаблоны колонок;
- проверку обязательных полей;
- row-level errors;
- partial success;
- audit log.

Binary XLSX parser лучше подключать после выбора финального web/backend stack и persistence layer. Текущий API уже принимает строки в формате будущих Excel-шаблонов.

## Проверка

Из `../../code`:

```bash
npm run lint
npm test
npm run migrate:list
npm run dev:api
```

## Переход к этапу 4

Следующий этап: базовый TMS.

Нужно реализовать:

- заявки;
- точки заявки;
- грузы;
- назначение автомобиля/прицепа/водителя;
- state machine заявки;
- копирование;
- отмену;
- завершение;
- историю изменений;
- комментарии.
