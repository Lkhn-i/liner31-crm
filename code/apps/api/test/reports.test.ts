import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { FinanceStore } from "../src/finance/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { MemoryReportJobRepository } from "../src/reports/jobs.ts";
import { ReportsError, ReportsStore } from "../src/reports/store.ts";
import { routeRequest } from "../src/routes.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const finance = new FinanceStore(tms);
  const routing = new RoutingStore(tms);
  const tracking = new TrackingStore(master, tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const reports = new ReportsStore(core, master, tms, finance, execution);
  const adminLogin = core.login("admin@demo.local", "demo-admin-123");
  const secondAdminLogin = core.login("admin@second.local", "second-admin-123");
  assert.ok(adminLogin);
  assert.ok(secondAdminLogin);
  const admin = core.getActor(adminLogin.accessToken);
  const secondAdmin = core.getActor(secondAdminLogin.accessToken);
  assert.ok(admin);
  assert.ok(secondAdmin);
  return { core, master, tms, finance, routing, tracking, execution, reports, admin, secondAdmin };
}

function createReportOrder(context: ReturnType<typeof setup>, input: { plannedStartAt?: string; plannedEndAt?: string; priceAmount?: number } = {}) {
  const customer = context.master.listCounterparties(context.admin)[0];
  const driver = context.master.listDrivers(context.admin)[0];
  assert.ok(customer);
  assert.ok(driver);
  const order = context.tms.createOrder(context.admin, {
    customerId: customer.id,
    responsibleUserId: context.admin.user.id,
    plannedStartAt: input.plannedStartAt ?? "2026-06-10T06:00:00Z",
    plannedEndAt: input.plannedEndAt ?? "2026-06-10T18:00:00Z",
    priceAmount: input.priceAmount ?? 100000,
    priceCurrency: "RUB",
    cargo: { name: "Отчетный груз" },
    points: [
      { type: "loading", addressText: "Москва", plannedArrivalTo: "2026-06-10T07:00:00Z" },
      { type: "unloading", addressText: "Казань", plannedArrivalTo: "2026-06-10T17:00:00Z" }
    ]
  });
  context.tms.createAssignment(context.admin, order.order.id, { driverId: driver.id });
  return { order, customer, driver };
}

test("orders report is scoped by selected period", () => {
  const context = setup();
  const inside = createReportOrder(context, { plannedStartAt: "2026-06-10T06:00:00Z" });
  createReportOrder(context, { plannedStartAt: "2026-07-10T06:00:00Z" });

  const report = context.reports.buildReport(context.admin, "orders", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });

  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].number, inside.order.order.number);
  assert.equal(report.totals.ordersCount, 1);
  assert.equal(report.totals.totalPriceAmount, 100000);
});

test("plan-fact report compares planned and actual times", () => {
  const context = setup();
  const { order } = createReportOrder(context, {
    plannedStartAt: "2026-06-10T06:00:00Z",
    plannedEndAt: "2026-06-10T18:00:00Z"
  });
  const details = context.tms.getOrder(context.admin, order.order.id);
  assert.ok(details);
  context.tms.updatePoint(context.admin, order.order.id, details.points[0].id, {
    actualArrivalAt: "2026-06-10T07:00:00Z"
  });
  context.tms.updatePoint(context.admin, order.order.id, details.points[1].id, {
    actualArrivalAt: "2026-06-10T19:30:00Z"
  });

  const report = context.reports.buildReport(context.admin, "plan_fact", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });

  assert.equal(report.rows[0].startDelayMin, 60);
  assert.equal(report.rows[0].endDelayMin, 90);
  assert.equal(report.totals.delayedStartCount, 1);
  assert.equal(report.totals.delayedEndCount, 1);
});

