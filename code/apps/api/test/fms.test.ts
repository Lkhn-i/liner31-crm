import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { FmsStore } from "../src/fms/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { PlanningStore } from "../src/planning/store.ts";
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
  const planning = new PlanningStore(master, tms, execution, fms);
  fms.bindTmsAssignmentGuard(tms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, fms, planning, actor };
}

test("fms owns maintenance readiness, handovers and assignment blocking", () => {
  const { master, tms, fms, planning, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  const driver = master.listDrivers(actor, true).find((item) => item.userId === "usr_demo_driver");
  assert.ok(vehicle);
  assert.ok(driver);

  const handoverRequest = fms.createDriverRequest(actor, {
    vehicleId: vehicle.id,
    driverId: driver.id,
    requestType: "handover",
    severity: "medium",
    description: "Нужна пересменка в Москве"
  });
  const handover = fms.createShiftHandover(actor, {
    vehicleId: vehicle.id,
    driverRequestId: handoverRequest.id,
    fromUserId: driver.userId,
    toUserId: actor.user.id,
    city: "Москва",
    startsAt: "2026-08-10T07:00:00Z",
    endsAt: "2026-08-10T08:00:00Z",
    notes: "Передать замечания по техсостоянию"
  });
  const boardWithHandover = planning.getBoard(actor, {
    from: "2026-08-10T06:00:00Z",
    to: "2026-08-10T09:00:00Z"
  });
  const handoverRow = boardWithHandover.rows.find((row) => row.vehicle.id === vehicle.id);
  assert.equal(handoverRow?.shiftHandovers.some((item) => item.id === handover.id), true);
  fms.completeShiftHandover(actor, handover.id);
  assert.equal(fms.listDriverRequests(actor).find((item) => item.id === handoverRequest.id)?.status, "resolved");

  const repairRequest = fms.createDriverRequest(actor, {
    vehicleId: vehicle.id,
    driverId: driver.id,
    requestType: "repair",
    severity: "high",
    description: "Требуется ремонт пневмосистемы"
  });
  const serviceWork = fms.createServiceWork(actor, {
    driverRequestId: repairRequest.id,
    startsAt: "2026-08-11T08:00:00Z",
    endsAt: "2026-08-11T16:00:00Z",
    servicePoint: "СТО Москва Север",
    notes: "Завести в сервисное окно"
  });
  const blockedOrder = tms.createOrder(actor, {
    plannedStartAt: "2026-08-11T09:00:00Z",
    plannedEndAt: "2026-08-11T18:00:00Z",
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тверь, склад" }
    ]
  });
  assert.throws(() => tms.createAssignment(actor, blockedOrder.order.id, { vehicleId: vehicle.id }), /FMS_VEHICLE_NOT_READY|Vehicle is not ready/);

  const failedInspection = fms.createInspectionRecord(actor, {
    serviceWorkId: serviceWork.id,
    inspectionType: "post_service",
    verdict: "failed",
    summary: "После ремонта есть утечка"
  });
  const evidence = fms.createReadinessEvidence(actor, {
    vehicleId: vehicle.id,
    sourceType: "manual",
    sourceId: serviceWork.id,
    evidenceType: "note",
    summary: "Повторная проверка завершена"
  });
  fms.setVehicleReleaseReadiness(actor, vehicle.id, {
    status: "ready",
    source: "service_work",
    serviceWorkId: serviceWork.id,
    reason: "Исправлено и выпущено в линию",
    evidenceIds: [evidence.id],
    validUntil: "2026-08-20T00:00:00Z"
  });
  fms.updateServiceWorkStatus(actor, serviceWork.id, { status: "completed" });

  const readiness = fms.getVehicleReadiness(actor, vehicle.id, {
    from: "2026-08-11T09:00:00Z",
    to: "2026-08-11T18:00:00Z"
  });
  assert.equal(failedInspection.verdict, "failed");
  assert.equal(readiness.readyForAssignment, true);
  const assignment = tms.createAssignment(actor, blockedOrder.order.id, { vehicleId: vehicle.id, driverId: driver.id });
  assert.equal(assignment.vehicleId, vehicle.id);
});

