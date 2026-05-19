import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { AdminPlatformStore } from "../src/admin-platform/store.ts";
import { CoreStore } from "../src/core/store.ts";
import { DocumentsStore } from "../src/documents/store.ts";
import { IntegrationsStore } from "../src/integrations/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { routeRequest } from "../src/routes.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";

function setupLocal() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const routing = new RoutingStore(tms);
  const documents = new DocumentsStore(core, master, tms);
  const integrations = new IntegrationsStore(master, tms);
  const adminPlatform = new AdminPlatformStore(core, routing, documents, integrations, master);
  tms.bindFormPolicy(adminPlatform);

  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, routing, documents, integrations, adminPlatform, actor };
}

test("admin platform manages modules, schemas, service users and platform billing", async () => {
  const context = setupLocal();
  const { actor, adminPlatform, tms, routing, documents, integrations } = context;

  await routing.createTemplate(actor, {
    name: "Шаблон Москва-Тверь",
    pointAddresses: [
      { type: "loading", addressText: "Москва", lat: 55.7558, lon: 37.6173 },
      { type: "unloading", addressText: "Тверь", lat: 56.8587, lon: 35.9176 }
    ]
  });
  documents.createTemplate(actor, {
    code: "waybill_admin",
    name: "Путевой лист",
    type: "waybill",
    body: "demo"
  });
  integrations.createSystem(actor, {
    code: "erp-main",
    name: "ERP Main"
  });

  const workspace = adminPlatform.getWorkspace(actor);
  assert.equal(workspace.catalog.routeTemplates.length >= 1, true);
  assert.equal(workspace.catalog.documentTemplates.length >= 1, true);
  assert.equal(workspace.catalog.integrationSystems.length, 1);

  adminPlatform.updateFieldSchema(actor, "cargo", "name", { required: true });
  assert.throws(() => tms.createOrder(actor, {
    plannedStartAt: "2026-06-01T08:00:00Z",
    plannedEndAt: "2026-06-01T20:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тверь, склад" }
    ]
  }), /Груз/i);

  adminPlatform.updateFieldSchema(actor, "cargo", "name", { required: false });
  const orderWithoutCargo = tms.createOrder(actor, {
    plannedStartAt: "2026-06-01T08:00:00Z",
    plannedEndAt: "2026-06-01T20:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тверь, склад" }
    ]
  });
  assert.equal(orderWithoutCargo.order.id.length > 0, true);

  adminPlatform.updateFieldSchema(actor, "order", "customerId", { required: true });
  assert.throws(() => tms.createOrder(actor, {
    plannedStartAt: "2026-06-02T08:00:00Z",
    plannedEndAt: "2026-06-02T20:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Казань, терминал" }
    ]
  }), /Контрагент/i);

  const serviceUser = adminPlatform.createServiceUser(actor, {
    name: "ERP Sync",
    scopes: ["orders.export", "orders.import"]
  });
  const rotated = adminPlatform.rotateServiceUser(actor, serviceUser.serviceUser.id);
  const disabled = adminPlatform.disableServiceUser(actor, serviceUser.serviceUser.id);

  assert.equal(serviceUser.credentials.password.length > 10, true);
  assert.equal(rotated.credentials.password.length > 10, true);
  assert.equal(disabled.serviceUser.status, "disabled");

  const account = adminPlatform.updateBillingAccount(actor, {
    edition: "school",
    licenseStatus: "active",
    seatsIncluded: 10
  });
  const document = adminPlatform.createBillingDocument(actor, {
    amount: 12000,
    currency: "rub",
    periodFrom: "2026-06-01T00:00:00Z",
    periodTo: "2026-06-30T23:59:59Z"
  });
  adminPlatform.createBillingPayment(actor, {
    documentId: document.id,
    amount: 7000,
    currency: "rub"
  });
  adminPlatform.createBillingWriteOff(actor, {
    documentId: document.id,
    amount: 5000,
    currency: "rub",
    reason: "Школьная скидка"
  });
  const billing = adminPlatform.getWorkspace(actor);

  assert.equal(account.edition, "school");
  assert.equal(billing.billingDocuments[0].status, "paid");
  assert.equal(billing.billingSummary.outstandingAmount, 0);

  adminPlatform.updateModule(actor, "integrations", {
    enabled: true,
    minimumEdition: "pro",
    earlyAccessEnabled: false
  });
  const blocked = adminPlatform.checkPermission(actor, "integrations.manage");
  adminPlatform.updateModule(actor, "integrations", { earlyAccessEnabled: true });
  const allowed = adminPlatform.checkPermission(actor, "integrations.manage");

  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "MODULE_EDITION_BLOCKED");
  assert.equal(allowed.ok, true);
});

test("admin platform HTTP routes guard modules and apply dynamic form requirements", async (t) => {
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
  const token = admin.data.accessToken;

  const version = await httpRequest(base, "/api/v1/version", { token });
  const workspace = await httpRequest(base, "/api/v1/admin-platform/workspace", { token });
  const disabledModule = await httpRequest(base, "/api/v1/admin-platform/modules/communications", {
    method: "PATCH",
    token,
    body: { enabled: false }
  });
  const communicationsDenied = await httpRequest(base, "/api/v1/communications/inbox", {
    token,
    expectedStatus: 403
  });
  await httpRequest(base, "/api/v1/admin-platform/modules/communications", {
    method: "PATCH",
    token,
    body: { enabled: true }
  });

  await httpRequest(base, "/api/v1/admin-platform/field-schemas/order/customerId", {
    method: "PATCH",
    token,
    body: { required: true }
  });
  const invalidOrder = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token,
    expectedStatus: 400,
    body: {
      plannedStartAt: "2026-06-05T08:00:00Z",
      plannedEndAt: "2026-06-05T20:00:00Z",
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Тверь, склад" }
      ]
    }
  });
  await httpRequest(base, "/api/v1/admin-platform/field-schemas/order/customerId", {
    method: "PATCH",
    token,
    body: { required: false }
  });

  assert.equal(version.data.stage, "stage_32_public_api_contract");
  assert.equal(workspace.data.modules.length > 0, true);
  assert.equal(disabledModule.data.module.enabled, false);
  assert.equal(communicationsDenied.data.error.code, "MODULE_DISABLED");
  assert.equal(invalidOrder.data.error.code, "DYNAMIC_FIELD_REQUIRED");
});

async function httpRequest(
  base: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    expectedStatus?: number;
    body?: Record<string, unknown>;
  } = {}
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json();
  assert.equal(response.status, options.expectedStatus ?? 200);
  return { status: response.status, data };
}
