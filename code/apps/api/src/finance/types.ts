export type FinanceCurrency = string;

export type PriceChangeReason = "manual_update" | "correction" | "customer_change" | "discount" | "indexation" | "other";

export type OrderPriceChange = {
  id: string;
  organizationId: string;
  orderId: string;
  fromAmount?: number;
  fromCurrency?: FinanceCurrency;
  toAmount: number;
  toCurrency: FinanceCurrency;
  reason: PriceChangeReason;
  comment?: string;
  changedByUserId: string;
  createdAt: string;
};

export type FinanceItemType = "expense" | "income";

export type FinanceItem = {
  id: string;
  organizationId: string;
  orderId: string;
  type: FinanceItemType;
  category: string;
  description?: string;
  amount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  currency: FinanceCurrency;
  occurredAt: string;
  sourceDocumentId?: string;
  createdByUserId: string;
  createdAt: string;
};

export type FinanceDocumentStatus = "draft" | "issued" | "partially_paid" | "paid" | "overdue" | "signed" | "cancelled";

export type FinanceSourceCalculation = {
  orderPriceAmount: number;
  orderPriceCurrency: FinanceCurrency;
  incomeIds: string[];
  expenseIds: string[];
  versionCreatedAt: string;
};

export type FinanceInvoice = {
  id: string;
  organizationId: string;
  orderId: string;
  number: string;
  status: Exclude<FinanceDocumentStatus, "signed">;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  currency: FinanceCurrency;
  issuedAt: string;
  dueAt?: string;
  sourceCalculation: FinanceSourceCalculation;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type FinanceAct = {
  id: string;
  organizationId: string;
  orderId: string;
  number: string;
  status: "draft" | "issued" | "signed" | "cancelled";
  amount: number;
  currency: FinanceCurrency;
  issuedAt: string;
  signedAt?: string;
  sourceInvoiceId?: string;
  sourceCalculation: FinanceSourceCalculation;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type FinancePayment = {
  id: string;
  organizationId: string;
  orderId: string;
  invoiceId: string;
  amount: number;
  currency: FinanceCurrency;
  paidAt: string;
  source: "manual" | "bank_import_stub";
  externalReference?: string;
  createdByUserId: string;
  createdAt: string;
};

export type Receivable = {
  invoiceId: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  currency: FinanceCurrency;
  dueAt?: string;
  overdueDays: number;
  status: FinanceInvoice["status"];
};

export type FinanceExportRow = {
  orderId: string;
  orderNumber: string;
  priceAmount: number;
  expensesAmount: number;
  incomesAmount: number;
  invoicesAmount: number;
  paidAmount: number;
  receivableAmount: number;
  marginAmount: number;
  currency: FinanceCurrency;
};

export type OrderFinanceSummary = {
  orderId: string;
  orderNumber: string;
  priceAmount: number;
  priceCurrency: FinanceCurrency;
  expensesAmount: number;
  expensesTaxAmount: number;
  expensesTotalAmount: number;
  incomesAmount: number;
  invoicesAmount: number;
  paidAmount: number;
  receivableAmount: number;
  marginAmount: number;
  currency: FinanceCurrency;
  priceHistory: OrderPriceChange[];
  expenses: FinanceItem[];
  incomes: FinanceItem[];
  invoices: FinanceInvoice[];
  acts: FinanceAct[];
  payments: FinancePayment[];
};

export type ChangeOrderPriceInput = {
  priceAmount: number;
  priceCurrency?: FinanceCurrency;
  reason?: PriceChangeReason;
  comment?: string;
};

export type CreateFinanceItemInput = {
  category: string;
  description?: string;
  amount: number;
  taxRate?: number;
  currency?: FinanceCurrency;
  occurredAt?: string;
  sourceDocumentId?: string;
};

export type CreateInvoiceInput = {
  number?: string;
  amount?: number;
  currency?: FinanceCurrency;
  issuedAt?: string;
  dueAt?: string;
};

export type CreateActInput = {
  number?: string;
  amount?: number;
  currency?: FinanceCurrency;
  issuedAt?: string;
  sourceInvoiceId?: string;
};

export type RegisterPaymentInput = {
  amount: number;
  currency?: FinanceCurrency;
  paidAt?: string;
  source?: FinancePayment["source"];
  externalReference?: string;
};
