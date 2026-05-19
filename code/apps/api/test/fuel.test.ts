import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { FinanceStore } from "../src/finance/store.ts";
import { FuelError, FuelStore } from "../src/fuel/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { routeRequest } from "../src/routes.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";
import type { Actor } from "../src/core/types.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const routing = new RoutingStore(tms);
  const tracking = new TrackingStore(master, tms);
  const finance = new FinanceStore(tms);
  const fuel = new FuelStore(core, master, tms, routing, tracking, finance);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, routing, tracking, finance, fuel, actor };
}

async function createFuelSetup() {
  const ctx = setup();
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const station = await ctx.fuel.createStation(ctx.actor, {
    name: "АЗС Восток",
    network: "DemoFuel",
    addressText: "Москва, Тверская улица, 1",
    amenities: ["truck_parking"]
  });
  ctx.fuel.createPrice(ctx.actor, station.id, {
    fuelType: "diesel",
    pricePerLiter: 62,
    discountPercent: 5
  });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Магистральный дизель",
    vehicleId: vehicle.id,
    consumptionLPer100Km: 30,
    reserveLiters: 80,
    minRefuelLiters: 60,
    maxRefuelLiters: 450,
    maxPricePerLiter: 61,
    preferredStationIds: [station.id]
  });
  const order = ctx.tms.createOrder(ctx.actor, {
    plannedStartAt: "2026-09-01T08:00:00Z",
    plannedEndAt: "2026-09-01T20:00:00Z",
    priceAmount: 120000,
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Казань, терминал" }
    ]
  });
  ctx.tms.createAssignment(ctx.actor, order.order.id, { vehicleId: vehicle.id });
  return { ...ctx, vehicle, station, policy, order };
}

function getActor(core: CoreStore, email: string, password: string): Actor {
  const login = core.login(email, password);
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return actor;
}

function createAssignedOrder(ctx: ReturnType<typeof setup>, vehicleId: string) {
  const order = ctx.tms.createOrder(ctx.actor, {
    plannedStartAt: "2026-09-04T08:00:00Z",
    plannedEndAt: "2026-09-04T20:00:00Z",
    priceAmount: 90000,
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Казань, терминал" }
    ]
  });
  ctx.tms.createAssignment(ctx.actor, order.order.id, { vehicleId });
  return order;
}

function assertFuelError(error: unknown, code: string, statusCode?: number) {
  assert.equal(error instanceof FuelError, true);
  assert.equal((error as FuelError).code, code);
  if (statusCode !== undefined) assert.equal((error as FuelError).statusCode, statusCode);
  return true;
}

test("fuel builds plan for order route with station price and policy snapshot", async () => {
  const { fuel, actor, order, policy, station } = await createFuelSetup();

  const plan = await fuel.planOrderFuel(actor, order.order.id, {
    startFuelLiters: 70,
    policyId: policy.id
  });

  assert.equal(plan.orderId, order.order.id);
  assert.equal(plan.policyId, policy.id);
  assert.equal(plan.routeVersionId.length > 0, true);
  assert.equal(plan.stops.length, 1);
  assert.equal(plan.stops[0].stationId, station.id);
  assert.equal(plan.stops[0].basePricePerLiter, 62);
  assert.equal(plan.stops[0].discountPercent, 5);
  assert.equal(plan.stops[0].plannedPricePerLiter, 58.9);
  assert.equal(plan.plannedFuelLiters >= policy.minRefuelLiters, true);
  assert.equal(plan.expectedFuelLiters > 0, true);
});

