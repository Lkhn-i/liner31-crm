import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { DocumentsStore } from "../src/documents/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { ApiIntegrationAdapter, FileIntegrationAdapter, type DeliveryProviderAdapter } from "../src/integrations/adapters.ts";
import { IntegrationsStore } from "../src/integrations/store.ts";
import { routeRequest } from "../src/routes.ts";

function setup(input: { deliveryAdapter?: DeliveryProviderAdapter } = {}) {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const tracking = new TrackingStore(master, tms);
  const documents = new DocumentsStore(core, master, tms);
  const integrations = new IntegrationsStore(master, tms, tracking, documents, input.deliveryAdapter);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  const system = integrations.createSystem(actor, {
    code: `1c-${Math.random().toString(16).slice(2)}`,
    name: "1C Demo",
    type: "1c",
    transport: "file"
  });
  return { core, master, tms, tracking, documents, integrations, actor, system };
}

function runImport(context: ReturnType<typeof setup>, entityType: "vehicles" | "trailers" | "drivers" | "orders", rows: Record<string, unknown>[]) {
  const task = context.integrations.createImportTask(context.actor, context.system.id, entityType, { rows });
  return context.integrations.runTask(context.actor, task.id);
}

function importVehicleAndDriver(context: ReturnType<typeof setup>) {
  runImport(context, "vehicles", [
    { externalId: "veh-erp-1", plateNumber: "Е101КХ799", brand: "KAMAZ" }
  ]);
  runImport(context, "drivers", [
    { externalId: "drv-erp-1", fullName: "ERP Driver", phone: "+79990001111" }
  ]);
}

function createOrder(context: ReturnType<typeof setup>, number = "ERP-001") {
  return context.tms.createOrder(context.actor, {
    number,
    plannedStartAt: "2026-07-01T06:00:00Z",
    plannedEndAt: "2026-07-01T18:00:00Z",
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Казань" }
    ]
  });
}

test("master-data imports are idempotent by external mapping", () => {
  const context = setup();

  const first = runImport(context, "vehicles", [
    { externalId: "veh-erp-1", plateNumber: "Е101КХ799", brand: "KAMAZ" }
  ]);
  const second = runImport(context, "vehicles", [
    { externalId: "veh-erp-1", plateNumber: "Е101КХ799", brand: "SITRAK" }
  ]);
  runImport(context, "trailers", [
    { externalId: "trl-erp-1", plateNumber: "Т101ТТ799", trailerType: "semi_trailer" }
  ]);
  runImport(context, "drivers", [
    { externalId: "drv-erp-1", fullName: "ERP Driver" },
    { externalId: "drv-erp-1", fullName: "ERP Driver Updated" }
  ]);

  const vehicles = context.master.listVehicles(context.actor, true).filter((vehicle) => vehicle.externalIds[context.system.code] === "veh-erp-1");
  const drivers = context.master.listDrivers(context.actor, true).filter((driver) => driver.externalIds[context.system.code] === "drv-erp-1");

  assert.equal(first.result?.created, 1);
  assert.equal(second.result?.updated, 1);
  assert.equal(vehicles.length, 1);
  assert.equal(vehicles[0].brand, "SITRAK");
  assert.equal(drivers.length, 1);
  assert.equal(drivers[0].fullName, "ERP Driver Updated");
  assert.equal(context.integrations.listMappings(context.actor, { systemId: context.system.id }).length, 3);
});

