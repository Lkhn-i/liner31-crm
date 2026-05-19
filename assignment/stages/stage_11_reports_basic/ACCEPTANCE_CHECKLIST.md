# Acceptance Checklist

- [x] Общий отчет по заявкам строится за выбранный период.
- [x] План-факт отчет считает отклонения старта и финиша.
- [x] Отчет по водителям агрегирует заявки, завершенные, активные и сумму.
- [x] Отчет по контрагентам агрегирует заявки, выручку и дебиторку.
- [x] Отчет по логистам агрегирует заявки, отмены, инциденты и выручку.
- [x] Отчет по дебиторке строится из неоплаченных счетов Finance.
- [x] Excel export открывается как Excel-compatible workbook.
- [x] Excel export содержит колонки, фильтры периода и AutoFilter.
- [x] Report job имеет статусы `queued`, `running`, `completed`, `failed`.
- [x] Completed job хранит результат отчета.
- [x] Пользователь без `reports.read` не получает право на report endpoints.
- [x] Tenant-boundary не показывает отчеты и report jobs другой организации.
- [x] Reports использует публичные методы соседних domain stores.
- [x] SQL migration фиксирует persistent model для report jobs и export audit.
- [x] Навигация проекта указывает на Stage 11 и Reports Basic docs.
- [x] Есть тесты на ключевые сценарии этапа.

## Verification Commands

```bash
npm run lint
npm test
npm run migrate:list
npm run health:local
```