test("fms HTTP routes cover mobile requests, service events and release gate", async (t) => {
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
  const driverMobile = await httpRequest(base, "/api/v1/mobile/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123", deviceId: "fms-driver-1" }
  });
  const version = await httpRequest(base, "/api/v1/version", { token: admin.data.accessToken });
  const vehicles = await httpRequest(base, "/api/v1/master-data/vehicles", { token: admin.data.accessToken });
  const drivers = await httpRequest(base, "/api/v1/master-data/drivers?includeArchived=true", { token: admin.data.accessToken });
  const vehicle = vehicles.data.data[0];
  const driver = drivers.data.data.find((item: { userId?: string }) => item.userId === "usr_demo_driver");
  assert.ok(vehicle);
  assert.ok(driver);

  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-08-12T08:00:00Z",
      plannedEndAt: "2026-08-12T18:00:00Z",
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Владимир, склад" }
      ]
    }
  });

  const driverRequest = await httpRequest(base, "/api/v1/fms/driver-requests", {
    method: "POST",
    token: driverMobile.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId: vehicle.id,
      driverId: driver.id,
      requestType: "repair",
      severity: "critical",
      description: "Критическая неисправность тормозов"
    }
  });
  const driverRequestId = driverRequest.data.id ?? driverRequest.id ?? driverRequest.data;
  const serviceWork = await httpRequest(base, "/api/v1/fms/service-works", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      driverRequestId,
      startsAt: "2026-08-12T07:00:00Z",
      endsAt: "2026-08-12T14:00:00Z",
      servicePoint: "СТО Владимир",
      notes: "Диагностика и ремонт"
    }
  });
  const serviceWorkId = serviceWork.data.id ?? serviceWork.id ?? serviceWork.data;
  const blockedAssignment = await httpRequest(base, `/api/v1/orders/${order.data.order.id}/assignments`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 409,
    body: {
      vehicleId: vehicle.id,
      driverId: driver.id
    }
  });
  const evidence = await httpRequest(base, "/api/v1/fms/readiness-evidence", {
    method: "POST",
    token: driverMobile.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId: vehicle.id,
      sourceType: "driver_request",
      sourceId: driverRequestId,
      evidenceType: "note",
      summary: "Водитель подтвердил устранение неисправности"
    }
  });
  const evidenceId = evidence.data.id ?? evidence.id ?? evidence.data;
  await httpRequest(base, `/api/v1/fms/vehicles/${vehicle.id}/release-readiness`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      status: "ready",
      source: "service_work",
      serviceWorkId,
      evidenceIds: [evidenceId],
      reason: "СТО выпустило машину в рейс",
      validUntil: "2026-08-20T00:00:00Z"
    }
  });
  const servicePointEvent = await httpRequest(base, "/api/v1/fms/service-point-events", {
    method: "POST",
    token: driverMobile.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId: vehicle.id,
      serviceWorkId,
      eventType: "released_to_trip",
      servicePoint: "СТО Владимир",
      notes: "Выпуск в линию подтвержден"
    }
  });
  await httpRequest(base, `/api/v1/fms/service-works/${serviceWorkId}`, {
    method: "PATCH",
    token: admin.data.accessToken,
    body: { status: "completed" }
  });
  const readiness = await httpRequest(base, `/api/v1/fms/vehicles/${vehicle.id}/readiness?from=2026-08-12T08:00:00Z&to=2026-08-12T18:00:00Z`, {
    token: admin.data.accessToken
  });
  const assigned = await httpRequest(base, `/api/v1/orders/${order.data.order.id}/assignments`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId: vehicle.id,
      driverId: driver.id
    }
  });
  const driverDenied = await httpRequest(base, "/api/v1/fms/service-works", {
    method: "POST",
    token: driverMobile.data.accessToken,
    expectedStatus: 403,
    body: {
      vehicleId: vehicle.id,
      startsAt: "2026-08-13T08:00:00Z",
      endsAt: "2026-08-13T12:00:00Z",
      notes: "Нельзя создавать work без manage"
    }
  });

  assert.equal(version.data.stage, "stage_36_fns_registry_desktop_packaging");
  assert.equal(blockedAssignment.data.error.code, "FMS_VEHICLE_NOT_READY");
  assert.equal(servicePointEvent.data.readinessStatusAfter, "ready");
  assert.equal(readiness.data.readyForAssignment, true);
  assert.equal(assigned.data.vehicleId, vehicle.id);
  assert.equal(driverDenied.data.error.code, "FORBIDDEN");
});

async function httpRequest(base: string, path: string, options: {
  method?: string;
  token?: string;
  body?: Record<string, unknown>;
  expectedStatus?: number;
} = {}) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, options.expectedStatus ?? 200, `${options.method ?? "GET"} ${path}: ${text}`);
  return { response, data };
}
