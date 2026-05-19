# Этап 10. Финансы первого релиза

## Цель

Дать бухгалтеру и руководителю базовый финансовый контур рейса: цена заявки, расходы, доходы, счета, акты, оплаты, дебиторка, история цены и выгрузка проверяемых сумм.

## Дерево изменений

- `code/apps/api/src/finance`
  - Новый узел этапа.
  - Отвечает за историю цен, расходы, доходы, счета, акты, платежи, дебиторку и финансовый экспорт.
  - Публичный интерфейс: `FinanceStore`, finance HTTP routes.
- `code/apps/api/src/tms`
  - Владелец заявки и текущей цены.
  - Добавлен узкий публичный метод `updateOrderPrice`, чтобы Finance не менял заявку напрямую.
- `code/apps/api/src/core`
  - Владелец actor/tenant-boundary и прав.
  - Добавлены права `finance.manage_prices`, `finance.manage_expenses`, `finance.manage_payments`, `finance.export`.
- `code/apps/api/src/documents`
  - Остается владельцем обычных документов заявки.
  - Счета и акты этапа 10 реализованы как финансовые записи без PDF/ЭДО.
- `code/packages/shared`
  - Расширен список permissions.
- `code/db/migrations`
  - Добавлена целевая SQL-схема этапа.

## Реализовано

- Цена заявки:
  - изменение через Finance;
  - обновление текущей цены заказа в TMS;
  - append-only запись `OrderPriceChange`;
  - запись события в историю TMS с `source = finance`.
- Расходы и доходы:
  - категории, описание, сумма, ставка НДС, сумма НДС, итоговая сумма;
  - округление денег до двух знаков;
  - запрет некорректных сумм и ставок.
- Счета:
  - базовый счет по заявке;
  - номер, сумма, дата выставления, срок оплаты;
  - `paidAmount`, `outstandingAmount`, статус оплаты;
  - snapshot источника расчета.
- Акты:
  - базовый акт по заявке;
  - опциональная связь со счетом;
  - snapshot источника расчета.
- Платежи:
  - ручной платеж и `bank_import_stub`;
  - контроль валюты;
  - запрет переплаты;
  - автоматический пересчет статуса счета.
- Дебиторка:
  - расчет по неоплаченным счетам;
  - учет частичных оплат;
  - просрочка в днях по `dueAt`.
- Экспорт:
  - JSON-строки по заказам;
  - totals по цене, расходам, доходам, счетам, оплатам, дебиторке и марже;
  - фильтр периода по датам заказа.

## API

- `GET /api/v1/finance/orders/:orderId`
- `PATCH /api/v1/finance/orders/:orderId/price`
- `GET /api/v1/finance/orders/:orderId/price-history`
- `GET /api/v1/finance/orders/:orderId/expenses`
- `POST /api/v1/finance/orders/:orderId/expenses`
- `GET /api/v1/finance/orders/:orderId/incomes`
- `POST /api/v1/finance/orders/:orderId/incomes`
- `GET /api/v1/finance/invoices`
- `POST /api/v1/finance/orders/:orderId/invoices`
- `POST /api/v1/finance/invoices/:invoiceId/payments`
- `GET /api/v1/finance/acts`
- `POST /api/v1/finance/orders/:orderId/acts`
- `GET /api/v1/finance/receivables`
- `GET /api/v1/finance/export`

Дополнительно поддержаны draft-compatible пути из раннего API-контракта: `/api/v1/orders/:orderId/finance`, `/api/v1/orders/:orderId/price`, `/api/v1/orders/:orderId/expenses`, `/api/v1/invoices`, `/api/v1/invoices/:invoiceId/payments`, `/api/v1/receivables`.

## Инварианты

- Все финансовые сущности tenant-scoped через `organizationId`.
- Finance читает и меняет заказ только через публичный интерфейс TMS.
- Изменение цены всегда создает запись истории.
- Денежные суммы округляются до двух знаков.
- В первом релизе агрегированные сводки не смешивают разные валюты.
- Платеж не может быть больше остатка по счету.
- Дебиторка считается из выставленных и неоплаченных счетов.
- Финансовые документы хранят snapshot источника расчета.
- Менеджер может читать и экспортировать финансы, но не менять их.

## Результат

По рейсу можно увидеть финансовое состояние: текущую цену, историю цены, расходы, доходы, счета, акты, платежи, дебиторку и маржу. Экспорт возвращает проверяемые суммы, а ключевые денежные расчеты покрыты тестами.
