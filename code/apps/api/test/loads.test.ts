import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { LoadsStore } from "../src/loads/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { routeRequest } from "../src/routes.ts";
import { TmsStore } from "../src/tms/store.ts";

function setupLocal() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const loads = new LoadsStore(master, tms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, loads, actor };
}

test("loads store keeps marketplace lifecycle separate from converted TMS order", () => {
  const { master, tms, loads, actor } = setupLocal();
  const carrier = master.createCounterparty(actor, {
    name: uniqueValue("ООО Перевозчик"),
    type: "carrier",
    contactPhone: "+79990001234"
  });
  const customer = master.createCounterparty(actor, {
    name: uniqueValue("ООО Грузовладелец"),
    type: "customer"
  });
  const partner = loads.createPartnerOrganization(actor, {
    counterpartyId: carrier.id,
    rating: 4.8,
    completedTrips: 28,
    delayedTrips: 1
  });
  const offer = loads.createTransportOffer(actor, {
    partnerOrganizationId: partner.id,
    vehiclePlateNumber: uniqueValue("С777СС799"),
    driverName: "Петр Водитель",
    loadingCity: "Москва",
    unloadingCity: "Казань",
    askAmount: 78000,
    trackingAvailable: true
  });
  const loadOrder = loads.createOrder(actor, {
    title: "Перевозка бытовой техники",
    contour: "public_marketplace",
    priceMode: "auction",
    priceAmount: 82000,
    cargoOwnerId: customer.id,
    cargo: { name: "Бытовая техника", weightKg: 7000 },
    availableFrom: "2026-10-01T06:00:00Z",
    availableTo: "2026-10-01T20:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Казань, терминал" }
    ]
  });

  const watch = loads.watchOrder(actor, loadOrder.order.id, { note: "Наблюдать за ставками" });
  const response = loads.createResponse(actor, loadOrder.order.id, {
    partnerOrganizationId: partner.id,
    availableTransportOfferId: offer.id,
    priceAmount: 76000,
    trackingAvailable: true,
    message: "Готовы выйти в рейс"
  });
  const selected = loads.selectResponse(actor, loadOrder.order.id, response.id, {
    note: "Берем победителя аукциона"
  });
  const plan = loads.createSelectionPlan(actor, loadOrder.order.id, {
    notes: "Собрать shortlist по ставке и рейтингу"
  });
  const chosenPlan = loads.selectPlanCandidate(actor, plan.id, {
    candidateId: plan.candidates[0].candidateId,
    candidateType: plan.candidates[0].candidateType,
    note: "Подходит по GPS и рейтингу"
  });
  const converted = loads.convertOrder(actor, loadOrder.order.id, {
    note: "Передать в внутренний TMS контур"
  });

  const internal = tms.getOrder(actor, converted.internalOrder.order.id);
  assert.ok(internal);
  assert.equal(watch.orderId, loadOrder.order.id);
  assert.equal(selected.order.status, "carrier_selected");
  assert.equal(chosenPlan.status, "selected");
  assert.equal(converted.order.order.status, "converted");
  assert.equal(converted.order.order.convertedOrderId, converted.internalOrder.order.id);
  assert.equal(converted.internalOrder.order.status, "draft");
  assert.equal(converted.internalOrder.order.carrierCounterpartyId, carrier.id);
  assert.equal(internal.points.length, 2);
  assert.equal(loads.listWatchedOrders(actor).length, 1);
  assert.equal(loads.listOrders(actor).length, 1);
});

test("loads partners are explicit carrier counterparty profiles and dedupe by card", () => {
  const { master, loads, actor } = setupLocal();
  const carrier = master.createCounterparty(actor, {
    name: uniqueValue("ООО Партнерская Карточка"),
    type: "carrier"
  });

  const first = loads.createPartnerOrganization(actor, {
    counterpartyId: carrier.id,
    rating: 4.1,
    completedTrips: 5
  });
  const second = loads.createPartnerOrganization(actor, {
    counterpartyId: carrier.id,
    rating: 4.9,
    delayedTrips: 1
  });
  const byName = loads.createPartnerOrganization(actor, {
    name: uniqueValue("ООО Новый Перевозчик из Loads"),
    rating: 4.2
  });

  assert.equal(first.id, second.id);
  assert.equal(second.rating, 4.9);
  assert.equal(loads.listPartnerOrganizations(actor).filter((partner) => partner.counterpartyId === carrier.id).length, 1);
  assert.equal(master.getCounterparty(actor, byName.counterpartyId!)?.type, "carrier");
});

