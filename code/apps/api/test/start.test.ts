import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { DocumentsStore } from "../src/documents/store.ts";
import { FinanceStore } from "../src/finance/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { routeRequest } from "../src/routes.ts";
import { StartError, StartStore } from "../src/start/store.ts";
import { TmsStore } from "../src/tms/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const documents = new DocumentsStore(core, master, tms);
  const finance = new FinanceStore(tms);
  const routing = new RoutingStore(tms);
  const start = new StartStore(core, master, tms, documents, finance, routing);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, documents, finance, routing, start, actor };
}

function firstOrderInput(sequence = 1) {
  return {
    customerName: `ООО Быстрый клиент ${sequence}`,
    loadingAddress: "Москва, склад",
    unloadingAddress: sequence % 2 === 0 ? "Тверь, терминал" : "Казань, терминал",
    cargoName: "Сборный груз",
    cargoWeightKg: 5000,
    priceAmount: 75000 + sequence,
    plannedStartAt: `2026-08-0${sequence}T08:00:00Z`,
    plannedEndAt: `2026-08-0${sequence}T20:00:00Z`
  };
}

test("start onboarding keeps company requisites on the created organization", async () => {
  const { core, start } = setup();
  const onboarded = await start.onboard({
    organizationName: "Сбер",
    legalName: "Публичное акционерное общество \"Сбербанк России\"",
    inn: "7707083893",
    kpp: "773601001",
    ogrn: "1027700132195",
    legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
    ownerPosition: "Генеральный директор",
    adminEmail: "owner-sber@example.test",
    adminFullName: "Company Owner",
    adminPassword: "owner-password"
  });
  const actor = core.getActor(onboarded.auth.accessToken);
  assert.ok(actor);

  assert.equal(onboarded.auth.organization.legalName, "Публичное акционерное общество \"Сбербанк России\"");
  assert.equal(onboarded.auth.organization.inn, "7707083893");
  assert.equal(onboarded.auth.organization.kpp, "773601001");
  assert.equal(onboarded.auth.organization.ogrn, "1027700132195");
  assert.equal(onboarded.auth.organization.legalAddress, "117312, г. Москва, ул. Вавилова, д. 19");
  assert.equal(onboarded.auth.organization.ownerPosition, "Генеральный директор");
  assert.equal(actor.organization.legalName, "Публичное акционерное общество \"Сбербанк России\"");
});

test("start onboarding honors strict official FNS company verification", async (t) => {
  withStrictFnsMock(t);
  const { start } = setup();

  await assert.rejects(
    () => start.onboard({
      organizationName: "Сбер",
      legalName: "Публичное акционерное общество \"Сбербанк России\"",
      inn: "7707083893",
      kpp: "770101001",
      ogrn: "1027700132195",
      legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
      adminEmail: "owner-fns-mismatch@example.test",
      adminFullName: "Company Owner",
      adminPassword: "owner-password"
    }),
    (error) => {
      assert.equal(error instanceof StartError, true);
      assert.equal((error as StartError).code, "START_COMPANY_REGISTRY_MISMATCH");
      assert.equal((error as StartError).message, "КПП не совпадает с данными ФНС для этого ИНН/ОГРН.");
      return true;
    }
  );
});

test("start onboarding creates active workspace and first order with integrations available", async () => {
  const { core, tms, start } = setup();
  const onboarded = await start.onboard({
    organizationName: "Small Carrier 17",
    adminEmail: "owner17@example.test",
    adminFullName: "Small Owner",
    adminPassword: "owner-password"
  });
  const actor = core.getActor(onboarded.auth.accessToken);
  assert.ok(actor);

  const feature = start.getFeatureStatus(actor, "integrations");
  const first = await start.createFirstOrder(actor, firstOrderInput(1));

  assert.equal(onboarded.workspace.planCode, "standard");
  assert.equal(feature.enabled, true);
  assert.equal(first.order.order.customerId?.length > 0, true);
  assert.equal(first.order.points.length, 2);
  assert.equal(tms.listOrders(actor).length, 1);
  assert.equal(first.workspace.completedSteps.firstOrder, true);
});

function withStrictFnsMock(t: { after: (callback: () => void) => void }) {
  const originalFetch = globalThis.fetch;
  const originalFnsEnabled = process.env.CARGORUN_FNS_EGRUL_ENABLED;
  const originalFnsStrict = process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP;
  const originalFnsBaseUrl = process.env.CARGORUN_FNS_EGRUL_BASE_URL;
  const baseUrl = "https://start-fns.example.test/";

  process.env.CARGORUN_FNS_EGRUL_ENABLED = "true";
  process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP = "true";
  process.env.CARGORUN_FNS_EGRUL_BASE_URL = baseUrl;
  globalThis.fetch = async (input: URL | RequestInfo) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
    if (url === baseUrl) return jsonResponse({ t: "start-fns-token", captchaRequired: false });
    if (url.startsWith(`${baseUrl}search-result/start-fns-token`)) {
      return jsonResponse({
        rows: [{
          c: "ПАО СБЕРБАНК",
          cnt: "1",
          i: "7707083893",
          k: "ul",
          n: "ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО \"СБЕРБАНК РОССИИ\"",
          o: "1027700132195",
          p: "773601001",
          r: "16.08.2002",
          rn: "Г.Москва"
        }]
      });
    }
    return originalFetch(input);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalFnsEnabled === undefined) delete process.env.CARGORUN_FNS_EGRUL_ENABLED;
    else process.env.CARGORUN_FNS_EGRUL_ENABLED = originalFnsEnabled;
    if (originalFnsStrict === undefined) delete process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP;
    else process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP = originalFnsStrict;
    if (originalFnsBaseUrl === undefined) delete process.env.CARGORUN_FNS_EGRUL_BASE_URL;
    else process.env.CARGORUN_FNS_EGRUL_BASE_URL = originalFnsBaseUrl;
  });
}

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
  });
}

