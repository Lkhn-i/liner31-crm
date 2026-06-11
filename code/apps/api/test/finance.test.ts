import test from "node:test";
import assert from "node:assert/strict";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { FinanceError, FinanceStore } from "../src/finance/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const finance = new FinanceStore(tms);
  const adminLogin = core.login("admin@demo.local", "demo-admin-123");
  const secondAdminLogin = core.login("admin@second.local", "second-admin-123");
  assert.ok(adminLogin);
  assert.ok(secondAdminLogin);
  const admin = core.getActor(adminLogin.accessToken);
  const secondAdmin = core.getActor(secondAdminLogin.accessToken);
  assert.ok(admin);
  assert.ok(secondAdmin);
  return { core, master, tms, finance, admin, secondAdmin };
}

function createOrder(context: ReturnType<typeof setup>, priceAmount = 100000) {
  return context.tms.createOrder(context.admin, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    priceAmount,
    priceCurrency: "RUB",
    cargo: { name: "Финансовый груз", weightKg: 8000 },
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тула, склад" }
    ]
  });
}

test("price change updates order price and records append-only finance history", () => {
  const context = setup();
  const order = createOrder(context, 120000);

  const change = context.finance.changeOrderPrice(context.admin, order.order.id, {
    priceAmount: 130000.125,
    reason: "customer_change",
    comment: "Клиент согласовал доплату"
  });

  const currentOrder = context.tms.getOrder(context.admin, order.order.id);
  assert.ok(currentOrder);
  assert.equal(currentOrder.order.priceAmount, 130000.13);
  assert.equal(change.fromAmount, 120000);
  assert.equal(change.toAmount, 130000.13);
  assert.equal(change.reason, "customer_change");
  assert.equal(context.finance.listPriceHistory(context.admin, order.order.id).length, 1);
  assert.equal(context.tms.listHistory(context.admin, order.order.id).some((event) => event.payload.source === "finance"), true);
});

test("expenses, incomes and margin use reproducible two-decimal money calculations", () => {
  const context = setup();
  const order = createOrder(context, 100000);

  context.finance.addExpense(context.admin, order.order.id, { category: "fuel", amount: 10000, taxRate: 20 });
  context.finance.addExpense(context.admin, order.order.id, { category: "toll", amount: 1500 });
  context.finance.addIncome(context.admin, order.order.id, { category: "customer_surcharge", amount: 2500 });

  const summary = context.finance.getOrderFinance(context.admin, order.order.id);

  assert.equal(summary.expensesAmount, 11500);
  assert.equal(summary.expensesTaxAmount, 2000);
  assert.equal(summary.expensesTotalAmount, 13500);
  assert.equal(summary.incomesAmount, 2500);
  assert.equal(summary.marginAmount, 89000);
});

test("invoice, act and payments move invoice through payment statuses", () => {
  const context = setup();
  const order = createOrder(context, 100000);

  const invoice = context.finance.createInvoice(context.admin, order.order.id, { dueAt: "2027-05-30T00:00:00Z" });
  const act = context.finance.createAct(context.admin, order.order.id, { sourceInvoiceId: invoice.id });
  const partial = context.finance.registerPayment(context.admin, invoice.id, { amount: 40000 });
  const final = context.finance.registerPayment(context.admin, invoice.id, { amount: 60000 });

  assert.equal(invoice.status, "issued");
  assert.equal(invoice.outstandingAmount, 100000);
  assert.equal(act.amount, 100000);
  assert.equal(act.sourceInvoiceId, invoice.id);
  assert.equal(partial.invoice.status, "partially_paid");
  assert.equal(partial.invoice.outstandingAmount, 60000);
  assert.equal(final.invoice.status, "paid");
  assert.equal(final.invoice.outstandingAmount, 0);
  assert.throws(() => context.finance.registerPayment(context.admin, invoice.id, { amount: 1 }), (error) => {
    assert.equal(error instanceof FinanceError, true);
    assert.equal((error as FinanceError).code, "PAYMENT_EXCEEDS_OUTSTANDING");
    return true;
  });
});