test("order import creates and then updates by external id without duplicates", () => {
  const context = setup();
  importVehicleAndDriver(context);

  const first = runImport(context, "orders", [
    {
      externalId: "ord-erp-1",
      number: "ERP-001",
      customerExternalId: "cust-erp-1",
      customerName: "ООО ERP Customer",
      plannedStartAt: "2026-07-01T06:00:00Z",
      plannedEndAt: "2026-07-01T18:00:00Z",
      priceAmount: 100000,
      priceCurrency: "RUB",
      cargo: { name: "ERP cargo" },
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Казань" }
      ],
      vehicleExternalId: "veh-erp-1",
      driverExternalId: "drv-erp-1"
    }
  ]);
  const second = runImport(context, "orders", [
    {
      externalId: "ord-erp-1",
      number: "ERP-001",
      customerExternalId: "cust-erp-1",
      plannedStartAt: "2026-07-01T06:00:00Z",
      plannedEndAt: "2026-07-01T18:00:00Z",
      priceAmount: 125000,
      cargo: { name: "ERP cargo updated" },
      vehicleExternalId: "veh-erp-1",
      driverExternalId: "drv-erp-1"
    }
  ]);

  const orders = context.tms.listOrders(context.actor).filter((order) => order.number === "ERP-001");
  const assignments = context.tms.listAssignments(context.actor, orders[0].id);

  assert.equal(first.result?.created, 1);
  assert.equal(second.result?.updated, 1);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].priceAmount, 125000);
  assert.equal(assignments.length, 1);
  assert.equal(context.integrations.listMappings(context.actor, { systemId: context.system.id, entityType: "order" })[0].externalId, "ord-erp-1");
});

test("sync task exposes row errors and retry can replace failed payload", () => {
  const context = setup();
  const task = context.integrations.createImportTask(context.actor, context.system.id, "vehicles", {
    rows: [{ externalId: "veh-bad-1", brand: "No plate" }]
  });

  const failed = context.integrations.runTask(context.actor, task.id);
  const retry = context.integrations.retryTask(context.actor, task.id, {
    payload: {
      rows: [{ externalId: "veh-bad-1", plateNumber: "Е202КХ799", brand: "Fixed" }]
    }
  });
  const completed = context.integrations.runTask(context.actor, retry.id);
  const logs = context.integrations.listLogs(context.actor, { taskId: task.id });

  assert.equal(failed.status, "failed");
  assert.equal(failed.errors[0].rowNumber, 1);
  assert.equal(failed.errors[0].code, "SYNC_FIELD_REQUIRED");
  assert.equal(retry.status, "queued");
  assert.equal(completed.status, "success");
  assert.equal(logs.some((log) => log.status === "failed" && log.externalId === "veh-bad-1"), true);
});

test("failed sync task moves to dead-letter and can be replayed with a new idempotency key", async () => {
  const context = setup();
  const task = context.integrations.createImportTask(context.actor, context.system.id, "vehicles", {
    rows: [{ externalId: "veh-dlq-1", brand: "Broken row" }],
    maxAttempts: 1,
    idempotencyKey: "sync-dlq-1"
  });

  const failed = context.integrations.runTask(context.actor, task.id);
  const deadLetters = context.integrations.listDeadLetters(context.actor, { sourceType: "sync_task", status: "open" });
  const deadLetter = deadLetters.find((item) => item.sourceId === task.id);
  assert.ok(deadLetter);
  const replayed = await context.integrations.replayDeadLetter(context.actor, deadLetter.id, {
    payload: {
      rows: [{ externalId: "veh-dlq-1", plateNumber: "Е303КХ799", brand: "Recovered" }]
    },
    idempotencyKey: "sync-dlq-1-replay"
  });
  assert.ok("task" in replayed);
  const completed = context.integrations.runTask(context.actor, replayed.task.id);

  assert.equal(failed.status, "failed");
  assert.equal(failed.deadLetterId, deadLetter.id);
  assert.equal(replayed.deadLetter.status, "replayed");
  assert.equal(completed.status, "success");
});

