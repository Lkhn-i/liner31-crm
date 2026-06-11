import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { FmsStore } from "../src/fms/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { PlanningError, PlanningStore } from "../src/planning/store.ts";
import { routeRequest } from "../src/routes.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const routing = new RoutingStore(tms);
  const tracking = new TrackingStore(master, tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const fms = new FmsStore(master, core);
  fms.bindTmsAssignmentGuard(tms);
  const planning = new PlanningStore(master, tms, execution, fms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, planning, fms, actor };
}

test("planning board blocks maintenance vehicles, service windows and publishes updates", () => {
  const { master, planning, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const from = "2026-05-20T00:00:00Z";
  const to = "2026-05-21T00:00:00Z";

  master.updateVehicle(actor, vehicle.id, { status: "maintenance" });
  const maintenanceBoard = planning.getBoard(actor, { from, to });
  const maintenanceRow = maintenanceBoard.rows.find((row) => row.vehicle.id === vehicle.id);
  assert.equal(maintenanceRow?.availabilityStatus, "maintenance");
  assert.equal(maintenanceBoard.cities.find((city) => city.city === "unknown")?.freeVehicles, 0);

  master.updateVehicle(actor, vehicle.id, { status: "active" });
  const window = planning.createServiceWindow(actor, {
    vehicleId: vehicle.id,
    type: "maintenance",
    startsAt: "2026-05-20T08:00:00Z",
    endsAt: "2026-05-20T12:00:00Z",
    reason: "Плановое ТО перед рейсом",
    city: "Москва"
  });
  const handover = planning.createShiftHandover(actor, {
    fromUserId: actor.user.id,
    toUserId: "usr_demo_logistician",
    vehicleId: vehicle.id,
    startsAt: "2026-05-20T07:30:00Z",
    endsAt: "2026-05-20T08:30:00Z",
    notes: "Передать ограничения по ТО"
  });
  const serviceBoard = planning.getBoard(actor, { from, to });
  const serviceRow = serviceBoard.rows.find((row) => row.vehicle.id === vehicle.id);
  assert.equal(serviceRow?.availabilityStatus, "service_window");
  assert.equal(serviceRow?.serviceWindow?.id, window.id);
  assert.equal(serviceRow?.shiftHandovers.some((item) => item.id === handover.id), true);

  const updates = planning.listBoardUpdates(actor, 0);
  assert.equal(updates.data.some((event) => event.type === "service_window_created"), true);
  assert.equal(updates.data.some((event) => event.type === "shift_handover_created"), true);
  const comment = planning.addVehicleComment(actor, vehicle.id, { body: "Не ставить дальний рейс до закрытия ТО" });
  const commentUpdates = planning.listBoardUpdates(actor, updates.revision);
  assert.equal(commentUpdates.data.length, 1);
  assert.equal(commentUpdates.data[0].type, "vehicle_comment_created");
  assert.equal(planning.listVehicleComments(actor, vehicle.id)[0].id, comment.id);
});

test("planning board forecasts arrival city for currently assigned vehicle", () => {
  const { master, tms, planning, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const order = tms.createOrder(actor, {
    plannedStartAt: "2026-05-20T06:00:00Z",
    plannedEndAt: "2026-05-20T18:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Казань, терминал" }
    ]
  });
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id });

  const board = planning.getBoard(actor, {
    from: "2026-05-20T09:00:00Z",
    to: "2026-05-20T12:00:00Z",
    city: "Казань"
  });
  assert.equal(board.rows.length, 1);
  assert.equal(board.rows[0].availabilityStatus, "busy");
  assert.equal(board.rows[0].arrivalForecast.city, "Казань");
  assert.equal(board.rows[0].arrivalForecast.source, "planned_end");
  assert.equal(board.rows[0].currentOrder?.orderId, order.order.id);
});

