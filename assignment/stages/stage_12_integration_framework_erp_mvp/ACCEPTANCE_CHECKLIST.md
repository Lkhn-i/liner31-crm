# Acceptance Checklist

- [x] Есть настройки внешней системы `SyncSystem`.
- [x] Есть external ID mapping для импортированных объектов.
- [x] Есть очередь интеграционных задач.
- [x] Есть журнал синхронизации по объектам.
- [x] Импорт автомобилей работает через integration task.
- [x] Повторный импорт автомобиля обновляет объект, а не создает дубль.
- [x] Импорт прицепов работает через integration task.
- [x] Импорт водителей работает через integration task.
- [x] Повторный импорт водителя обновляет объект, а не создает дубль.
- [x] Импорт заявок работает через integration task.
- [x] Повторный импорт заявки обновляет объект, а не создает дубль.
- [x] Ошибки видны по строкам и external object ID.
- [x] Статус заявки экспортируется во внешнюю систему по external ID.
- [x] Фактическое исполнение экспортируется по точкам TMS.
- [x] Ошибочную задачу можно повторить с исправленным payload.
- [x] Есть контрактный тест file adapter pull/push.
- [x] Integration routes требуют `integrations.manage`.
- [x] SQL migration фиксирует sync systems, mappings, jobs и logs.
- [x] Навигация проекта указывает на Stage 12 и Integrations docs.

## Verification Commands

```bash
node --test apps/api/test/integrations.test.ts
npm run lint
npm test
npm run migrate:list
npm run health:local
```
