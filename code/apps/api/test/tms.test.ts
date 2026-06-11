import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { FileTmsStorePersistence } from "../src/tms/persistence.ts";
import { TmsError, TmsStore } from "../src/tms/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, actor };
}

function createReadyOrder(tms: TmsStore, actor: any) {
  return tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-16T06:00:00Z",
    cargo: { name: "Паллеты", weightKg: 10000 },
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Санкт-Петербург, склад" }
    ]
  });
}

test("order can move from draft to ready, in_work and completed", () => {
  const { master, tms, actor } = setup();
  const order = createReadyOrder(tms, actor);
  const vehicle = master.listVehicles(actor)[0];
  const driver = master.listDrivers(actor)[0];
  assert.ok(vehicle);
  assert.ok(driver);

  tms.markReady(actor, order.order.id);
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id, driverId: driver.id });
  const started = tms.start(actor, order.order.id);
  const completed = tms.complete(actor, order.order.id);

  assert.equal(started.order.status, "in_work");
  assert.equal(completed.order.status, "completed");
});

test("order cannot be completed before start", () => {
  const { tms, actor } = setup();
  const order = createReadyOrder(tms, actor);

  assert.throws(() => tms.complete(actor, order.order.id), (error) => {
    assert.equal(error instanceof TmsError, true);
    assert.equal((error as TmsError).code, "ORDER_NOT_IN_WORK");
    return true;
  });
});

test("state machine blocks invalid status jump", () => {
  const { tms, actor } = setup();
  const order = createReadyOrder(tms, actor);

  assert.throws(() => tms.changeStatus(actor, order.order.id, "completed"), /Cannot transition/);
});

test("vehicle assignment conflict is rejected for overlapping order windows", () => {
  const { master, tms, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const first = createReadyOrder(tms, actor);
  const second = tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T12:00:00Z",
    plannedEndAt: "2026-05-16T12:00:00Z",
    points: [
      { type: "loading", addressText: "Тверь" },
      { type: "unloading", addressText: "Казань" }
    ]
  });

  tms.createAssignment(actor, first.order.id, { vehicleId: vehicle.id });

  assert.throws(() => tms.createAssignment(actor, second.order.id, { vehicleId: vehicle.id }), (error) => {
    assert.equal(error instanceof TmsError, true);
    assert.equal((error as TmsError).code, "VEHICLE_ASSIGNMENT_CONFLICT");
    return true;
  });
});

test("history contains order changes, points, assignment and comments", () => {
  const { master, tms, actor } = setup();
  const order = createReadyOrder(tms, actor);
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);

  tms.updateOrder(actor, order.order.id, { priceAmount: 50000 });
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id });
  tms.addComment(actor, order.order.id, "Проверить документы");

  const history = tms.listHistory(actor, order.order.id);
  assert.equal(history.some((event) => event.type === "created"), true);
  assert.equal(history.some((event) => event.type === "point_created"), true);
  assert.equal(history.some((event) => event.type === "assignment_created"), true);
  assert.equal(history.some((event) => event.type === "comment_created"), true);
});

test("copy creates a new draft order with copied points", () => {
  const { tms, actor } = setup();
  const order = createReadyOrder(tms, actor);

  const copied = tms.copyOrder(actor, order.order.id);

  assert.notEqual(copied.order.id, order.order.id);
  assert.equal(copied.order.status, "draft");
  assert.equal(copied.points.length, 2);
});

test("orders can reference only active carrier counterparties", () => {
  const { master, tms, actor } = setup();
  const carrier = master.createCounterparty(actor, { name: "ООО TMS Carrier", type: "carrier" });
  const customer = master.createCounterparty(actor, { name: "ООО TMS Customer", type: "customer" });

  const created = tms.createOrder(actor, {
    carrierCounterpartyId: carrier.id,
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Казань" }
    ]
  });

  assert.equal(created.order.carrierCounterpartyId, carrier.id);
  assert.throws(() => tms.createOrder(actor, {
    carrierCounterpartyId: customer.id,
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Казань" }
    ]
  }), (error) => {
    assert.equal(error instanceof TmsError, true);
    assert.equal((error as TmsError).code, "ORDER_CARRIER_TYPE_INVALID");
    return true;
  });

  master.blockCarrier(actor, carrier.id, { code: "payment_risk" });
  assert.throws(() => tms.updateOrder(actor, created.order.id, { carrierCounterpartyId: carrier.id }), (error) => {
    assert.equal(error instanceof TmsError, true);
    assert.equal((error as TmsError).code, "ORDER_CARRIER_BLOCKED");
    return true;
  });
});

test("file-backed tms store survives restart with order graph and sequence", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-tms-"));
  const filePath = join(directory, "tms-store.json");

  try {
    const core = new CoreStore();
    const master = new MasterDataStore();
    const first = new TmsStore({
      masterData: master,
      persistence: new FileTmsStorePersistence(filePath)
    });
    const login = core.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = core.getActor(login.accessToken);
    assert.ok(actor);

    const order = createReadyOrder(first, actor);
    const vehicle = master.listVehicles(actor)[0];
    const driver = master.listDrivers(actor)[0];
    assert.ok(vehicle);
    assert.ok(driver);

    first.createAssignment(actor, order.order.id, { vehicleId: vehicle.id, driverId: driver.id });
    first.addComment(actor, order.order.id, "persist me");

    const second = new TmsStore({
      masterData: master,
      persistence: new FileTmsStorePersistence(filePath)
    });
    const reloaded = second.getOrder(actor, order.order.id);
    assert.ok(reloaded);
    assert.equal(reloaded.points.length, 2);
    assert.equal(reloaded.assignments.length, 1);
    assert.equal(reloaded.comments[0]?.body, "persist me");
    assert.equal(reloaded.history.some((event) => event.type === "assignment_created"), true);

    const next = second.createOrder(actor, {
      points: [
        { type: "loading", addressText: "Тула" },
        { type: "unloading", addressText: "Рязань" }
      ]
    });
    assert.equal(next.order.number, "ORD-000002");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