test("order status and execution facts are exported through mappings", () => {
  const context = setup();
  importVehicleAndDriver(context);
  runImport(context, "orders", [
    {
      externalId: "ord-erp-1",
      number: "ERP-001",
      customerExternalId: "cust-erp-1",
      customerName: "ООО ERP Customer",
      plannedStartAt: "2026-07-01T06:00:00Z",
      plannedEndAt: "2026-07-01T18:00:00Z",
      cargo: { name: "ERP cargo" },
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Казань" }
      ],
      vehicleExternalId: "veh-erp-1",
      driverExternalId: "drv-erp-1"
    }
  ]);
  const order = context.tms.listOrders(context.actor).find((item) => item.number === "ERP-001");
  assert.ok(order);
  const details = context.tms.getOrder(context.actor, order.id);
  assert.ok(details);
  context.tms.updatePoint(context.actor, order.id, details.points[0].id, { actualArrivalAt: "2026-07-01T06:30:00Z" });
  context.tms.markReady(context.actor, order.id);
  context.tms.start(context.actor, order.id);
  const completed = context.tms.complete(context.actor, order.id);

  const statusTask = context.integrations.createExportTask(context.actor, context.system.id, "order_statuses", { orderIds: [order.id] });
  const statusExport = context.integrations.runTask(context.actor, statusTask.id);
  const factTask = context.integrations.createExportTask(context.actor, context.system.id, "execution_facts", { orderIds: [order.id] });
  const factExport = context.integrations.runTask(context.actor, factTask.id);

  assert.equal(completed.order.status, "completed");
  assert.equal(statusExport.status, "success");
  assert.equal(statusExport.result?.rows?.[0].externalId, "ord-erp-1");
  assert.equal(statusExport.result?.rows?.[0].status, "completed");
  assert.equal(factExport.result?.rows?.[0].externalId, "ord-erp-1");
  assert.equal(Array.isArray(factExport.result?.rows?.[0].points), true);
});

test("file adapter contract supports pull import and push export", async () => {
  const context = setup();
  const adapter = new FileIntegrationAdapter();
  adapter.seedInbound(context.system.id, "drivers", [
    { externalId: "drv-file-1", fullName: "File Driver" }
  ]);

  const imported = await context.integrations.importFromAdapter(context.actor, context.system.id, "drivers", adapter);
  runImport(context, "orders", [
    {
      externalId: "ord-file-1",
      number: "FILE-001",
      plannedStartAt: "2026-07-01T06:00:00Z",
      plannedEndAt: "2026-07-01T18:00:00Z",
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Казань" }
      ]
    }
  ]);
  const order = context.tms.listOrders(context.actor).find((item) => item.number === "FILE-001");
  assert.ok(order);
  const exported = await context.integrations.exportToAdapter(context.actor, context.system.id, "order_statuses", adapter, { orderIds: [order.id] });

  assert.equal(imported.status, "success");
  assert.equal(exported.result?.pushed, true);
  assert.equal(adapter.listOutbound(context.system.id)[0].rows[0].externalId, "ord-file-1");
});

test("api adapter contract supports pull import and push export", async (t) => {
  const context = setup();
  const receivedPushes: Record<string, unknown>[][] = [];
  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/import/drivers") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ rows: [{ externalId: "drv-api-1", fullName: "API Driver" }] }));
      return;
    }
    if (request.method === "POST" && request.url === "/export/order_statuses") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        receivedPushes.push(body.rows ?? []);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ accepted: Array.isArray(body.rows) ? body.rows.length : 0, reference: "api://push/1" }));
      });
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  context.integrations.updateSystem(context.actor, context.system.id, {
    transport: "api",
    baseUrl
  });

  const adapter = new ApiIntegrationAdapter();
  const imported = await context.integrations.importFromAdapter(context.actor, context.system.id, "drivers", adapter);
  runImport(context, "orders", [
    {
      externalId: "ord-api-1",
      number: "API-001",
      plannedStartAt: "2026-07-01T06:00:00Z",
      plannedEndAt: "2026-07-01T18:00:00Z",
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Казань" }
      ]
    }
  ]);
  const order = context.tms.listOrders(context.actor).find((item) => item.number === "API-001");
  assert.ok(order);
  const exported = await context.integrations.exportToAdapter(context.actor, context.system.id, "order_statuses", adapter, {
    orderIds: [order.id]
  });

  assert.equal(imported.status, "success");
  assert.equal(exported.result?.pushed, true);
  assert.equal(receivedPushes.length, 1);
  assert.equal(receivedPushes[0][0].externalId, "ord-api-1");
});