test("receivables are calculated from unpaid invoices and expose overdue days", () => {
  const context = setup();
  const firstOrder = createOrder(context, 100000);
  const secondOrder = createOrder(context, 50000);
  const firstInvoice = context.finance.createInvoice(context.admin, firstOrder.order.id, {
    amount: 100000,
    dueAt: "2026-05-01T00:00:00Z"
  });
  context.finance.registerPayment(context.admin, firstInvoice.id, { amount: 30000 });
  context.finance.createInvoice(context.admin, secondOrder.order.id, {
    amount: 50000,
    dueAt: "2026-05-05T00:00:00Z"
  });

  const receivables = context.finance.listReceivables(context.admin, "2026-05-11T00:00:00Z");

  assert.equal(receivables.length, 2);
  assert.equal(receivables.reduce((sum, item) => sum + item.outstandingAmount, 0), 120000);
  assert.equal(receivables.find((item) => item.invoiceId === firstInvoice.id)?.outstandingAmount, 70000);
  assert.equal(receivables.find((item) => item.invoiceId === firstInvoice.id)?.overdueDays, 10);
  assert.equal(receivables.some((item) => item.status === "overdue"), true);
});

test("finance export contains verifiable order rows and totals", () => {
  const context = setup();
  const order = createOrder(context, 100000);

  context.finance.addExpense(context.admin, order.order.id, { category: "fuel", amount: 10000, taxRate: 20 });
  context.finance.addIncome(context.admin, order.order.id, { category: "waiting_time", amount: 5000 });
  const invoice = context.finance.createInvoice(context.admin, order.order.id, { amount: 100000 });
  context.finance.registerPayment(context.admin, invoice.id, { amount: 25000 });

  const exported = context.finance.exportFinancialData(context.admin, {
    from: "2026-05-01T00:00:00Z",
    to: "2026-05-31T23:59:59Z"
  });

  assert.equal(exported.rows.length, 1);
  assert.deepEqual(exported.totals, {
    priceAmount: 100000,
    expensesAmount: 12000,
    incomesAmount: 5000,
    invoicesAmount: 100000,
    paidAmount: 25000,
    receivableAmount: 75000,
    marginAmount: 93000
  });
  assert.equal(exported.rows[0].orderNumber, order.order.number);
});

test("finance data stays tenant scoped", () => {
  const context = setup();
  const order = createOrder(context, 100000);

  assert.throws(() => context.finance.getOrderFinance(context.secondAdmin, order.order.id), (error) => {
    assert.equal(error instanceof FinanceError, true);
    assert.equal((error as FinanceError).code, "ORDER_NOT_FOUND");
    return true;
  });
});

test("accountant can manage finance and manager can read/export finance", () => {
  const context = setup();
  context.core.createUser(context.admin, {
    email: "accountant-finance@demo.local",
    fullName: "Finance Accountant",
    password: "accountant-finance-123",
    roleCodes: ["accountant"]
  });
  context.core.createUser(context.admin, {
    email: "manager-finance@demo.local",
    fullName: "Finance Manager",
    password: "manager-finance-123",
    roleCodes: ["manager"]
  });

  const accountantLogin = context.core.login("accountant-finance@demo.local", "accountant-finance-123");
  const managerLogin = context.core.login("manager-finance@demo.local", "manager-finance-123");
  assert.ok(accountantLogin);
  assert.ok(managerLogin);

  assert.equal(accountantLogin.permissions.includes("finance.manage_payments"), true);
  assert.equal(accountantLogin.permissions.includes("finance.manage_expenses"), true);
  assert.equal(managerLogin.permissions.includes("finance.read"), true);
  assert.equal(managerLogin.permissions.includes("finance.export"), true);
  assert.equal(managerLogin.permissions.includes("finance.manage_payments"), false);
});
