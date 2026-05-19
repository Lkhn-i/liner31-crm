import test from "node:test";
import assert from "node:assert/strict";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { MobileDriverError, MobileDriverStore } from "../src/mobile-driver/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const tracking = new TrackingStore(master, tms);
  const routing = new RoutingStore(tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const mobile = new MobileDriverStore(core, master, tms, tracking, routing, execution);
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
  return { core, master, tms, tracking, routing, execution, mobile, admin, logistician, driver };
}

function createAssignedOrder(context: ReturnType<typeof setup>) {
  const vehicle = context.master.listVehicles(context.admin)[0];
  const driverProfile = context.master.listDrivers(context.admin, true).find((driver) => driver.userId === "usr_demo_driver");
  assert.ok(vehicle);
  assert.ok(driverProfile);
  const order = context.tms.createOrder(context.admin, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    cargo: { name: "Тестовый груз", weightKg: 8000 },
    points: [
      { type: "loading", addressText: "Москва, склад", lat: 55.7558, lon: 37.6173 },
      { type: "unloading", addressText: "Тверь, склад", lat: 56.8587, lon: 35.9176 }
    ]
  });
  context.tms.markReady(context.admin, order.order.id);
  context.tms.createAssignment(context.admin, order.order.id, { vehicleId: vehicle.id, driverId: driverProfile.id });
  return { order, vehicle, driverProfile };
}

test("mobile login accepts linked driver and rejects non-driver user", () => {
  const context = setup();

  const login = context.mobile.login("driver@demo.local", "demo-driver-123");
  assert.equal(login.user.email, "driver@demo.local");
  assert.equal(login.driver.userId, login.user.id);

  assert.throws(() => context.mobile.login("logistician@demo.local", "demo-logistician-123"), (error) => {
    assert.equal(error instanceof MobileDriverError, true);
    assert.equal((error as MobileDriverError).code, "MOBILE_DRIVER_ROLE_REQUIRED");
    return true;
  });
});

test("driver sees only orders assigned to linked driver profile", () => {
  const context = setup();
  const assigned = createAssignedOrder(context);
  context.tms.createOrder(context.admin, {
    plannedStartAt: "2026-05-16T06:00:00Z",
    plannedEndAt: "2026-05-16T18:00:00Z",
    points: [
      { type: "loading", addressText: "Рязань" },
      { type: "unloading", addressText: "Калуга" }
    ]
  });

  const trips = context.mobile.listTrips(context.driver);

  assert.equal(trips.length, 1);
  assert.equal(trips[0].order.id, assigned.order.order.id);
  assert.equal(trips[0].driver.userId, context.driver.user.id);
});

test("driver status change is recorded in mobile events and TMS history", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const result = context.mobile.changeStatus(context.driver, order.order.id, {
    action: "start",
    deviceId: "phone-1",
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T06:30:00Z"
  });
  const details = context.tms.getOrder(context.admin, order.order.id);
  const history = context.tms.listHistory(context.admin, order.order.id);

  assert.equal(result.statusEvent.action, "start");
  assert.equal(result.statusEvent.toStatus, "in_work");
  assert.equal(details?.order.status, "in_work");
  assert.equal(history.some((event) => event.type === "status_changed" && event.toStatus === "in_work"), true);
  assert.equal(context.mobile.listStatusEvents(context.driver, order.order.id).length, 1);
});

test("driver status idempotency replays the same receipt without duplicate side effects", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const first = context.mobile.changeStatus(context.driver, order.order.id, {
    action: "start",
    deviceId: "phone-1",
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T06:30:00Z",
    idempotencyKey: "idem-status-1"
  });
  const second = context.mobile.changeStatus(context.driver, order.order.id, {
    action: "start",
    deviceId: "phone-1",
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T06:30:00Z",
    idempotencyKey: "idem-status-1"
  });
  const history = context.tms.listHistory(context.admin, order.order.id);

  assert.equal(second.statusEvent.id, first.statusEvent.id);
  assert.equal(context.mobile.listStatusEvents(context.driver, order.order.id).length, 1);
  assert.equal(history.filter((event) => event.type === "status_changed" && event.toStatus === "in_work").length, 1);
});