test("fuel validates station, price, card and policy inputs", async () => {
  const { fuel, actor, vehicle } = await createFuelSetup();

  await assert.rejects(() => fuel.createStation(actor, { addressText: "Москва" }), (error) =>
    assertFuelError(error, "FUEL_STATION_NAME_REQUIRED")
  );
  await assert.rejects(() => fuel.createStation(actor, { name: "Без координат" }), (error) =>
    assertFuelError(error, "FUEL_STATION_LOCATION_REQUIRED")
  );

  const station = await fuel.createStation(actor, {
    name: "АЗС Координаты",
    lat: 55.76,
    lon: 37.64
  });
  assert.equal(station.addressText, "55.76, 37.64");
  assert.throws(() => fuel.createPrice(actor, station.id, { pricePerLiter: 0 }), (error) =>
    assertFuelError(error, "FUEL_PRICE_INVALID")
  );
  const negativeDiscount = fuel.createPrice(actor, station.id, { pricePerLiter: 70, discountPercent: -10 });
  const cappedDiscount = fuel.createPrice(actor, station.id, { pricePerLiter: 70, discountPercent: 130 });
  assert.equal(negativeDiscount.discountPercent, 0);
  assert.equal(cappedDiscount.discountPercent, 100);

  fuel.createCard(actor, { cardNumber: "DUP-001", provider: "DemoFuel", vehicleId: vehicle.id });
  assert.throws(() => fuel.createCard(actor, { cardNumber: "DUP-001", provider: "DemoFuel" }), (error) =>
    assertFuelError(error, "FUEL_CARD_DUPLICATE", 409)
  );
  assert.throws(() => fuel.createCard(actor, { cardNumber: "BAD-VEH", provider: "DemoFuel", vehicleId: "veh_missing" }), (error) =>
    assertFuelError(error, "FUEL_VEHICLE_NOT_FOUND", 404)
  );
  assert.throws(() => fuel.createPolicy(actor, { name: "Bad station", preferredStationIds: ["fst_missing"] }), (error) =>
    assertFuelError(error, "FUEL_STATION_NOT_FOUND", 404)
  );
});

test("fuel keeps organization boundaries across stations, prices, policies, plans and cards", async () => {
  const ctx = setup();
  const secondActor = getActor(ctx.core, "admin@second.local", "second-admin-123");
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const station = await ctx.fuel.createStation(ctx.actor, {
    name: "АЗС Demo Org",
    lat: 55.76,
    lon: 37.64
  });
  ctx.fuel.createPrice(ctx.actor, station.id, { pricePerLiter: 61 });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Demo policy",
    vehicleId: vehicle.id,
    preferredStationIds: [station.id]
  });
  const order = createAssignedOrder(ctx, vehicle.id);
  const card = ctx.fuel.createCard(ctx.actor, { cardNumber: "ORG-001", provider: "DemoFuel" });
  const plan = await ctx.fuel.planOrderFuel(ctx.actor, order.order.id, { policyId: policy.id });

  assert.equal(ctx.fuel.listStations(secondActor).length, 0);
  assert.equal(ctx.fuel.listPrices(secondActor).length, 0);
  assert.equal(ctx.fuel.listCards(secondActor).length, 0);
  assert.throws(() => ctx.fuel.createPrice(secondActor, station.id, { pricePerLiter: 60 }), (error) =>
    assertFuelError(error, "FUEL_STATION_NOT_FOUND", 404)
  );
  assert.throws(() => ctx.fuel.recordActualRefuel(secondActor, plan.id, { fuelCardId: card.id, liters: 10, pricePerLiter: 60 }), (error) =>
    assertFuelError(error, "FUEL_PLAN_NOT_FOUND", 404)
  );
});

