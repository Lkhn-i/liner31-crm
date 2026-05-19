import test from "node:test";
import assert from "node:assert/strict";
import { CommunicationsStore } from "../src/communications/store.ts";
import { CoreStore } from "../src/core/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { FinanceStore } from "../src/finance/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { MobileDriverStore } from "../src/mobile-driver/store.ts";
import { ReportsStore } from "../src/reports/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const tracking = new TrackingStore(master, tms);
  const routing = new RoutingStore(tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const finance = new FinanceStore(tms);
  const reports = new ReportsStore(core, master, tms, finance, execution);
  const communications = new CommunicationsStore(core, tms, master, reports, execution);
  const mobile = new MobileDriverStore(core, master, tms, tracking, routing, execution, communications);

  const adminLogin = core.login("admin@demo.local", "demo-admin-123");
  const logisticianLogin = core.login("logistician@demo.local", "demo-logistician-123");
  const driverLogin = mobile.login("driver@demo.local", "demo-driver-123");
  assert.ok(adminLogin);
  assert.ok(logisticianLogin);
  const admin = core.getActor(adminLogin.accessToken);
  const logistician = core.getActor(logisticianLogin.accessToken);
  const driver = core.getActor(driverLogin.accessToken);
  assert.ok(admin);
  assert.ok(logistician);
  assert.ok(driver);
  return { core, master, tms, tracking, routing, execution, reports, communications, mobile, admin, logistician, driver };
}

function createAssignedOrder(context: ReturnType<typeof setup>) {
  const vehicle = context.master.listVehicles(context.admin)[0];
  const driverProfile = context.master.listDrivers(context.admin, true).find((driver) => driver.userId === context.driver.user.id);
  assert.ok(vehicle);
  assert.ok(driverProfile);
  const order = context.tms.createOrder(context.admin, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    responsibleUserId: context.logistician.user.id,
    cargo: { name: "Тестовый груз", weightKg: 8000 },
    points: [
      { type: "loading", addressText: "Москва", lat: 55.7558, lon: 37.6173, plannedArrivalTo: "2026-05-15T07:00:00Z" },
      { type: "unloading", addressText: "Тверь", lat: 56.8587, lon: 35.9176, plannedArrivalTo: "2026-05-15T12:00:00Z" }
    ]
  });
  context.tms.markReady(context.admin, order.order.id);
  context.tms.createAssignment(context.admin, order.order.id, { vehicleId: vehicle.id, driverId: driverProfile.id });
  return { order, vehicle, driverProfile };
}

test("route deviation creates rule task and respects quiet hours in channel delivery", async () => {
  const context = setup();
  const { order, vehicle } = createAssignedOrder(context);
  await context.routing.calculateOrderRoute(context.admin, order.order.id);
  const route = context.routing.listOrderRoutes(context.admin, order.order.id)[0];
  context.routing.approveRoute(context.admin, order.order.id, route.id);
  context.communications.updateSettings(context.logistician, "operations_incident", {
    browserEnabled: true,
    pushEnabled: true,
    quietHoursEnabled: true,
    quietHoursFrom: "00:00",
    quietHoursTo: "23:59"
  });

  context.tracking.ingestMobile(context.admin, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7961,
    lon: 49.1064,
    capturedAt: "2026-05-15T08:00:00Z"
  });
  context.execution.evaluateOrder(context.admin, order.order.id, {
    thresholds: { routeDeviationMeters: 5000 }
  });

  const tasks = context.communications.listTasks(context.logistician, { status: "open" });
  const inbox = context.communications.listInbox(context.logistician);

  assert.equal(tasks.some((task) => task.code === "route_deviation"), true);
  assert.equal(inbox.some((delivery) => delivery.channel === "browser" && delivery.topic === "operations_incident"), true);
  assert.equal(inbox.some((delivery) => delivery.channel === "push" && delivery.status === "suppressed_quiet_hours"), true);
});

test("communications store supports order, driver and vehicle chats with attachments", () => {
  const context = setup();
  const { order, vehicle, driverProfile } = createAssignedOrder(context);

  const driverMessage = context.mobile.sendChatMessage(context.driver, order.order.id, {
    body: "Жду на КПП",
    attachments: [{ filename: "gate.jpg", contentType: "image/jpeg", byteSize: 1024 }]
  });
  const driverThread = context.communications.ensureThread(context.admin, { scopeType: "driver", scopeId: driverProfile.id });
  context.communications.postMessage(context.admin, driverThread.id, { body: "Свяжитесь с диспетчером" });
  const vehicleThread = context.communications.ensureThread(context.admin, { scopeType: "vehicle", scopeId: vehicle.id });
  context.communications.postMessage(context.admin, vehicleThread.id, { body: "Проверьте температуру кузова" });

  const threads = context.communications.listThreads(context.admin);
  const orderThread = context.communications.ensureThread(context.admin, { scopeType: "order", scopeId: order.order.id });
  const orderMessages = context.communications.listMessages(context.admin, orderThread.id);

  assert.equal(driverMessage.message.attachments.length, 1);
  assert.equal(threads.some((thread) => thread.scopeType === "order"), true);
  assert.equal(threads.some((thread) => thread.scopeType === "driver"), true);
  assert.equal(threads.some((thread) => thread.scopeType === "vehicle"), true);
  assert.equal(orderMessages[0].attachments.length, 1);
});

test("assistant schedule creates digest run and inbox delivery", () => {
  const context = setup();

  const schedule = context.communications.createSchedule(context.admin, {
    type: "weekly_summary",
    weekday: 1,
    hour: 9,
    minute: 30,
    recipientUserIds: [context.admin.user.id],
    channels: ["browser", "email"]
  });
  const run = context.communications.runSchedule(context.admin, schedule.id);
  const inbox = context.communications.listInbox(context.admin);
  const runs = context.communications.listDigestRuns(context.admin, { scheduleId: schedule.id });

  assert.equal(run.run.type, "weekly_summary");
  assert.equal(runs.length, 1);
  assert.equal(inbox.some((delivery) => delivery.topic === "assistant_digest"), true);
  assert.ok(run.schedule.nextRunAt);
});

test("forecast delay and overdue point create additional rule tasks", () => {
  const context = setup();
  const { order, vehicle } = createAssignedOrder(context);

  context.tracking.ingestMobile(context.admin, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T11:30:00Z"
  });
  context.execution.evaluateOrder(context.admin, order.order.id, {
    at: "2026-05-15T13:30:00Z",
    to: "2026-05-15T13:30:00Z"
  });

  const tasks = context.communications.listTasks(context.admin, { status: "open" });

  assert.equal(tasks.some((task) => task.code === "forecast_delay"), true);
  assert.equal(tasks.some((task) => task.code === "overdue_point"), true);
});
