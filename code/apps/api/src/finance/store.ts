import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type {
  ChangeOrderPriceInput,
  CreateActInput,
  CreateFinanceItemInput,
  CreateInvoiceInput,
  FinanceAct,
  FinanceCurrency,
  FinanceExportRow,
  FinanceInvoice,
  FinanceItem,
  FinancePayment,
  FinanceSourceCalculation,
  OrderFinanceSummary,
  OrderPriceChange,
  PriceChangeReason,
  Receivable,
  RegisterPaymentInput
} from "./types.ts";

export class FinanceError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class FinanceStore {
  priceChanges = new Map<string, OrderPriceChange>();
  items = new Map<string, FinanceItem>();
  invoices = new Map<string, FinanceInvoice>();
  acts = new Map<string, FinanceAct>();
  payments = new Map<string, FinancePayment>();
  private invoiceSequence = 1;
  private actSequence = 1;
  private tms: TmsStore;

  constructor(tms: TmsStore = tmsStore) {
    this.tms = tms;
  }

  getOrderFinance(actor: Actor, orderId: string, at = nowIso()): OrderFinanceSummary {
    const order = this.requireOrder(actor, orderId).order;
    const currency = normalizeCurrency(order.priceCurrency ?? "RUB");
    const expenses = this.listItems(actor, orderId, "expense");
    const incomes = this.listItems(actor, orderId, "income");
    const invoices = this.listInvoices(actor, { orderId }, at);
    const acts = this.listActs(actor, { orderId });
    const payments = this.listPayments(actor, { orderId });
    const priceAmount = roundMoney(order.priceAmount ?? 0);
    const expensesAmount = sumMoney(expenses, "amount", currency);
    const expensesTaxAmount = sumMoney(expenses, "taxAmount", currency);
    const expensesTotalAmount = sumMoney(expenses, "totalAmount", currency);
    const incomesAmount = sumMoney(incomes, "totalAmount", currency);
    const invoicesAmount = sumMoney(invoices, "amount", currency);
    const paidAmount = sumMoney(payments, "amount", currency);
    const receivableAmount = roundMoney(invoices.reduce((sum, invoice) => sum + invoice.outstandingAmount, 0));

    return {
      orderId: order.id,
      orderNumber: order.number,
      priceAmount,
      priceCurrency: currency,
      expensesAmount,
      expensesTaxAmount,
      expensesTotalAmount,
      incomesAmount,
      invoicesAmount,
      paidAmount,
      receivableAmount,
      marginAmount: roundMoney(priceAmount + incomesAmount - expensesTotalAmount),
      currency,
      priceHistory: this.listPriceHistory(actor, order.id),
      expenses,
      incomes,
      invoices,
      acts,
      payments
    };
  }