test("fuel lifecycle changes update statuses and audit card limit changes", async () => {
  const ctx = setup();
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const station = await ctx.fuel.createStation(ctx.actor, { name: "АЗС Lifecycle", lat: 55.76, lon: 37.64 });
  const card = ctx.fuel.createCard(ctx.actor, {
    cardNumber: "LIFE-001",
    provider: "DemoFuel",
    vehicleId: vehicle.id,
    transactionLimitAmount: 1000
  });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Lifecycle policy",
    vehicleId: vehicle.id,
    preferredStationIds: [station.id]
  });

  const inactiveStation = await ctx.fuel.updateStation(ctx.actor, station.id, { status: "inactive", name: "АЗС Lifecycle Updated" });
  const updatedCard = ctx.fuel.updateCard(ctx.actor, card.id, {
    transactionLimitAmount: 2000,
    dailyLimitLiters: 300,
    monthlyLimitAmount: null
  });
  const blockedCard = ctx.fuel.blockCard(ctx.actor, card.id);
  const unblockedCard = ctx.fuel.unblockCard(ctx.actor, card.id);
  const updatedPolicy = ctx.fuel.updatePolicy(ctx.actor, policy.id, { maxRefuelLiters: 250, status: "inactive" });
  const archivedPolicy = ctx.fuel.archivePolicy(ctx.actor, policy.id);
  const archivedStation = ctx.fuel.archiveStation(ctx.actor, station.id);
  const archivedCard = ctx.fuel.archiveCard(ctx.actor, card.id);
  const auditLogs = ctx.core.listAuditLogs(ctx.actor);

  assert.equal(inactiveStation.status, "inactive");
  assert.equal(updatedCard.transactionLimitAmount, 2000);
  assert.equal(updatedCard.dailyLimitLiters, 300);
  assert.equal(updatedCard.monthlyLimitAmount, undefined);
  assert.equal(blockedCard.status, "blocked");
  assert.equal(unblockedCard.status, "active");
  assert.equal(updatedPolicy.maxRefuelLiters, 250);
  assert.equal(updatedPolicy.status, "inactive");
  assert.equal(archivedPolicy.status, "archived");
  assert.equal(archivedStation.status, "archived");
  assert.equal(archivedCard.status, "archived");
  assert.equal(ctx.fuel.listStations(ctx.actor).some((item) => item.id === station.id), false);
  assert.equal(ctx.fuel.listCards(ctx.actor).some((item) => item.id === card.id), false);
  assert.equal(ctx.fuel.listPolicies(ctx.actor).some((item) => item.id === policy.id), false);
  assert.equal(auditLogs.some((log) =>
    log.action === "fuel.card.updated" &&
    log.entityId === card.id &&
    (log.payload.after as { transactionLimitAmount?: number }).transactionLimitAmount === 2000
  ), true);
  assert.equal(auditLogs.some((log) => log.action === "fuel.card.blocked" && log.entityId === card.id), true);
});

test("fuel planning chooses cheapest currently valid station and records policy warnings", async () => {
  const ctx = setup();
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const expensive = await ctx.fuel.createStation(ctx.actor, { name: "АЗС Дорого", lat: 55.76, lon: 37.64 });
  const cheap = await ctx.fuel.createStation(ctx.actor, { name: "АЗС Дешево", lat: 55.77, lon: 37.65 });
  ctx.fuel.createPrice(ctx.actor, expensive.id, { pricePerLiter: 80, discountPercent: 0 });
  ctx.fuel.createPrice(ctx.actor, cheap.id, { pricePerLiter: 10, validFrom: "2999-01-01T00:00:00Z" });
  ctx.fuel.createPrice(ctx.actor, cheap.id, { pricePerLiter: 70, discountPercent: 10 });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Cheapest valid diesel",
    vehicleId: vehicle.id,
    maxPricePerLiter: 60,
    preferredStationIds: [expensive.id, cheap.id]
  });
  const order = createAssignedOrder(ctx, vehicle.id);

  const plan = await ctx.fuel.planOrderFuel(ctx.actor, order.order.id, { policyId: policy.id, startFuelLiters: 0 });
  const constrainedPlan = await ctx.fuel.planOrderFuel(ctx.actor, order.order.id, {
    policyId: policy.id,
    startFuelLiters: 0,
    maxRefuelLiters: 20
  });

  assert.equal(plan.stops[0].stationId, cheap.id);
  assert.equal(plan.stops[0].plannedPricePerLiter, 63);
  assert.equal(plan.warnings.some((warning) => warning.includes("выше лимита политики")), true);
  assert.equal(constrainedPlan.warnings.some((warning) => warning.includes("один плановый stop ограничен")), true);
  assert.equal(constrainedPlan.stops.length > 1, true);
  assert.equal(constrainedPlan.stops.every((stop) => stop.plannedLiters <= 20), true);
  assert.equal(constrainedPlan.plannedFuelLiters >= constrainedPlan.expectedFuelLiters, true);
});

test("fuel planning normalizes invalid optional numeric input instead of leaking NaN", async () => {
  const { fuel, actor, order, policy } = await createFuelSetup();

  const plan = await fuel.planOrderFuel(actor, order.order.id, {
    policyId: policy.id,
    startFuelLiters: "not-a-number" as unknown as number
  });

  assert.equal(plan.startFuelLiters, 0);
  assert.equal(Number.isNaN(plan.expectedFuelLiters), false);
  assert.equal(Number.isNaN(plan.plannedFuelLiters), false);
});

