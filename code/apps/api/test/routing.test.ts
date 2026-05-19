import test from "node:test";
import assert from "node:assert/strict";
import { CoreStore } from "../src/core/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { RoutingStore, RoutingError } from "../src/routing/store.ts";

function setup() {
  const core = new CoreStore();
  const tms = new TmsStore();
  const routing = new RoutingStore(tms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, tms, routing, actor };
}

function createOrder(tms: TmsStore, actor: any) {
  return tms.createOrder(actor, {
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Санкт-Петербург, склад" }
    ]
  });
}

test("known geocode is confident and unknown geocode requires confirmation", async () => {
  const { routing, actor } = setup();

  const known = await routing.geocode(actor, "Москва, склад");
  const unknown = await routing.geocode(actor, "Склад у синего КПП без номера");

  assert.equal(known.requiresConfirmation, false);
  assert.ok(known.confidence > 0.9);
  assert.equal(unknown.requiresConfirmation, true);
  assert.ok(unknown.confidence < 0.6);
});

test("route calculation returns distance and planned duration for two points", async () => {
  const { routing, actor } = setup();

  const route = await routing.calculate(actor, [
    { addressText: "Москва" },
    { addressText: "Санкт-Петербург" }
  ]);

  assert.ok(route.distanceKm > 700);
  assert.ok(route.durationMin > 600);
  assert.equal(route.geometry.length >= 3, true);
});

test("order route calculation saves coordinates and geofences", async () => {
  const { tms, routing, actor } = setup();
  const order = createOrder(tms, actor);

  const result = await routing.calculateOrderRoute(actor, order.order.id);
  const updated = tms.getOrder(actor, order.order.id);
  assert.ok(updated);

  assert.equal(result.route.orderId, order.order.id);
  assert.equal(result.route.status, "calculated");
  assert.equal(result.geofences.length, 2);
  assert.equal(updated.points.every((point) => typeof point.lat === "number" && typeof point.lon === "number"), true);
});

test("uncertain order point is marked for confirmation", async () => {
  const { tms, routing, actor } = setup();
  const order = tms.createOrder(actor, {
    points: [
      { type: "loading", addressText: "Неизвестный склад без адреса" },
      { type: "unloading", addressText: "Казань" }
    ]
  });

  const result = await routing.calculateOrderRoute(actor, order.order.id);
  const updated = tms.getOrder(actor, order.order.id);
  assert.ok(updated);

  assert.equal(result.route.warnings.length, 1);
  assert.equal(updated.points[0].requiresGeocodeConfirmation, true);
});

test("manual route edit creates a new version", async () => {
  const { tms, routing, actor } = setup();
  const order = createOrder(tms, actor);
  const result = await routing.calculateOrderRoute(actor, order.order.id);

  const edited = routing.manualEditRoute(actor, order.order.id, result.route.id, {
    geometry: [
      { lat: 55.7558, lon: 37.6173 },
      { lat: 57.5, lon: 34.8 },
      { lat: 59.9343, lon: 30.3351 }
    ],
    comment: "Объезд ремонтного участка"
  });

  assert.notEqual(edited.id, result.route.id);
  assert.equal(edited.status, "manual_edited");
  assert.equal(edited.basedOnRouteVersionId, result.route.id);
});

test("route can be approved and templates can be calculated", async () => {
  const { tms, routing, actor } = setup();
  const order = createOrder(tms, actor);
  const result = await routing.calculateOrderRoute(actor, order.order.id);

  const approved = routing.approveRoute(actor, order.order.id, result.route.id);
  const template = await routing.createTemplate(actor, {
    name: "Москва - Казань",
    pointAddresses: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Казань" }
    ],
    profile: { vehicleType: "truck" }
  });
  const templateRoute = await routing.calculateTemplate(actor, template.id);

  assert.equal(approved.status, "approved");
  assert.equal(routing.listTemplates(actor).length, 1);
  assert.ok(templateRoute.distanceKm > 600);
});

test("route calculation requires at least two points", async () => {
  const { routing, actor } = setup();

  await assert.rejects(() => routing.calculate(actor, [{ addressText: "Москва" }]), (error) => {
    assert.equal(error instanceof RoutingError, true);
    assert.equal((error as RoutingError).code, "ROUTE_POINTS_REQUIRED");
    return true;
  });
});
