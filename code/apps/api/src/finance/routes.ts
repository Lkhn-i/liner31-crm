import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { FinanceError, financeStore } from "./store.ts";
import type { ChangeOrderPriceInput, CreateActInput, CreateFinanceItemInput, CreateInvoiceInput, RegisterPaymentInput } from "./types.ts";

export async function routeFinance(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/finance/invoices" || url.pathname === "/api/v1/invoices") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, {
        data: financeStore.listInvoices(actor, {
          orderId: url.searchParams.get("orderId") ?? undefined,
          paymentStatus: url.searchParams.get("paymentStatus") as never
        })
      });
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/finance/acts" || url.pathname === "/api/v1/acts") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: financeStore.listActs(actor, { orderId: url.searchParams.get("orderId") ?? undefined }) });
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/finance/receivables" || url.pathname === "/api/v1/receivables") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: financeStore.listReceivables(actor, url.searchParams.get("at") ?? undefined) });
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/finance/export") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.export");
    if (!actor) return true;
    try {
      sendJson(response, 200, financeStore.exportFinancialData(actor, {
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined
      }));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const invoicePaymentMatch = url.pathname.match(/^\/api\/v1\/(?:finance\/)?invoices\/([^/]+)\/payments$/);
  if (invoicePaymentMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.manage_payments");
    if (!actor) return true;
    const body = await readBodyOr400<RegisterPaymentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, financeStore.registerPayment(actor, invoicePaymentMatch[1], body));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const orderSummaryMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/finance$/);
  if (orderSummaryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, financeStore.getOrderFinance(actor, orderSummaryMatch[1]));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const priceMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/price$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/price$/);
  if (priceMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.manage_prices");
    if (!actor) return true;
    const body = await readBodyOr400<ChangeOrderPriceInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, financeStore.changeOrderPrice(actor, priceMatch[1], body));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const priceHistoryMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/price-history$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/price-history$/);
  if (priceHistoryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: financeStore.listPriceHistory(actor, priceHistoryMatch[1]) });
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const expensesMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/expenses$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/expenses$/);
  if (expensesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "finance.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: financeStore.listExpenses(actor, expensesMatch[1]) });
      } catch (error) {
        sendFinanceError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "finance.manage_expenses");
      if (!actor) return true;
      const body = await readBodyOr400<CreateFinanceItemInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, financeStore.addExpense(actor, expensesMatch[1], body));
      } catch (error) {
        sendFinanceError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const incomesMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/incomes$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/incomes$/);
  if (incomesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "finance.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: financeStore.listIncomes(actor, incomesMatch[1]) });
      } catch (error) {
        sendFinanceError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "finance.manage_expenses");
      if (!actor) return true;
      const body = await readBodyOr400<CreateFinanceItemInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, financeStore.addIncome(actor, incomesMatch[1], body));
      } catch (error) {
        sendFinanceError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const invoicesMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/invoices$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/invoices$/);
  if (invoicesMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.manage_payments");
    if (!actor) return true;
    const body = await readBodyOr400<CreateInvoiceInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, financeStore.createInvoice(actor, invoicesMatch[1], body));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  const actsMatch = url.pathname.match(/^\/api\/v1\/finance\/orders\/([^/]+)\/acts$/) ?? url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/acts$/);
  if (actsMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "finance.manage_payments");
    if (!actor) return true;
    const body = await readBodyOr400<CreateActInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, financeStore.createAct(actor, actsMatch[1], body));
    } catch (error) {
      sendFinanceError(response, error);
    }
    return true;
  }

  return false;
}

function sendFinanceError(response: ServerResponse, error: unknown) {
  if (error instanceof FinanceError || hasApiErrorShape(error)) {
    sendJson(response, error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? {}
      }
    });
    return;
  }
  badRequest(response, error instanceof Error ? error.message : String(error));
}

function hasApiErrorShape(error: unknown): error is { code: string; statusCode: number; message: string; details?: Record<string, unknown> } {
  return Boolean(error && typeof error === "object" && "code" in error && "statusCode" in error && "message" in error);
}