test("fuel planning rejects missing order and missing active station price", async () => {
  const ctx = setup();
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const station = await ctx.fuel.createStation(ctx.actor, { name: "АЗС Без активной цены", lat: 55.76, lon: 37.64 });
  ctx.fuel.createPrice(ctx.actor, station.id, {
    pricePerLiter: 50,
    validFrom: "2020-01-01T00:00:00Z",
    validTo: "2020-01-02T00:00:00Z"
  });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Expired prices only",
    vehicleId: vehicle.id,
    preferredStationIds: [station.id]
  });
  const order = createAssignedOrder(ctx, vehicle.id);

  await assert.rejects(() => ctx.fuel.planOrderFuel(ctx.actor, "ord_missing"), (error) =>
    assertFuelError(error, "FUEL_ORDER_NOT_FOUND", 404)
  );
  await assert.rejects(() => ctx.fuel.planOrderFuel(ctx.actor, order.order.id, { policyId: policy.id }), (error) =>
    assertFuelError(error, "FUEL_STATION_WITH_PRICE_REQUIRED", 409)
  );
});

test("fuel actual refuel writes finance expense and creates card limit event", async () => {
  const { core, finance, fuel, actor, order, policy, station, vehicle } = await createFuelSetup();
  const card = fuel.createCard(actor, {
    cardNumber: "FUEL-001",
    provider: "DemoFuel",
    vehicleId: vehicle.id,
    transactionLimitAmount: 1000,
    dailyLimitLiters: 100
  });
  const plan = await fuel.planOrderFuel(actor, order.order.id, {
    policyId: policy.id,
    startFuelLiters: 40
  });

  const result = fuel.recordActualRefuel(actor, plan.id, {
    stationId: station.id,
    fuelCardId: card.id,
    liters: 120,
    pricePerLiter: 62,
    capturedAt: "2026-09-01T10:00:00Z"
  });

  assert.equal(result.refuel.financeExpenseId?.startsWith("fexp_"), true);
  assert.equal(result.events.some((event) => event.type === "card_limit_exceeded"), true);
  assert.equal(result.plan.actualFuelLiters, 120);
  assert.equal(finance.listExpenses(actor, order.order.id).some((expense) => expense.id === result.refuel.financeExpenseId), true);
  assert.equal(core.listNotifications(actor).some((notification) => notification.type === "fuel.limit"), true);
});

test("fuel actual refuel validates inputs, uses station price fallback and completes plan", async () => {
  const { fuel, actor, order, policy, station } = await createFuelSetup();
  const plan = await fuel.planOrderFuel(actor, order.order.id, { policyId: policy.id, startFuelLiters: 20 });

  assert.throws(() => fuel.recordActualRefuel(actor, plan.id, { liters: 0, pricePerLiter: 60 }), (error) =>
    assertFuelError(error, "FUEL_REFUEL_LITERS_INVALID")
  );
  assert.throws(() => fuel.recordActualRefuel(actor, plan.id, { liters: 10 }), (error) =>
    assertFuelError(error, "FUEL_REFUEL_PRICE_INVALID")
  );

  const first = fuel.recordActualRefuel(actor, plan.id, {
    stationId: station.id,
    liters: Math.max(1, plan.plannedFuelLiters / 2)
  });
  assert.equal(first.refuel.pricePerLiter, 58.9);
  assert.equal(first.plan.status, "in_progress");

  const second = fuel.recordActualRefuel(actor, plan.id, {
    stationId: station.id,
    liters: plan.plannedFuelLiters,
    pricePerLiter: 62
  });
  assert.equal(second.plan.status, "completed");
  assert.equal(second.plan.stops.every((stop) => stop.status === "completed"), true);
});

test("fuel sensor refuel preserves source trust without creating finance expense", async () => {
  const { finance, fuel, actor, order, policy } = await createFuelSetup();
  const plan = await fuel.planOrderFuel(actor, order.order.id, { policyId: policy.id, startFuelLiters: 20 });

  const result = fuel.recordActualRefuel(actor, plan.id, {
    source: "sensor",
    liters: 45,
    capturedAt: "2026-09-01T11:00:00Z"
  });
  const transactions = fuel.listActualRefuels(actor, { planId: plan.id });
  const report = fuel.buildPlanFactReport(actor, {});

  assert.equal(result.refuel.source, "sensor");
  assert.equal(result.refuel.sourceTrust, 0.75);
  assert.equal(result.refuel.pricePerLiter, 0);
  assert.equal(result.refuel.amount, 0);
  assert.equal(result.refuel.financeExpenseId, undefined);
  assert.equal(finance.listExpenses(actor, order.order.id).length, 0);
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].id, result.refuel.id);
  assert.equal(fuel.listActualRefuels(actor, { source: "sensor" }).length, 1);
  assert.equal(report.rows[0].trustedActualLiters, 33.8);
  assert.equal(report.rows[0].averageSourceTrust, 0.75);
  assert.equal(report.totals.trustedActualLiters, 33.8);
});