test("driver, counterparty and logistician reports aggregate management metrics", () => {
  const context = setup();
  const { driver, customer } = createReportOrder(context, { priceAmount: 120000 });
  createReportOrder(context, { priceAmount: 80000 });

  const drivers = context.reports.buildReport(context.admin, "drivers", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  const counterparties = context.reports.buildReport(context.admin, "counterparties", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  const logisticians = context.reports.buildReport(context.admin, "logisticians", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });

  assert.equal(drivers.rows.find((row) => row.driverName === driver.fullName)?.ordersCount, 2);
  assert.equal(counterparties.rows.find((row) => row.counterpartyName === customer.name)?.revenueAmount, 200000);
  assert.equal(logisticians.rows.find((row) => row.logisticianName === context.admin.user.fullName)?.ordersCount, 2);
});

test("receivables report is sourced from unpaid finance documents", () => {
  const context = setup();
  const { order } = createReportOrder(context, { priceAmount: 100000 });
  const invoice = context.finance.createInvoice(context.admin, order.order.id, {
    amount: 100000,
    dueAt: "2026-06-05T00:00:00Z"
  });
  context.finance.registerPayment(context.admin, invoice.id, { amount: 25000 });

  const report = context.reports.buildReport(context.admin, "receivables", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });

  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].outstandingAmount, 75000);
  assert.equal(report.totals.outstandingAmount, 75000);
});