test("delivery provider send is idempotent by explicit key and logs one attempt", async () => {
  const sent: DeliverySendInput[] = [];
  const context = setup({
    deliveryAdapter: {
      async test() {
        return { ok: true, status: "active", message: "tested", checkedAt: new Date().toISOString() };
      },
      async send(_provider, input) {
        sent.push(input);
        return { providerMessageId: `msg-${sent.length}`, message: "accepted" };
      }
    }
  });
  const provider = context.integrations.createDeliveryProvider(context.actor, {
    code: "ops-email",
    name: "Ops Email",
    channel: "email",
    baseUrl: "http://delivery.test",
    authType: "token",
    secret: "top-secret"
  });

  const first = await context.integrations.sendDelivery(context.actor, provider.id, {
    recipient: "ops@demo.local",
    subject: "Liner31 CRM",
    body: "Integration alert",
    idempotencyKey: "delivery-1"
  });
  const second = await context.integrations.sendDelivery(context.actor, provider.id, {
    recipient: "ops@demo.local",
    subject: "Liner31 CRM",
    body: "Integration alert",
    idempotencyKey: "delivery-1"
  });
  const attempts = context.integrations.listDeliveryAttempts(context.actor, { providerId: provider.id });

  assert.equal(sent.length, 1);
  assert.equal(first.id, second.id);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].status, "success");
});

test("monitoring overview aggregates Wialon, Diadoc and CDEK operator activity through owner read models", async () => {
  const context = setup();
  const providerConnection = context.tracking.createProviderConnection(context.actor, {
    provider: "wialon",
    name: "Wialon Ops",
    status: "error",
    password: "secret"
  });
  const order = createOrder(context, "OPS-001");
  const generated = context.documents.generateWaybill(context.actor, order.order.id);
  const edoConnection = context.documents.createEdoConnection(context.actor, {
    provider: "diadoc",
    name: "Diadoc Ops",
    password: "secret"
  });
  await context.documents.sendToEdo(context.actor, generated.document.id, {
    connectionId: edoConnection.id,
    recipientBoxId: "box-ops"
  });
  await context.documents.createOriginalDelivery(context.actor, generated.document.id, {
    provider: "cdek",
    trackingNumber: "CDEK-DONE-OPS"
  });

  const feed = context.integrations.listOperatorFeed(context.actor, 50);
  const alerts = context.integrations.listAlerts(context.actor, 50);
  const monitoring = context.integrations.getMonitoringOverview(context.actor, 20);

  assert.ok(feed.some((entry) => entry.provider === "wialon" && entry.category === "provider_connection" && entry.providerId === providerConnection.id));
  assert.ok(feed.some((entry) => entry.provider === "diadoc" && entry.category === "edo_status"));
  assert.ok(feed.some((entry) => entry.provider === "cdek" && entry.category === "original_delivery"));
  assert.ok(alerts.some((entry) => entry.provider === "wialon"));
  assert.ok(monitoring.totals.alerts >= 1);
});