test("fuel actual refuel emits policy, transaction, daily, monthly and plan-fact events", async () => {
  const ctx = setup();
  const vehicle = ctx.master.listVehicles(ctx.actor)[0];
  assert.ok(vehicle);
  const station = await ctx.fuel.createStation(ctx.actor, { name: "АЗС Лимиты", lat: 55.76, lon: 37.64 });
  ctx.fuel.createPrice(ctx.actor, station.id, { pricePerLiter: 60 });
  const policy = ctx.fuel.createPolicy(ctx.actor, {
    name: "Strict fuel policy",
    vehicleId: vehicle.id,
    maxRefuelLiters: 50,
    preferredStationIds: [station.id]
  });
  const order = createAssignedOrder(ctx, vehicle.id);
  const card = ctx.fuel.createCard(ctx.actor, {
    cardNumber: "LIMIT-001",
    provider: "DemoFuel",
    vehicleId: vehicle.id,
    transactionLimitAmount: 1000,
    dailyLimitLiters: 90,
    monthlyLimitAmount: 5000
  });
  const plan = await ctx.fuel.planOrderFuel(ctx.actor, order.order.id, {
    policyId: policy.id,
    startFuelLiters: 0,
    maxRefuelLiters: 50
  });

  const first = ctx.fuel.recordActualRefuel(ctx.actor, plan.id, {
    stationId: station.id,
    fuelCardId: card.id,
    liters: plan.plannedFuelLiters + 20,
    pricePerLiter: 60,
    capturedAt: "2026-09-04T10:00:00Z"
  });
  const second = ctx.fuel.recordActualRefuel(ctx.actor, plan.id, {
    stationId: station.id,
    fuelCardId: card.id,
    liters: 40,
    pricePerLiter: 60,
    capturedAt: "2026-09-04T12:00:00Z"
  });
  const third = ctx.fuel.recordActualRefuel(ctx.actor, plan.id, {
    stationId: station.id,
    fuelCardId: card.id,
    liters: 10,
    pricePerLiter: 60,
    capturedAt: "2026-09-05T12:00:00Z"
  });
  const events = [...first.events, ...second.events, ...third.events];

  assert.equal(events.some((event) => event.type === "policy_limit_exceeded"), true);
  assert.equal(events.some((event) => event.type === "plan_fact_deviation"), true);
  assert.equal(events.some((event) => event.type === "card_limit_exceeded" && event.details.transactionLimitAmount === 1000), true);
  assert.equal(events.some((event) => event.type === "card_limit_exceeded" && event.details.dailyLimitLiters === 90), true);
  assert.equal(events.some((event) => event.type === "card_limit_exceeded" && event.details.monthlyLimitAmount === 5000), true);
  assert.equal(ctx.core.listNotifications(ctx.actor).filter((notification) => notification.type === "fuel.limit").length >= 5, true);
});

test("fuel rejects blocked cards during actual refuel", async () => {
  const { fuel, actor, order, policy, station } = await createFuelSetup();
  const card = fuel.createCard(actor, { cardNumber: "BLOCK-001", provider: "DemoFuel" });
  const mutableCard = fuel.cards.get(card.id);
  assert.ok(mutableCard);
  mutableCard.status = "blocked";
  const plan = await fuel.planOrderFuel(actor, order.order.id, { policyId: policy.id });

  assert.throws(() => fuel.recordActualRefuel(actor, plan.id, {
    stationId: station.id,
    fuelCardId: card.id,
    liters: 10,
    pricePerLiter: 60
  }), (error) => assertFuelError(error, "FUEL_CARD_BLOCKED", 409));
});