test("excel export returns an Excel-compatible workbook with filters and columns", () => {
  const context = setup();
  createReportOrder(context);

  const exported = context.reports.exportExcel(context.admin, "orders", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  const xml = Buffer.from(exported.base64, "base64").toString("utf8");

  assert.equal(exported.contentType, "application/vnd.ms-excel");
  assert.match(exported.filename, /\.xls$/);
  assert.equal(exported.rowCount, 1);
  assert.equal(exported.filters.from, "2026-06-01T00:00:00Z");
  assert.equal(exported.columns.some((column) => column.key === "number"), true);
  assert.match(xml, /<Workbook/);
  assert.match(xml, /<AutoFilter/);
  assert.match(xml, /ss:Type="DateTime"/);
  assert.match(xml, /Заявка/);
});

test("report exports and job execution leave audit trail", () => {
  const context = setup();
  createReportOrder(context);

  context.reports.exportExcel(context.admin, "orders", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  const job = context.reports.createReportJob(context.admin, {
    type: "orders",
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  context.reports.runReportJob(context.admin, job.id);

  const audit = context.core.listAuditLogs(context.admin);
  assert.equal(audit.some((entry) => entry.action === "report.exported"), true);
  assert.equal(audit.some((entry) => entry.action === "report.job_queued"), true);
  assert.equal(audit.some((entry) => entry.action === "report.job_completed"), true);
});

test("heavy report job exposes execution status and result", async () => {
  const context = setup();
  createReportOrder(context);

  const job = context.reports.createReportJob(context.admin, {
    type: "orders",
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  await Promise.resolve();
  const running = context.reports.getReportJob(context.admin, job.id);
  const completed = context.reports.runReportJob(context.admin, job.id);

  assert.equal(job.status, "queued");
  assert.equal(running.status, "running");
  assert.equal(completed.status, "completed");
  assert.equal(completed.result?.rows.length, 1);
});

test("worker report mode keeps jobs queued until worker claims and executes them", () => {
  const context = setup();
  createReportOrder(context);
  const reports = new ReportsStore(
    context.core,
    context.master,
    context.tms,
    context.finance,
    context.execution,
    {
      executionMode: "worker",
      jobRepository: new MemoryReportJobRepository()
    }
  );

  const job = reports.createReportJob(context.admin, {
    type: "orders",
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });
  const queued = reports.getReportJob(context.admin, job.id);
  const claimed = reports.claimNextJobForWorker();
  const running = reports.getReportJob(context.admin, job.id);
  const completed = reports.executeClaimedJob(job.id);

  assert.equal(queued.status, "queued");
  assert.ok(claimed);
  assert.equal(claimed.id, job.id);
  assert.equal(claimed.status, "running");
  assert.equal(running.status, "running");
  assert.equal(completed.status, "completed");
  assert.equal(completed.result?.rows.length, 1);
});

test("reports remain permission and tenant scoped", () => {
  const context = setup();
  createReportOrder(context);

  const secondTenantReport = context.reports.buildReport(context.secondAdmin, "orders", {
    from: "2026-06-01T00:00:00Z",
    to: "2026-06-30T23:59:59Z"
  });

  assert.equal(secondTenantReport.rows.length, 0);
  const job = context.reports.createReportJob(context.admin, { type: "orders" });
  assert.throws(() => context.reports.getReportJob(context.secondAdmin, job.id), (error) => {
    assert.equal(error instanceof ReportsError, true);
    assert.equal((error as ReportsError).code, "REPORT_JOB_NOT_FOUND");
    return true;
  });
  assert.throws(() => context.reports.getReportJob(context.secondAdmin, "missing"), (error) => {
    assert.equal(error instanceof ReportsError, true);
    assert.equal((error as ReportsError).code, "REPORT_JOB_NOT_FOUND");
    return true;
  });

  const logistician = context.core.login("logistician@demo.local", "demo-logistician-123");
  assert.ok(logistician);
  assert.equal(logistician.permissions.includes("reports.read"), true);
  const driver = context.core.login("driver@demo.local", "demo-driver-123");
  assert.ok(driver);
  assert.equal(driver.permissions.includes("reports.read"), false);
});

test("reports HTTP routes normalize aliases and enforce report permissions", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const admin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  const secondAdmin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@second.local", password: "second-admin-123" }
  });
  const driver = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123" }
  });

  const job = await httpRequest(base, "/api/v1/reports/jobs", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 202,
    body: { type: "plan-fact", from: "2026-06-01T00:00:00Z", to: "2026-06-30T23:59:59Z" }
  });
  const secondTenantRead = await httpRequest(base, `/api/v1/reports/jobs/${job.data.id}`, {
    token: secondAdmin.data.accessToken,
    expectedStatus: 404
  });
  const planFact = await httpRequest(base, "/api/v1/reports/plan-fact?from=2026-06-01T00:00:00Z&to=2026-06-30T23:59:59Z", {
    token: admin.data.accessToken
  });
  const driverDenied = await httpRequest(base, "/api/v1/reports/orders", {
    token: driver.data.accessToken,
    expectedStatus: 403
  });
  const methodDenied = await httpRequest(base, "/api/v1/reports/orders", {
    method: "PATCH",
    token: admin.data.accessToken,
    expectedStatus: 405,
    body: { ignored: true }
  });

  assert.equal(job.data.type, "plan_fact");
  assert.equal(job.data.status, "queued");
  assert.equal(secondTenantRead.data.error.code, "REPORT_JOB_NOT_FOUND");
  assert.equal(planFact.data.type, "plan_fact");
  assert.equal(driverDenied.data.error.code, "FORBIDDEN");
  assert.equal(methodDenied.data.error.code, "METHOD_NOT_ALLOWED");
});

test("internal report routes require internal token and surface worker errors", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: false,
      internalApiToken: "test-internal-token"
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const claimDenied = await httpRequest(base, "/internal/report-jobs/claim", {
    method: "POST",
    expectedStatus: 401
  });
  const executeMissing = await httpRequest(base, "/internal/report-jobs/missing/execute", {
    method: "POST",
    expectedStatus: 404,
    headers: {
      "x-liner31-internal-token": "test-internal-token"
    }
  });

  assert.equal(claimDenied.data.error.code, "INTERNAL_AUTH_REQUIRED");
  assert.equal(executeMissing.data.error.code, "REPORT_JOB_NOT_FOUND");
});

async function httpRequest(base: string, path: string, input: {
  method?: string;
  token?: string;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  expectedStatus?: number;
} = {}) {
  const response = await fetch(`${base}${path}`, {
    method: input.method ?? "GET",
    headers: {
      ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
      ...(input.headers ?? {}),
      ...(input.body ? { "content-type": "application/json" } : {})
    },
    body: input.body ? JSON.stringify(input.body) : undefined
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, input.expectedStatus ?? 200, `${input.method ?? "GET"} ${path}: ${text}`);
  return { response, data };
}
