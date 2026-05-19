import test from "node:test";
import assert from "node:assert/strict";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingError, TrackingStore } from "../src/tracking/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const tracking = new TrackingStore(master, tms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, tms, tracking, actor };
}

function createAssignedOrder(master: MasterDataStore, tms: TmsStore, actor: any) {
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const order = tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Тверь" }
    ]
  });
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id });
  return { vehicle, order };
}

test("tracker can be created and bound to a vehicle", () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);

  const tracker = tracking.createTracker(actor, { provider: "pilot", externalId: "device-001", label: "Tracker 001" });
  const bound = tracking.bindTracker(actor, tracker.id, vehicle.id);
  const updatedVehicle = master.listVehicles(actor).find((item) => item.id === vehicle.id);

  assert.equal(bound.vehicleId, vehicle.id);
  assert.equal(updatedVehicle?.trackerId, tracker.id);
});

test("duplicate mobile point does not create another normalized point", () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const payload = {
    vehicleId: vehicle.id,
    deviceId: "phone-1",
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T07:00:00Z",
    dedupeKey: "phone-1:2026-05-15T07:00:00Z"
  };

  const first = tracking.ingestMobile(actor, payload);
  const second = tracking.ingestMobile(actor, payload);
  const track = tracking.listTrackByVehicle(actor, vehicle.id);

  assert.equal(first.status, "accepted");
  assert.equal(second.status, "duplicate");
  assert.equal(track.length, 1);
  assert.equal(track[0].source, "mobile");
});

test("tracker telemetry resolves bound vehicle and source remains visible", () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const tracker = tracking.bindTracker(actor, tracking.createTracker(actor, { provider: "pilot", externalId: "trk-002" }).id, vehicle.id);

  const result = tracking.ingest(actor, {
    source: "tracker",
    provider: "pilot",
    externalTrackerId: "trk-002",
    lat: 56,
    lon: 38,
    capturedAt: "2026-05-15T08:00:00Z"
  });

  assert.equal(result.status, "accepted");
  assert.equal(result.point?.vehicleId, vehicle.id);
  assert.equal(result.point?.trackerId, tracker.id);
  assert.equal(result.point?.source, "tracker");
});

test("track can be queried by assigned order", () => {
  const { master, tms, tracking, actor } = setup();
  const { vehicle, order } = createAssignedOrder(master, tms, actor);

  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.8,
    lon: 37.7,
    capturedAt: "2026-05-15T09:00:00Z"
  });

  const track = tracking.listTrackByOrder(actor, order.order.id);
  assert.equal(track.length, 1);
  assert.equal(track[0].orderId, order.order.id);
});

test("missing vehicle track creates diagnostic event", () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);

  const track = tracking.listTrackByVehicle(actor, vehicle.id, {
    from: "2026-05-16T00:00:00Z",
    to: "2026-05-16T01:00:00Z"
  });
  const diagnostics = tracking.listDiagnostics(actor);

  assert.equal(track.length, 0);
  assert.equal(diagnostics[0].type, "missing_data");
  assert.equal(diagnostics[0].vehicleId, vehicle.id);
});

test("mock monitoring adapter ingests points and empty pull records diagnostic", async () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  const tracker = tracking.bindTracker(actor, tracking.createTracker(actor, { provider: "pilot", externalId: "trk-003" }).id, vehicle.id);

  const pulled = await tracking.pullMockMonitoring(actor, { trackerId: tracker.id, from: "2026-05-15T10:00:00Z", to: "2026-05-15T11:00:00Z" });
  const empty = await tracking.pullMockMonitoring(actor, { trackerId: tracker.id, empty: true });

  assert.equal(pulled.accepted, 2);
  assert.equal(empty.pulled, 0);
  assert.equal(tracking.listTrackByVehicle(actor, vehicle.id).length, 2);
  assert.equal(tracking.listDiagnostics(actor)[0].type, "adapter_error");
});

test("invalid coordinate is rejected and logged", () => {
  const { master, tracking, actor } = setup();
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);

  assert.throws(() => tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    lat: 100,
    lon: 37.6,
    capturedAt: "2026-05-15T12:00:00Z"
  }), (error) => {
    assert.equal(error instanceof TrackingError, true);
    assert.equal((error as TrackingError).code, "TELEMETRY_COORDINATE_INVALID");
    return true;
  });

  assert.equal(tracking.listDiagnostics(actor)[0].type, "ingest_error");
});

test("EGTS relay stub stores frame and diagnostic", () => {
  const { tracking, actor } = setup();

  const frame = tracking.receiveEgtsRelay(actor, { packetType: "EGTS_SR_POS_DATA", raw: "stub" });

  assert.equal(frame.status, "queued_stub");
  assert.equal(tracking.listDiagnostics(actor)[0].type, "relay_stub");
});