test("fuel sensor sync and nearby station check use tracking and notifications", async () => {
  const { core, fuel, tracking, actor, vehicle, order, station } = await createFuelSetup();
  tracking.ingest(actor, {
    source: "tracker",
    provider: "demo",
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: station.lat,
    lon: station.lon,
    sensors: { fuelLevelLiters: 320 },
    capturedAt: "2026-09-01T09:00:00Z",
    dedupeKey: "fuel-sensor-1"
  });

  const snapshots = fuel.syncFuelSensors(actor, vehicle.id, {
    orderId: order.order.id,
    from: "2026-09-01T08:00:00Z",
    to: "2026-09-01T11:00:00Z"
  });
  const nearby = fuel.checkNearbyStations(actor, vehicle.id, {
    lat: station.lat,
    lon: station.lon,
    radiusKm: 2
  });

  assert.equal(snapshots.data.length, 1);
  assert.equal(snapshots.data[0].fuelLevelLiters, 320);
  assert.equal(nearby.data[0].station.id, station.id);
  assert.equal(nearby.events.some((event) => event.type === "near_station_push"), true);
  assert.equal(core.listNotifications(actor).some((notification) => notification.type === "fuel.near_station"), true);
});

test("fuel sensor sync supports provider key variants and nearby check falls back to last telemetry", async () => {
  const { fuel, tracking, actor, vehicle, order, station } = await createFuelSetup();
  tracking.ingest(actor, {
    source: "tracker",
    provider: "demo",
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: station.lat,
    lon: station.lon,
    sensors: { fuel_level_liters: 280 },
    capturedAt: "2026-09-01T08:30:00Z",
    dedupeKey: "fuel-sensor-variant-1"
  });
  tracking.ingest(actor, {
    source: "tracker",
    provider: "demo",
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: station.lat,
    lon: station.lon,
    sensors: { fuel: 260 },
    capturedAt: "2026-09-01T09:30:00Z",
    dedupeKey: "fuel-sensor-variant-2"
  });
  tracking.ingest(actor, {
    source: "tracker",
    provider: "demo",
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: station.lat,
    lon: station.lon,
    sensors: { temperature: 12 },
    capturedAt: "2026-09-01T10:30:00Z",
    dedupeKey: "fuel-sensor-variant-3"
  });

  const snapshots = fuel.syncFuelSensors(actor, vehicle.id, {
    from: "2026-09-01T08:00:00Z",
    to: "2026-09-01T11:00:00Z"
  });
  const repeatedSnapshots = fuel.syncFuelSensors(actor, vehicle.id, {
    from: "2026-09-01T08:00:00Z",
    to: "2026-09-01T11:00:00Z"
  });
  const nearby = fuel.checkNearbyStations(actor, vehicle.id, { radiusKm: 2 });

  assert.equal(snapshots.sourcePoints, 3);
  assert.deepEqual(snapshots.data.map((snapshot) => snapshot.fuelLevelLiters), [280, 260]);
  assert.equal(repeatedSnapshots.data[0].id, snapshots.data[0].id);
  assert.equal(fuel.sensorSnapshots.size, 2);
  assert.equal(nearby.data[0].station.id, station.id);
});

test("fuel nearby check requires coordinates or telemetry", () => {
  const { fuel, master, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);

  assert.throws(() => fuel.checkNearbyStations(actor, vehicle.id), (error) =>
    assertFuelError(error, "FUEL_LOCATION_REQUIRED")
  );
});

test("fuel rebuild keeps old plan and plan-fact report shows deviation", async () => {
  const { fuel, actor, order, policy, station } = await createFuelSetup();
  const plan = await fuel.planOrderFuel(actor, order.order.id, { policyId: policy.id, startFuelLiters: 30 });
  const rebuilt = await fuel.rebuildPlan(actor, plan.id, { policyId: policy.id, startFuelLiters: 120 });
  fuel.recordActualRefuel(actor, rebuilt.id, {
    stationId: station.id,
    liters: rebuilt.plannedFuelLiters + 20,
    pricePerLiter: 62
  });

  const oldPlan = fuel.getPlan(actor, plan.id);
  const report = fuel.buildPlanFactReport(actor, {});

  assert.equal(oldPlan.status, "cancelled");
  assert.equal(rebuilt.status, "replanned");
  assert.equal(rebuilt.revision, 2);
  assert.equal(report.totals.plans, 2);
  assert.equal(report.rows.some((row) => row.planId === rebuilt.id && row.deviationLiters > 0), true);
});

