# Finance Basic

Stage 10 adds the first-release finance boundary for order price history, expenses, incomes, invoices, acts, payments, receivables and JSON export.

## Ownership

- `apps/api/src/finance/types.ts` owns finance contracts.
- `apps/api/src/finance/store.ts` owns price changes, finance items, invoices, acts, payments, receivables and export calculations.
- `apps/api/src/finance/routes.ts` owns HTTP routes and permission checks.
- `tms` remains the owner of orders and exposes `updateOrderPrice` as the narrow public interface used by Finance.
- `documents` remains the owner of general order documents. Stage 10 finance documents are finance records, not EDI/PDF document generation.
- `core` remains the owner of actors, roles and permissions.

## Finance Entities

- `OrderPriceChange`: append-only history of order price changes.
- `FinanceItem`: order expense or income with amount, tax rate, tax amount and total amount.
- `FinanceInvoice`: basic invoice with amount, paid amount, outstanding amount, due date and source calculation snapshot.
- `FinanceAct`: basic act linked optionally to invoice and source calculation snapshot.
- `FinancePayment`: manual or bank-import-stub payment registered against an invoice.
- `Receivable`: read model from unpaid invoice outstanding amounts.

## API

Canonical finance routes:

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

Draft-compatible aliases from the preproject API contract:

- `GET /api/v1/orders/:orderId/finance`
- `PATCH /api/v1/orders/:orderId/price`
- `GET /api/v1/orders/:orderId/price-history`
- `GET /api/v1/orders/:orderId/expenses`
- `POST /api/v1/orders/:orderId/expenses`
- `GET /api/v1/orders/:orderId/incomes`
- `POST /api/v1/orders/:orderId/incomes`
- `GET /api/v1/invoices`
- `POST /api/v1/orders/:orderId/invoices`
- `POST /api/v1/invoices/:invoiceId/payments`
- `GET /api/v1/acts`
- `POST /api/v1/orders/:orderId/acts`
- `GET /api/v1/receivables`

## Permissions

- `finance.read`: read finance summaries, items, invoices, acts and receivables.
- `finance.manage_prices`: change order price and append price history.
- `finance.manage_expenses`: create order expenses and incomes.
- `finance.manage_payments`: create invoices, acts and payments.
- `finance.export`: export finance data.

`organization_admin`, `system_admin` and `accountant` get the full finance set. `manager` gets read and export access without mutation permissions.

## Money Rules

- Amounts are rounded to two decimals at write time.
- Expenses and incomes store base `amount`, `taxRate`, calculated `taxAmount` and `totalAmount`.
- First-release summaries do not aggregate mixed currencies in one order; mixed currency data returns a finance error.
- Invoice status is derived from amount, payments and due date:
  - `issued` when unpaid and not overdue;
  - `partially_paid` when there is a partial payment;
  - `paid` when outstanding amount is zero;
  - `overdue` when unpaid and due date is in the past;
  - `cancelled` is reserved for later manual lifecycle changes.
- Receivables are unpaid invoice outstanding amounts with overdue days calculated from `dueAt`.
- Export totals are the sum of exported order rows and are covered by tests.

## Current Limits

- Finance documents are accounting records, not generated PDF/DOCX files.
- Payment registration is manual or `bank_import_stub`; real bank statement integration is a later stage.
- No multi-currency conversion in first-release summaries.
- No salary/payroll, EDI, счет-фактура or correction document workflow yet.