  changeOrderPrice(actor: Actor, orderId: string, input: ChangeOrderPriceInput) {
    const current = this.requireOrder(actor, orderId).order;
    const priceAmount = assertMoney(input.priceAmount, "priceAmount", { allowZero: true });
    const priceCurrency = normalizeCurrency(input.priceCurrency ?? current.priceCurrency ?? "RUB");
    const updated = this.tms.updateOrderPrice(actor, orderId, {
      priceAmount,
      priceCurrency,
      reason: input.comment ?? input.reason
    }).order;
    const change: OrderPriceChange = {
      id: createId("fpc"),
      organizationId: actor.organization.id,
      orderId,
      fromAmount: current.priceAmount,
      fromCurrency: current.priceCurrency,
      toAmount: updated.priceAmount ?? 0,
      toCurrency: updated.priceCurrency,
      reason: input.reason ?? "manual_update",
      comment: input.comment,
      changedByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.priceChanges.set(change.id, change);
    return clone(change);
  }

  listPriceHistory(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.priceChanges.values()]
      .filter((change) => change.organizationId === actor.organization.id && change.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  addExpense(actor: Actor, orderId: string, input: CreateFinanceItemInput) {
    return this.createItem(actor, orderId, "expense", input);
  }

  addIncome(actor: Actor, orderId: string, input: CreateFinanceItemInput) {
    return this.createItem(actor, orderId, "income", input);
  }

  listExpenses(actor: Actor, orderId: string) {
    return this.listItems(actor, orderId, "expense");
  }

  listIncomes(actor: Actor, orderId: string) {
    return this.listItems(actor, orderId, "income");
  }

  createInvoice(actor: Actor, orderId: string, input: CreateInvoiceInput = {}) {
    const order = this.requireOrder(actor, orderId).order;
    const calculation = this.buildSourceCalculation(actor, orderId);
    const currency = normalizeCurrency(input.currency ?? calculation.orderPriceCurrency);
    const amount = assertMoney(input.amount ?? calculation.orderPriceAmount, "amount", { allowZero: true });
    const at = nowIso();
    const invoice: FinanceInvoice = {
      id: createId("finv"),
      organizationId: actor.organization.id,
      orderId,
      number: input.number ?? this.nextInvoiceNumber(),
      status: "issued",
      amount,
      paidAmount: 0,
      outstandingAmount: amount,
      currency,
      issuedAt: input.issuedAt ?? at,
      dueAt: input.dueAt,
      sourceCalculation: calculation,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.assertUniqueInvoiceNumber(actor, invoice.number);
    this.invoices.set(invoice.id, invoice);
    return clone(this.refreshInvoiceStatus(invoice, at));
  }

  listInvoices(actor: Actor, filter: { orderId?: string; paymentStatus?: FinanceInvoice["status"] } = {}, at = nowIso()) {
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    return [...this.invoices.values()]
      .filter((invoice) => invoice.organizationId === actor.organization.id)
      .filter((invoice) => !filter.orderId || invoice.orderId === filter.orderId)
      .map((invoice) => this.refreshInvoiceStatus(invoice, at))
      .filter((invoice) => !filter.paymentStatus || invoice.status === filter.paymentStatus)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createAct(actor: Actor, orderId: string, input: CreateActInput = {}) {
    const calculation = this.buildSourceCalculation(actor, orderId);
    const sourceInvoice = input.sourceInvoiceId ? this.requireInvoice(actor, input.sourceInvoiceId) : null;
    if (sourceInvoice && sourceInvoice.orderId !== orderId) {
      throw new FinanceError("ACT_INVOICE_ORDER_MISMATCH", "sourceInvoiceId belongs to another order");
    }
    const currency = normalizeCurrency(input.currency ?? sourceInvoice?.currency ?? calculation.orderPriceCurrency);
    const amount = assertMoney(input.amount ?? sourceInvoice?.amount ?? calculation.orderPriceAmount, "amount", { allowZero: true });
    const at = nowIso();
    const act: FinanceAct = {
      id: createId("fact"),
      organizationId: actor.organization.id,
      orderId,
      number: input.number ?? this.nextActNumber(),
      status: "issued",
      amount,
      currency,
      issuedAt: input.issuedAt ?? at,
      sourceInvoiceId: input.sourceInvoiceId,
      sourceCalculation: calculation,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.assertUniqueActNumber(actor, act.number);
    this.acts.set(act.id, act);
    return clone(act);
  }

  listActs(actor: Actor, filter: { orderId?: string } = {}) {
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    return [...this.acts.values()]
      .filter((act) => act.organizationId === actor.organization.id)
      .filter((act) => !filter.orderId || act.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  registerPayment(actor: Actor, invoiceId: string, input: RegisterPaymentInput) {
    const invoice = this.requireInvoice(actor, invoiceId);
    if (invoice.status === "cancelled") throw new FinanceError("INVOICE_CANCELLED", "Cannot register payment for cancelled invoice");
    const currency = normalizeCurrency(input.currency ?? invoice.currency);
    if (currency !== invoice.currency) {
      throw new FinanceError("PAYMENT_CURRENCY_MISMATCH", "Payment currency must match invoice currency");
    }
    const amount = assertMoney(input.amount, "amount");
    const outstanding = roundMoney(invoice.amount - invoice.paidAmount);
    if (amount > outstanding) {
      throw new FinanceError("PAYMENT_EXCEEDS_OUTSTANDING", "Payment exceeds invoice outstanding amount", 409, { outstandingAmount: outstanding });
    }
    const at = nowIso();
    const payment: FinancePayment = {
      id: createId("fpay"),
      organizationId: actor.organization.id,
      orderId: invoice.orderId,
      invoiceId,
      amount,
      currency,
      paidAt: input.paidAt ?? at,
      source: input.source ?? "manual",
      externalReference: input.externalReference,
      createdByUserId: actor.user.id,
      createdAt: at
    };
    this.payments.set(payment.id, payment);
    invoice.paidAmount = roundMoney(invoice.paidAmount + amount);
    invoice.outstandingAmount = roundMoney(invoice.amount - invoice.paidAmount);
    invoice.updatedAt = at;
    this.refreshInvoiceStatus(invoice, at);
    return {
      payment: clone(payment),
      invoice: clone(invoice)
    };
  }

  listPayments(actor: Actor, filter: { orderId?: string; invoiceId?: string } = {}) {
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    if (filter.invoiceId) this.requireInvoice(actor, filter.invoiceId);
    return [...this.payments.values()]
      .filter((payment) => payment.organizationId === actor.organization.id)
      .filter((payment) => !filter.orderId || payment.orderId === filter.orderId)
      .filter((payment) => !filter.invoiceId || payment.invoiceId === filter.invoiceId)
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
      .map(clone);
  }

  listReceivables(actor: Actor, at = nowIso()) {
    return this.listInvoices(actor, {}, at)
      .filter((invoice) => invoice.status !== "paid" && invoice.status !== "cancelled" && invoice.outstandingAmount > 0)
      .map((invoice): Receivable => {
        const order = this.requireOrder(actor, invoice.orderId).order;
        return {
          invoiceId: invoice.id,
          invoiceNumber: invoice.number,
          orderId: invoice.orderId,
          orderNumber: order.number,
          amount: invoice.amount,
          paidAmount: invoice.paidAmount,
          outstandingAmount: invoice.outstandingAmount,
          currency: invoice.currency,
          dueAt: invoice.dueAt,
          overdueDays: calculateOverdueDays(invoice.dueAt, at),
          status: invoice.status
        };
      })
      .sort((a, b) => b.outstandingAmount - a.outstandingAmount)
      .map(clone);
  }

  exportFinancialData(actor: Actor, filter: { from?: string; to?: string } = {}) {
    const rows = this.tms.listOrders(actor)
      .filter((order) => withinPeriod(order.plannedStartAt ?? order.createdAt, filter.from, filter.to))
      .map((order) => this.buildExportRow(actor, order.id))
      .filter((row) => row.priceAmount > 0 || row.expensesAmount > 0 || row.incomesAmount > 0 || row.invoicesAmount > 0 || row.paidAmount > 0);
    return {
      format: "json_rows",
      period: {
        from: filter.from,
        to: filter.to
      },
      totals: {
        priceAmount: roundMoney(rows.reduce((sum, row) => sum + row.priceAmount, 0)),
        expensesAmount: roundMoney(rows.reduce((sum, row) => sum + row.expensesAmount, 0)),
        incomesAmount: roundMoney(rows.reduce((sum, row) => sum + row.incomesAmount, 0)),
        invoicesAmount: roundMoney(rows.reduce((sum, row) => sum + row.invoicesAmount, 0)),
        paidAmount: roundMoney(rows.reduce((sum, row) => sum + row.paidAmount, 0)),
        receivableAmount: roundMoney(rows.reduce((sum, row) => sum + row.receivableAmount, 0)),
        marginAmount: roundMoney(rows.reduce((sum, row) => sum + row.marginAmount, 0))
      },
      rows
    };
  }

  private createItem(actor: Actor, orderId: string, type: FinanceItem["type"], input: CreateFinanceItemInput) {
    const order = this.requireOrder(actor, orderId).order;
    const category = input.category?.trim();
    if (!category) throw new FinanceError("FINANCE_ITEM_CATEGORY_REQUIRED", "category is required");
    const amount = assertMoney(input.amount, "amount");
    const taxRate = input.taxRate === undefined ? 0 : assertTaxRate(input.taxRate);
    const taxAmount = roundMoney(amount * taxRate / 100);
    const item: FinanceItem = {
      id: createId(type === "expense" ? "fexp" : "finc"),
      organizationId: actor.organization.id,
      orderId,
      type,
      category,
      description: input.description,
      amount,
      taxRate,
      taxAmount,
      totalAmount: roundMoney(amount + taxAmount),
      currency: normalizeCurrency(input.currency ?? order.priceCurrency ?? "RUB"),
      occurredAt: input.occurredAt ?? nowIso(),
      sourceDocumentId: input.sourceDocumentId,
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.items.set(item.id, item);
    return clone(item);
  }

  private listItems(actor: Actor, orderId: string, type: FinanceItem["type"]) {
    this.requireOrder(actor, orderId);
    return [...this.items.values()]
      .filter((item) => item.organizationId === actor.organization.id && item.orderId === orderId && item.type === type)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .map(clone);
  }

  private buildExportRow(actor: Actor, orderId: string): FinanceExportRow {
    const summary = this.getOrderFinance(actor, orderId);
    return {
      orderId: summary.orderId,
      orderNumber: summary.orderNumber,
      priceAmount: summary.priceAmount,
      expensesAmount: summary.expensesTotalAmount,
      incomesAmount: summary.incomesAmount,
      invoicesAmount: summary.invoicesAmount,
      paidAmount: summary.paidAmount,
      receivableAmount: summary.receivableAmount,
      marginAmount: summary.marginAmount,
      currency: summary.currency
    };
  }

  private buildSourceCalculation(actor: Actor, orderId: string): FinanceSourceCalculation {
    const order = this.requireOrder(actor, orderId).order;
    const expenses = this.listExpenses(actor, orderId);
    const incomes = this.listIncomes(actor, orderId);
    return {
      orderPriceAmount: roundMoney(order.priceAmount ?? 0),
      orderPriceCurrency: normalizeCurrency(order.priceCurrency ?? "RUB"),
      incomeIds: incomes.map((item) => item.id),
      expenseIds: expenses.map((item) => item.id),
      versionCreatedAt: nowIso()
    };
  }

  private refreshInvoiceStatus(invoice: FinanceInvoice, at: string) {
    if (invoice.status === "cancelled") return invoice;
    invoice.outstandingAmount = roundMoney(invoice.amount - invoice.paidAmount);
    if (invoice.outstandingAmount <= 0) {
      invoice.status = "paid";
      invoice.paidAmount = invoice.amount;
      invoice.outstandingAmount = 0;
      return invoice;
    }
    if (invoice.paidAmount > 0) {
      invoice.status = "partially_paid";
      return invoice;
    }
    invoice.status = calculateOverdueDays(invoice.dueAt, at) > 0 ? "overdue" : "issued";
    return invoice;
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new FinanceError("ORDER_NOT_FOUND", "Order not found", 404);
    return order;
  }

  private requireInvoice(actor: Actor, invoiceId: string) {
    const invoice = this.invoices.get(invoiceId);
    if (!invoice || invoice.organizationId !== actor.organization.id) {
      throw new FinanceError("INVOICE_NOT_FOUND", "Invoice not found", 404);
    }
    return invoice;
  }

  private assertUniqueInvoiceNumber(actor: Actor, number: string) {
    const duplicate = [...this.invoices.values()].find((invoice) => invoice.organizationId === actor.organization.id && invoice.number === number);
    if (duplicate) throw new FinanceError("INVOICE_NUMBER_DUPLICATE", `Duplicate invoice number: ${number}`);
  }

  private assertUniqueActNumber(actor: Actor, number: string) {
    const duplicate = [...this.acts.values()].find((act) => act.organizationId === actor.organization.id && act.number === number);
    if (duplicate) throw new FinanceError("ACT_NUMBER_DUPLICATE", `Duplicate act number: ${number}`);
  }

  private nextInvoiceNumber() {
    return `INV-${String(this.invoiceSequence++).padStart(6, "0")}`;
  }

  private nextActNumber() {
    return `ACT-${String(this.actSequence++).padStart(6, "0")}`;
  }
}

function assertMoney(value: number, field: string, options: { allowZero?: boolean } = {}) {
  if (!Number.isFinite(value)) throw new FinanceError("MONEY_INVALID", `${field} must be a number`);
  const rounded = roundMoney(value);
  if (options.allowZero ? rounded < 0 : rounded <= 0) {
    throw new FinanceError("MONEY_INVALID", `${field} must be ${options.allowZero ? "non-negative" : "positive"}`);
  }
  return rounded;
}

function assertTaxRate(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new FinanceError("TAX_RATE_INVALID", "taxRate must be between 0 and 100");
  }
  return roundMoney(value);
}

function normalizeCurrency(currency: FinanceCurrency) {
  const normalized = currency.trim().toUpperCase();
  if (!normalized) throw new FinanceError("CURRENCY_REQUIRED", "currency is required");
  return normalized;
}

function sumMoney<T extends { currency: FinanceCurrency }>(items: T[], key: keyof T, currency: FinanceCurrency) {
  return roundMoney(items.reduce((sum, item) => {
    if (normalizeCurrency(item.currency) !== currency) {
      throw new FinanceError("CURRENCY_MISMATCH", "Mixed currencies are not supported in first release summaries");
    }
    return sum + Number(item[key] ?? 0);
  }, 0));
}

function calculateOverdueDays(dueAt: string | undefined, at: string) {
  if (!dueAt) return 0;
  const diffMs = Date.parse(at) - Date.parse(dueAt);
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 0;
  return Math.floor(diffMs / 86_400_000);
}

function withinPeriod(value: string, from?: string, to?: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  if (from && time < Date.parse(from)) return false;
  if (to && time > Date.parse(to)) return false;
  return true;
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const financeStore = new FinanceStore();