test("fuel reports and event listings support period, plan and vehicle filters", async () => {
  const { fuel, actor, order, policy, station, vehicle } = await createFuelSetup();
  const plan = await fuel.planOrderFuel(actor, order.order.id, { policyId: policy.id, startFuelLiters: 30 });
  fuel.recordActualRefuel(actor, plan.id, {
    stationId: station.id,
    liters: plan.plannedFuelLiters + 100,
    pricePerLiter: 62
  });

  const report = fuel.buildPlanFactReport(actor, {});
  const emptyFutureReport = fuel.buildPlanFactReport(actor, { from: "2999-01-01T00:00:00Z" });
  const planEvents = fuel.listEvents(actor, { planId: plan.id });
  const vehicleEvents = fuel.listEvents(actor, { vehicleId: vehicle.id });
  const missingEvents = fuel.listEvents(actor, { planId: "fplan_missing" });

  assert.equal(report.totals.plans, 1);
  assert.equal(report.totals.deviationLiters > 0, true);
  assert.equal(report.totals.limitEvents, planEvents.length);
  assert.equal(emptyFutureReport.totals.plans, 0);
  assert.equal(planEvents.length > 0, true);
  assert.equal(vehicleEvents.length, planEvents.length);
  assert.equal(missingEvents.length, 0);
});

test("fuel HTTP routes plan route, record fact, expose events and report", async (t) => {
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
  const vehicles = await httpRequest(base, "/api/v1/master-data/vehicles", { token });
  const vehicleId = vehicles.data.data[0].id;
  const station = await httpRequest(base, "/api/v1/fuel/stations", {
    method: "POST",
    token,
    status: 201,
    body: { name: "АЗС HTTP", addressText: "Москва, Тверская улица, 1" }
  });
  await httpRequest(base, `/api/v1/fuel/stations/${station.data.id}/prices`, {
    method: "POST",
    token,
    status: 201,
    body: { fuelType: "diesel", pricePerLiter: 61, discountPercent: 0 }
  });
  const policy = await httpRequest(base, "/api/v1/fuel/policies", {
    method: "POST",
    token,
    status: 201,
    body: { name: "HTTP policy", vehicleId, consumptionLPer100Km: 30, reserveLiters: 70, preferredStationIds: [station.data.id] }
  });
  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token,
    status: 201,
    body: {
      plannedStartAt: "2026-09-02T08:00:00Z",
      plannedEndAt: "2026-09-02T20:00:00Z",
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Казань, терминал" }
      ]
    }
  });
  await httpRequest(base, `/api/v1/orders/${order.data.order.id}/assignments`, {
    method: "POST",
    token,
    status: 201,
    body: { vehicleId }
  });
  const plan = await httpRequest(base, `/api/v1/fuel/orders/${order.data.order.id}/plans`, {
    method: "POST",
    token,
    status: 201,
    body: { policyId: policy.data.id, startFuelLiters: 30 }
  });
  await httpRequest(base, `/api/v1/fuel/plans/${plan.data.id}/actual-refuels`, {
    method: "POST",
    token,
    status: 201,
    body: { stationId: station.data.id, liters: plan.data.plannedFuelLiters + 100, pricePerLiter: 61 }
  });
  const report = await httpRequest(base, "/api/v1/fuel/reports/plan-fact", { token });
  const events = await httpRequest(base, "/api/v1/fuel/events", { token });

  assert.equal(plan.data.routeVersionId.length > 0, true);
  assert.equal(report.data.totals.plans, 1);
  assert.equal(report.data.rows[0].deviationLiters > 0, true);
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "plan_fact_deviation"), true);

  const driver = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123" }
  });
  await httpRequest(base, "/api/v1/fuel/reports/plan-fact", { token: driver.data.accessToken, status: 403 });
});

async function httpRequest(base: string, path: string, input: {
  method?: string;
  token?: string;
  body?: Record<string, unknown>;
  status?: number;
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
  assert.equal(response.status, input.status ?? 200, `${input.method ?? "GET"} ${path}: ${text}`);
  return { response, data };
}