test("document photo upload attaches a file record to the order", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const result = context.mobile.uploadDocumentPhoto(context.driver, order.order.id, {
    filename: "ttn.jpg",
    contentType: "image/jpeg",
    byteSize: 245000,
    documentType: "ТТН",
    capturedAt: "2026-05-15T07:00:00Z"
  });
  const photos = context.mobile.listDocumentPhotos(context.driver, order.order.id);

  assert.equal(result.file.entityId, order.order.id);
  assert.equal(result.photo.fileId, result.file.id);
  assert.equal(photos.length, 1);
  assert.equal(photos[0].documentType, "ТТН");
  assert.equal(photos[0].file?.filename, "ttn.jpg");
});

test("document photo upload accepts base64 payload and preserves file body in core storage", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);
  const base64 = Buffer.from("mobile-photo-body", "utf8").toString("base64");

  const result = context.mobile.uploadDocumentPhoto(context.driver, order.order.id, {
    filename: "proof.txt",
    contentType: "text/plain",
    base64,
    documentType: "Proof",
    capturedAt: "2026-05-15T07:30:00Z"
  });
  const stored = context.core.readFileContent(context.admin, result.file.id);

  assert.ok(stored);
  assert.equal(stored.file.byteSize, Buffer.byteLength("mobile-photo-body"));
  assert.equal(Buffer.from(stored.object.base64, "base64").toString("utf8"), "mobile-photo-body");
});

test("mobile coordinates enter the order track with mobile source", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const point = context.mobile.sendLocation(context.driver, {
    orderId: order.order.id,
    deviceId: "phone-2",
    lat: 55.76,
    lon: 37.62,
    capturedAt: "2026-05-15T08:00:00Z"
  });
  const track = context.tracking.listTrackByOrder(context.admin, order.order.id);

  assert.equal(point.source, "mobile");
  assert.equal(track.length, 1);
  assert.equal(track[0].source, "mobile");
  assert.equal(track[0].driverUserId, context.driver.user.id);
});

test("mobile coordinates are idempotent when the same key is replayed", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const first = context.mobile.sendLocation(context.driver, {
    orderId: order.order.id,
    deviceId: "phone-2",
    lat: 55.76,
    lon: 37.62,
    capturedAt: "2026-05-15T08:00:00Z",
    idempotencyKey: "idem-location-1"
  });
  const second = context.mobile.sendLocation(context.driver, {
    orderId: order.order.id,
    deviceId: "phone-2",
    lat: 55.76,
    lon: 37.62,
    capturedAt: "2026-05-15T08:00:00Z",
    idempotencyKey: "idem-location-1"
  });
  const track = context.tracking.listTrackByOrder(context.admin, order.order.id);

  assert.equal(second.id, first.id);
  assert.equal(track.length, 1);
});

test("driver chat creates message and notifies logistics users", () => {
  const context = setup();
  const { order } = createAssignedOrder(context);

  const result = context.mobile.sendChatMessage(context.driver, order.order.id, { body: "Жду на КПП" });
  const chat = context.mobile.listChatMessages(context.driver, order.order.id);
  const notifications = context.core.listNotifications(context.logistician);

  assert.equal(result.message.authorRole, "driver");
  assert.equal(chat.length, 1);
  assert.equal(notifications.some((notification) => notification.type === "mobile_driver"), true);
});

test("driver can register mobile push subscription", () => {
  const context = setup();

  const subscription = context.mobile.registerPush(context.driver, {
    deviceId: "phone-push",
    platform: "android",
    token: "push-token"
  });
  const updated = context.mobile.registerPush(context.driver, {
    deviceId: "phone-push",
    platform: "android",
    token: "push-token-2"
  });

  assert.equal(subscription.userId, context.driver.user.id);
  assert.equal(updated.id, subscription.id);
  assert.equal(updated.token, "push-token-2");
});