test("start quick-start orders are not blocked by product limits", async () => {
  const { start, actor } = setup();

  await start.createFirstOrder(actor, firstOrderInput(1));
  await start.createFirstOrder(actor, firstOrderInput(2));
  await start.createFirstOrder(actor, firstOrderInput(3));
  const fourth = await start.createFirstOrder(actor, firstOrderInput(4));

  assert.equal(fourth.workspace.usage.orders, 4);
});

test("start one-click document creates waybill and simple finance dashboard", async () => {
  const { start, actor } = setup();
  const first = await start.createFirstOrder(actor, firstOrderInput(1));

  const oneClick = start.createOneClickDocument(actor, first.order.order.id, {
    type: "waybill",
    createInvoice: true
  });
  const dashboard = start.getFinanceDashboard(actor);

  assert.equal(oneClick.document.type, "waybill");
  assert.equal(oneClick.document.status, "generated");
  assert.equal(oneClick.finance.invoicesAmount, first.order.order.priceAmount);
  assert.equal(dashboard.totals.orders, 1);
  assert.equal(dashboard.totals.invoicesAmount, first.order.order.priceAmount);
  assert.equal(oneClick.workspace.completedSteps.firstDocument, true);
});

test("start saved addresses feed suggestions and return-load recommendations", async () => {
  const { tms, start, actor } = setup();
  const saved = await start.saveAddress(actor, {
    label: "Домашний склад",
    addressText: "Москва, Тверская улица, 1",
    usage: "both"
  });
  const suggestions = await start.suggestAddresses(actor, "Москва");
  const outbound = await start.createFirstOrder(actor, {
    ...firstOrderInput(1),
    loadingAddress: "Москва, склад",
    unloadingAddress: "Казань, терминал"
  });
  const backhaul = tms.createOrder(actor, {
    plannedStartAt: "2026-08-02T08:00:00Z",
    plannedEndAt: "2026-08-02T20:00:00Z",
    cargo: { name: "Обратный груз", weightKg: 4000 },
    points: [
      { type: "loading", addressText: "Казань, терминал" },
      { type: "unloading", addressText: "Москва, склад" }
    ]
  });

  const recommendations = start.recommendReturnLoads(actor, outbound.order.order.id);

  assert.equal(suggestions.some((suggestion) => suggestion.savedAddressId === saved.id), true);
  assert.equal(recommendations[0].source, "existing_order");
  assert.equal(recommendations[0].candidateOrderId, backhaul.order.id);
  assert.equal(recommendations[0].score >= 90, true);
});

test("start HTTP routes cover onboarding, first order, one-click document and active workspace", async (t) => {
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

  const onboarding = await httpRequest(base, "/api/v1/start/onboarding", {
    method: "POST",
    expectedStatus: 201,
    body: {
      organizationName: "HTTP Small Carrier 17",
      adminEmail: `owner-${Date.now()}@example.test`,
      adminFullName: "HTTP Owner",
      adminPassword: "owner-password"
    }
  });
  const token = onboarding.data.auth.accessToken;
  const feature = await httpRequest(base, "/api/v1/start/features/integrations/check", { token });
  const order = await httpRequest(base, "/api/v1/start/first-order", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: firstOrderInput(1)
  });
  const document = await httpRequest(base, `/api/v1/start/orders/${order.data.order.order.id}/document`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: { type: "contract_request", createInvoice: true }
  });
  const dashboard = await httpRequest(base, "/api/v1/start/finance-dashboard", { token });
  await httpRequest(base, "/api/v1/start/first-order", { method: "POST", token, expectedStatus: 201, body: firstOrderInput(2) });
  await httpRequest(base, "/api/v1/start/first-order", { method: "POST", token, expectedStatus: 201, body: firstOrderInput(3) });
  const fourth = await httpRequest(base, "/api/v1/start/first-order", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: firstOrderInput(4)
  });

  assert.equal(onboarding.data.workspace.planCode, "standard");
  assert.equal(feature.data.enabled, true);
  assert.equal(order.data.order.points.length, 2);
  assert.equal(document.data.document.status, "generated");
  assert.equal(dashboard.data.totals.orders, 1);
  assert.equal(fourth.data.workspace.usage.orders, 4);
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
