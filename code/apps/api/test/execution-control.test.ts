import test from "node:test";
import assert from "node:assert/strict";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";

async function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const routing = new RoutingStore(tms);
  const tracking = new TrackingStore(master, tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const order = tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    points: [
      {
        type: "loading",
        addressText: "Москва",
        plannedArrivalTo: "2026-05-15T07:30:00Z"
      },
      {
        type: "unloading",
        addressText: "Тверь",
        plannedArrivalTo: "2026-05-15T12:00:00Z"
      }
    ]
  });
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id });
  await routing.calculateOrderRoute(actor, order.order.id);
  return { core, master, tms, routing, tracking, execution, actor, vehicle, order };
}

test("entering an order point geofence creates event and auto-arrival", async () => {
  const { tms, tracking, execution, actor, vehicle, order } = await setup();
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T07:00:00Z"
  });

  const result = execution.evaluateOrder(actor, order.order.id, { to: "2026-05-15T07:10:00Z" });
  const updated = tms.getOrder(actor, order.order.id);
  assert.ok(updated);

  assert.equal(result.events.some((event) => event.type === "geofence_entered"), true);
  assert.equal(updated.points[0].status, "arrived_auto");
  assert.equal(updated.points[0].actualArrivalAt, "2026-05-15T07:00:00Z");
});

test("leaving a geofence creates exit event and departure timestamp", async () => {
  const { tms, tracking, execution, actor, vehicle, order } = await setup();
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T07:00:00Z"
  });
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.1,
    lon: 38.2,
    capturedAt: "2026-05-15T07:40:00Z"
  });

  const result = execution.evaluateOrder(actor, order.order.id, { to: "2026-05-15T07:50:00Z" });
  const updated = tms.getOrder(actor, order.order.id);
  assert.ok(updated);

  assert.equal(result.events.some((event) => event.type === "geofence_exited"), true);
  assert.equal(updated.points[0].actualDepartureAt, "2026-05-15T07:40:00Z");
});

test("route deviation opens incident and notifies logisticians", async () => {
  const { core, routing, tracking, execution, actor, vehicle, order } = await setup();
  const routes = routing.listOrderRoutes(actor, order.order.id);
  routing.approveRoute(actor, order.order.id, routes[0].id);
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7961,
    lon: 49.1064,
    capturedAt: "2026-05-15T08:00:00Z"
  });

  const result = execution.evaluateOrder(actor, order.order.id, {
    thresholds: { routeDeviationMeters: 5000 }
  });
  const notifications = core.listNotifications(actor);

  assert.equal(result.incidents.some((incident) => incident.type === "route_deviation"), true);
  assert.equal(notifications.some((notification) => notification.type === "execution.incident"), true);
});

test("ETA is recalculated and kept as history", async () => {
  const { tracking, execution, actor, vehicle, order } = await setup();
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T07:00:00Z"
  });
  execution.evaluateOrder(actor, order.order.id, { to: "2026-05-15T07:10:00Z" });
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 56.3,
    lon: 36.8,
    capturedAt: "2026-05-15T08:00:00Z"
  });
  execution.evaluateOrder(actor, order.order.id, { to: "2026-05-15T08:10:00Z" });

  const etaHistory = execution.listEtaHistory(actor, order.order.id);
  assert.equal(etaHistory.length, 2);
  assert.equal(etaHistory.every((eta) => eta.etaAt), true);
});

test("logistician can close incident with reason", async () => {
  const { tracking, execution, actor, vehicle, order } = await setup();
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7961,
    lon: 49.1064,
    capturedAt: "2026-05-15T08:00:00Z"
  });
  execution.evaluateOrder(actor, order.order.id);
  const incident = execution.listIncidents(actor, { orderId: order.order.id, status: "open" })[0];
  assert.ok(incident);

  const closed = execution.closeIncident(actor, incident.id, "Водитель подтвердил объезд");

  assert.equal(closed.status, "closed");
  assert.equal(closed.closeReason, "Водитель подтвердил объезд");
  assert.equal(execution.listOrderEvents(actor, order.order.id).some((event) => event.type === "incident_closed"), true);
});

test("long stop and missing coordinates create incidents", async () => {
  const { tracking, execution, actor, vehicle, order } = await setup();
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T07:00:00Z"
  });
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7559,
    lon: 37.6174,
    capturedAt: "2026-05-15T07:45:00Z"
  });

  execution.evaluateOrder(actor, order.order.id, {
    at: "2026-05-15T09:00:00Z",
    thresholds: { longStopMinutes: 30, staleAfterMinutes: 60 }
  });
  const incidents = execution.listIncidents(actor, { orderId: order.order.id, status: "open" });

  assert.equal(incidents.some((incident) => incident.type === "long_stop"), true);
  assert.equal(incidents.some((incident) => incident.type === "missing_coordinates"), true);
});

test("no track in requested period creates missing coordinates event", async () => {
  const { execution, actor, order } = await setup();

  const result = execution.evaluateOrder(actor, order.order.id, {
    from: "2026-05-16T00:00:00Z",
    to: "2026-05-16T01:00:00Z"
  });

  assert.equal(result.trackPointsEvaluated, 0);
  assert.equal(result.incidents.some((incident) => incident.type === "missing_coordinates"), true);
  assert.equal(result.events.some((event) => event.type === "missing_coordinates_detected"), true);
});