test("integrations HTTP routes expose delivery, dead-letter replay and monitoring endpoints", async (t) => {
  let sendCalls = 0;
  const providerServer = createServer((request, response) => {
    if (request.method === "POST" && request.url === "/test") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ok: true, status: "active", message: "provider tested" }));
      return;
    }
    if (request.method === "POST" && request.url === "/send") {
      sendCalls += 1;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ providerMessageId: `http-msg-${sendCalls}`, message: "provider accepted" }));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => providerServer.close(() => resolve())));

  const apiServer = createServer((request, response) => {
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
  await new Promise<void>((resolve) => apiServer.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => apiServer.close(() => resolve())));

  const providerBase = `http://127.0.0.1:${(providerServer.address() as AddressInfo).port}`;
  const base = `http://127.0.0.1:${(apiServer.address() as AddressInfo).port}`;
  const admin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  const driver = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123" }
  });
  const system = await httpRequest(base, "/api/v1/integrations/systems", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { code: `http-1c-${Date.now()}`, name: "HTTP 1C", transport: "file" }
  });
  const task = await httpRequest(base, `/api/v1/integrations/systems/${system.data.id}/import/vehicles`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 202,
    body: {
      rows: [{ externalId: "veh-http-dlq", brand: "Broken" }],
      maxAttempts: 1,
      idempotencyKey: `task-http-${Date.now()}`
    }
  });
  const failed = await httpRequest(base, `/api/v1/integrations/tasks/${task.data.id}/run`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const deadLetters = await httpRequest(base, "/api/v1/integrations/dead-letters?sourceType=sync_task&status=open", {
    token: admin.data.accessToken
  });
  const taskDeadLetter = deadLetters.data.data.find((item: { sourceId: string }) => item.sourceId === task.data.id);
  assert.ok(taskDeadLetter);
  const provider = await httpRequest(base, "/api/v1/integrations/delivery/providers", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      code: `ops-email-${Date.now()}`,
      name: "HTTP Ops Email",
      channel: "email",
      baseUrl: providerBase,
      authType: "token",
      secret: "top-secret"
    }
  });
  const tested = await httpRequest(base, `/api/v1/integrations/delivery/providers/${provider.data.id}/test`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {}
  });
  const sent = await httpRequest(base, `/api/v1/integrations/delivery/providers/${provider.data.id}/send`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      recipient: "ops@demo.local",
      body: "HTTP delivery",
      idempotencyKey: "http-delivery-1"
    }
  });
  const deduped = await httpRequest(base, `/api/v1/integrations/delivery/providers/${provider.data.id}/send`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      recipient: "ops@demo.local",
      body: "HTTP delivery",
      idempotencyKey: "http-delivery-1"
    }
  });
  const replay = await httpRequest(base, `/api/v1/integrations/dead-letters/${taskDeadLetter.id}/replay`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      payload: {
        rows: [{ externalId: "veh-http-dlq", plateNumber: "Е404КХ799", brand: "Recovered" }]
      },
      idempotencyKey: `task-http-replay-${Date.now()}`
    }
  });
  const replayedTask = await httpRequest(base, `/api/v1/integrations/tasks/${replay.data.task.id}/run`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const attempts = await httpRequest(base, `/api/v1/integrations/delivery/attempts?providerId=${provider.data.id}`, {
    token: admin.data.accessToken
  });
  const feed = await httpRequest(base, "/api/v1/integrations/operator-feed?limit=20", {
    token: admin.data.accessToken
  });
  const monitoring = await httpRequest(base, "/api/v1/integrations/monitoring?limit=20", {
    token: admin.data.accessToken
  });
  const forbidden = await httpRequest(base, "/api/v1/integrations/systems", {
    token: driver.data.accessToken,
    expectedStatus: 403
  });

  assert.equal(failed.data.status, "failed");
  assert.equal(tested.data.ok, true);
  assert.equal(sent.data.id, deduped.data.id);
  assert.equal(sendCalls, 1);
  assert.equal(replayedTask.data.status, "success");
  assert.equal(attempts.data.data.filter((item: { idempotencyKey?: string }) => item.idempotencyKey === "http-delivery-1").length, 1);
  assert.equal(feed.data.data.some((item: { category: string }) => item.category === "delivery_attempt"), true);
  assert.equal(monitoring.data.data.totals.openDeadLetters >= 0, true);
  assert.equal(forbidden.data.error.code, "FORBIDDEN");
});

async function httpRequest(base: string, path: string, input: {
  method?: string;
  token?: string;
  body?: Record<string, unknown>;
  expectedStatus?: number;
} = {}) {
  const response = await fetch(`${base}${path}`, {
    method: input.method ?? "GET",
    headers: {
      ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
      ...(input.body ? { "content-type": "application/json" } : {})
    },
    body: input.body ? JSON.stringify(input.body) : undefined
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, input.expectedStatus ?? 200, `${input.method ?? "GET"} ${path}: ${text}`);
  return { response, data };
}