test("planning recommendations explain fit and support manual reject and accept", () => {
  const { master, tms, planning, actor } = setup();
  master.createVehicle(actor, {
    plateNumber: "С111СС799",
    brand: "KAMAZ",
    model: "6520",
    capacityKg: 18000
  });
  const first = tms.createOrder(actor, {
    plannedStartAt: "2026-05-22T08:00:00Z",
    plannedEndAt: "2026-05-22T20:00:00Z",
    cargo: { name: "Паллеты", weightKg: 8000 },
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тула, РЦ" }
    ]
  });
  tms.createOrder(actor, {
    plannedStartAt: "2026-05-23T08:00:00Z",
    plannedEndAt: "2026-05-23T20:00:00Z",
    cargo: { name: "Оборудование", weightKg: 10000 },
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Рязань, терминал" }
    ]
  });

  const recommendations = planning.generateRecommendations(actor, {
    from: "2026-05-22T00:00:00Z",
    to: "2026-05-24T00:00:00Z",
    limit: 10
  });
  assert.equal(recommendations.length >= 2, true);
  assert.equal(recommendations[0].reasons.length > 0, true);
  assert.equal(recommendations[0].reasons.some((reason) => reason.includes("Груз") || reason.includes("Машина")), true);

  const rejected = planning.rejectRecommendation(actor, recommendations[0].id, { reason: "Берем другую машину" });
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.decisionReason, "Берем другую машину");

  const toAccept = recommendations.find((recommendation) => recommendation.id !== rejected.id);
  assert.ok(toAccept);
  const accepted = planning.acceptRecommendation(actor, toAccept.id, { reason: "Подходит по окну загрузки" });
  assert.equal(accepted.status, "accepted");
  assert.ok(accepted.assignmentId);
  assert.equal(tms.listAssignments(actor, accepted.orderId).some((assignment) => assignment.vehicleId === accepted.vehicleId), true);

  assert.throws(() => planning.acceptRecommendation(actor, rejected.id), (error) => {
    assert.equal(error instanceof PlanningError, true);
    assert.equal((error as PlanningError).code, "RECOMMENDATION_NOT_OPEN");
    return true;
  });
  assert.equal(tms.listAssignments(actor, first.order.id).length <= 1, true);
});

test("planning HTTP routes expose board, events and recommendation decisions", async (t) => {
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
  const version = await httpRequest(base, "/api/v1/version", { token: admin.data.accessToken });
  const board = await httpRequest(base, "/api/v1/planning/board?from=2026-06-01T00:00:00Z&to=2026-06-02T00:00:00Z", {
    token: admin.data.accessToken
  });
  const vehicleId = board.data.rows[0].vehicle.id;

  const serviceWindow = await httpRequest(base, "/api/v1/planning/service-windows", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId,
      startsAt: "2026-07-01T08:00:00Z",
      endsAt: "2026-07-01T10:00:00Z",
      reason: "Плановая мойка"
    }
  });
  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-06-05T08:00:00Z",
      plannedEndAt: "2026-06-05T20:00:00Z",
      cargo: { name: "Тестовый груз", weightKg: 5000 },
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Тверь, склад" }
      ]
    }
  });
  const recommendations = await httpRequest(base, "/api/v1/planning/recommendations/generate", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      from: "2026-06-05T00:00:00Z",
      to: "2026-06-06T00:00:00Z",
      limit: 5
    }
  });
  const rejected = await httpRequest(base, `/api/v1/planning/recommendations/${recommendations.data.data[0].id}/reject`, {
    method: "POST",
    token: admin.data.accessToken,
    body: { reason: "Проверка ручного отклонения" }
  });
  const events = await httpRequest(base, "/api/v1/planning/events?afterRevision=0", { token: admin.data.accessToken });
  const driverDenied = await httpRequest(base, "/api/v1/planning/board", {
    token: driver.data.accessToken,
    expectedStatus: 403
  });

  assert.equal(version.data.stage, "stage_36_fns_registry_desktop_packaging");
  assert.equal(serviceWindow.data.vehicleId, vehicleId);
  assert.equal(order.data.order.id.length > 0, true);
  assert.equal(recommendations.data.data[0].orderId, order.data.order.id);
  assert.equal(rejected.data.status, "rejected");
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "service_window_created"), true);
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "recommendation_rejected"), true);
  assert.equal(driverDenied.data.error.code, "FORBIDDEN");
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