test("blocked carrier cannot be selected or converted from loads", () => {
  const { master, loads, actor } = setupLocal();
  const carrier = master.createCounterparty(actor, { name: uniqueValue("ООО Заблокированный Перевозчик"), type: "carrier" });
  const customer = master.createCounterparty(actor, { name: uniqueValue("ООО Клиент"), type: "customer" });
  const partner = loads.createPartnerOrganization(actor, { counterpartyId: carrier.id });
  const order = loads.createOrder(actor, {
    title: "Перевозка с проверкой блокировки",
    cargoOwnerId: customer.id,
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Тверь" }
    ]
  });

  master.blockCarrier(actor, carrier.id, { code: "quality_incidents", comment: "Критичный инцидент качества" });

  assert.throws(() => loads.createResponse(actor, order.order.id, {
    partnerOrganizationId: partner.id,
    priceAmount: 10000
  }), /Carrier is blocked/);
});

test("loads HTTP routes support marketplace flow and enforce permissions", async (t) => {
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
  const driver = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123" }
  });
  const token = admin.data.accessToken;

  const version = await httpRequest(base, "/api/v1/version", { token });
  const partner = await httpRequest(base, "/api/v1/loads/partners", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      name: uniqueValue("Партнер"),
      contour: "private_network",
      rating: 4.5
    }
  });
  assert.equal(Boolean(partner.data.counterpartyId), true);
  const offer = await httpRequest(base, "/api/v1/loads/offers", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      partnerOrganizationId: partner.data.id,
      vehiclePlateNumber: uniqueValue("А555АА799"),
      driverName: "Нанятый водитель",
      loadingCity: "Москва",
      unloadingCity: "Казань",
      askAmount: 74000,
      trackingAvailable: true
    }
  });
  const order = await httpRequest(base, "/api/v1/loads/orders", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      title: uniqueValue("Маркетплейс заказ"),
      contour: "public_marketplace",
      priceMode: "price_offer",
      priceAmount: 79000,
      availableFrom: "2026-10-03T06:00:00Z",
      availableTo: "2026-10-03T20:00:00Z",
      cargo: { name: "Паллеты", weightKg: 6500 },
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Казань, терминал" }
      ]
    }
  });
  const watched = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}/watch`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: { note: "Следить до конверсии" }
  });
  const response = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}/responses`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      partnerOrganizationId: partner.data.id,
      availableTransportOfferId: offer.data.id,
      priceAmount: 73000,
      trackingAvailable: true
    }
  });
  const selectedResponse = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}/select-response/${response.data.id}`, {
    method: "POST",
    token,
    body: { note: "Выбираем перевозчика" }
  });
  const plan = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}/selection-plans`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: { notes: "Построить forwarding shortlist" }
  });
  const selectedPlan = await httpRequest(base, `/api/v1/loads/selection-plans/${plan.data.id}/select`, {
    method: "POST",
    token,
    body: {
      candidateId: plan.data.candidates[0].candidateId,
      candidateType: plan.data.candidates[0].candidateType
    }
  });
  const converted = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}/convert`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: { note: "Создать внутренний order" }
  });
  const details = await httpRequest(base, `/api/v1/loads/orders/${order.data.order.id}`, { token });
  const watchedList = await httpRequest(base, "/api/v1/loads/watched-orders", { token });
  const driverDenied = await httpRequest(base, "/api/v1/loads/orders", {
    token: driver.data.accessToken,
    expectedStatus: 403
  });

  assert.equal(version.data.stage, "stage_36_fns_registry_desktop_packaging");
  assert.equal(watched.data.orderId, order.data.order.id);
  assert.equal(selectedResponse.data.order.status, "carrier_selected");
  assert.equal(selectedPlan.data.status, "selected");
  assert.equal(converted.data.order.order.status, "converted");
  assert.equal(converted.data.internalOrder.order.carrierCounterpartyId, partner.data.counterpartyId);
  assert.equal(details.data.responses.length, 1);
  assert.equal(watchedList.data.data.length >= 1, true);
  assert.equal(driverDenied.data.error.code, "FORBIDDEN");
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
  assert.equal(response.status, options.expectedStatus ?? 200, `${options.method ?? "GET"} ${path}`);
  return { status: response.status, data };
}

function uniqueValue(prefix: string) {
  return `${prefix}-${Math.random().toString(16).slice(2, 8)}`;
}
