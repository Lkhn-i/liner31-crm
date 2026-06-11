import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { routeRequest } from "../src/routes.ts";
import { TrackingStore } from "../src/tracking/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const tracking = new TrackingStore(master, tms);
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  const vehicle = master.listVehicles(actor)[0];
  assert.ok(vehicle);
  return { core, master, tms, tracking, actor, vehicle };
}

test("wialon provider connection binds vehicle, pulls coordinates and synchronizes sensors", async () => {
  const { tracking, actor, vehicle } = setup();

  const connection = tracking.createProviderConnection(actor, {
    provider: "wialon",
    name: "Wialon sandbox",
    baseUrl: "https://hst-api.wialon.com",
    username: "dispatcher",
    password: "secret"
  });
  const check = await tracking.testProviderConnection(actor, connection.id);
  const binding = tracking.connectVehicleToProvider(actor, vehicle.id, {
    providerConnectionId: connection.id,
    externalTrackerId: "wialon-veh-001",
    label: "Wialon vehicle 001"
  });
  const sensors = await tracking.syncProviderSensors(actor, connection.id, { trackerId: binding.tracker.id });
  const pull = await tracking.pullProviderMonitoring(actor, connection.id, {
    trackerId: binding.tracker.id,
    from: "2026-05-15T10:00:00Z",
    to: "2026-05-15T10:12:00Z"
  });
  const track = tracking.listTrackByVehicle(actor, vehicle.id);
  const status = tracking.getVehicleConnectionStatus(actor, vehicle.id);
  const trackerSensors = tracking.listTrackerSensors(actor, binding.tracker.id);
  const logs = tracking.listTrackerLogs(actor, binding.tracker.id);

  assert.equal(check.ok, true);
  assert.equal(binding.tracker.providerConnectionId, connection.id);
  assert.equal(sensors.synced, 3);
  assert.equal(pull.accepted, 2);
  assert.equal(track[0].provider, "wialon");
  assert.equal(track[0].sensors?.fuel_percent, 67);
  assert.equal(status.status, "connected");
  assert.equal(status.sensorCount >= 3, true);
  assert.equal(trackerSensors.some((sensor) => sensor.type === "fuel"), true);
  assert.equal(logs.some((log) => log.type === "pull" && log.status === "success"), true);
});

test("fleet locations expose provider coordinates, destination, ETA and fuel from Wialon token connection", async () => {
  const { master, tms, tracking, actor, vehicle } = setup();
  const driver = master.listDrivers(actor)[0];
  const trailer = master.listTrailers(actor)[0];
  assert.ok(driver);
  assert.ok(trailer);
  const order = tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    cargo: { name: "Сборный груз" },
    points: [
      { type: "loading", addressText: "Москва", lat: 55.7558, lon: 37.6173 },
      { type: "unloading", addressText: "Тверь", lat: 56.8587, lon: 35.9176 }
    ]
  });
  tms.createAssignment(actor, order.order.id, {
    vehicleId: vehicle.id,
    driverId: driver.id,
    trailerId: trailer.id
  });
  const connection = tracking.createProviderConnection(actor, {
    provider: "wialon",
    name: "Wialon token",
    token: "sandbox-token"
  });
  const check = await tracking.testProviderConnection(actor, connection.id);
  const binding = tracking.connectVehicleToProvider(actor, vehicle.id, {
    providerConnectionId: connection.id,
    externalTrackerId: "wialon-token-001"
  });
  await tracking.pullProviderMonitoring(actor, connection.id, {
    trackerId: binding.tracker.id,
    from: "2026-05-15T14:00:00Z",
    to: "2026-05-15T14:12:00Z"
  });

  const locations = tracking.listFleetLocations(actor);
  const location = locations.find((item) => item.vehicle.id === vehicle.id);

  assert.equal(connection.baseUrl, "https://hst-api.wialon.com");
  assert.equal(connection.authType, "api_token");
  assert.equal(check.ok, true);
  assert.equal(location?.latestPoint?.provider, "wialon");
  assert.equal(location?.connectionStatus.status, "connected");
  assert.equal(location?.activeOrder?.id, order.order.id);
  assert.equal(location?.driver?.id, driver.id);
  assert.equal(location?.trailer?.id, trailer.id);
  assert.equal(location?.destination?.addressText, "Москва");
  assert.equal(location?.movement.fuelPercent, 66);
  assert.equal(typeof location?.movement.remainingKm, "number");
  assert.equal(location?.sensors.some((sensor) => sensor.key === "fuel_percent"), true);
});

test("EGTS relay parses position payload into normalized telemetry", () => {
  const { tracking, actor, vehicle } = setup();
  const tracker = tracking.bindTracker(actor, tracking.createTracker(actor, {
    provider: "egts",
    externalId: "terminal-001"
  }).id, vehicle.id);

  const frame = tracking.receiveEgtsRelay(actor, {
    packetType: "EGTS_SR_POS_DATA",
    terminalId: "terminal-001",
    lat: 55.7,
    lon: 37.6,
    speed: 44,
    timestamp: "2026-05-15T12:00:00Z",
    sensors: {
      fuel_liters: 140,
      ignition: true
    }
  });
  const track = tracking.listTrackByVehicle(actor, vehicle.id);
  const sensors = tracking.listTrackerSensors(actor, tracker.id);

  assert.equal(frame.status, "parsed");
  assert.equal(track.length, 1);
  assert.equal(track[0].source, "egts");
  assert.equal(track[0].sensors?.fuel_liters, 140);
  assert.equal(sensors.some((sensor) => sensor.externalId === "fuel_liters"), true);
});

test("provider failure keeps TMS available and exposes latest mobile fallback", async () => {
  const { master, tms, tracking, actor, vehicle } = setup();
  const order = tms.createOrder(actor, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Тверь" }
    ]
  });
  tms.createAssignment(actor, order.order.id, { vehicleId: vehicle.id });
  tracking.ingestMobile(actor, {
    vehicleId: vehicle.id,
    orderId: order.order.id,
    lat: 55.7558,
    lon: 37.6173,
    capturedAt: "2026-05-15T08:00:00Z"
  });
  const connection = tracking.createProviderConnection(actor, {
    provider: "wialon",
    name: "Wialon fallback",
    username: "dispatcher",
    password: "secret"
  });
  const binding = tracking.connectVehicleToProvider(actor, vehicle.id, {
    providerConnectionId: connection.id,
    externalTrackerId: "wialon-fallback-001"
  });

  const failed = await tracking.pullProviderMonitoring(actor, connection.id, {
    trackerId: binding.tracker.id,
    fail: true
  });
  const status = tracking.getVehicleConnectionStatus(actor, vehicle.id);
  const orderAfterFailure = tms.getOrder(actor, order.order.id);
  const diagnostics = tracking.listDiagnostics(actor);
  const trackByOrder = tracking.listTrackByOrder(actor, order.order.id);

  assert.equal(master.listVehicles(actor).some((item) => item.id === vehicle.id), true);
  assert.ok(orderAfterFailure);
  assert.equal(failed.errorCode, "PROVIDER_PULL_FAILED");
  assert.equal(failed.fallbackUsed, true);
  assert.equal(failed.fallbackPoint?.source, "mobile");
  assert.equal(status.status, "mobile_fallback");
  assert.equal(trackByOrder.length, 1);
  assert.equal(diagnostics.some((event) => event.type === "provider_failure"), true);
  assert.equal(diagnostics.some((event) => event.type === "mobile_fallback_used"), true);
});

test("industrial tracking HTTP routes support UI provider connection flow", async (t) => {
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
  const vehicle = await httpRequest(base, "/api/v1/master-data/vehicles", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { plateNumber: `Т${Date.now().toString().slice(-5)}ТТ799`, brand: "KAMAZ", model: "5490" }
  });
  const connection = await httpRequest(base, "/api/v1/tracking/provider-connections", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      provider: "wialon",
      name: `HTTP Wialon ${Date.now()}`,
      username: "dispatcher",
      password: "secret"
    }
  });
  const forbidden = await httpRequest(base, "/api/v1/tracking/provider-connections", {
    method: "POST",
    token: driver.data.accessToken,
    expectedStatus: 403,
    body: { provider: "wialon", name: "Forbidden", username: "driver", password: "secret" }
  });
  const testResult = await httpRequest(base, `/api/v1/tracking/provider-connections/${connection.data.id}/test`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const binding = await httpRequest(base, `/api/v1/tracking/vehicles/${vehicle.data.id}/connect-provider`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      providerConnectionId: connection.data.id,
      externalTrackerId: `http-wialon-${Date.now()}`
    }
  });
  const sensorSync = await httpRequest(base, `/api/v1/tracking/provider-connections/${connection.data.id}/sensors`, {
    method: "POST",
    token: admin.data.accessToken,
    body: { trackerId: binding.data.tracker.id }
  });
  const pull = await httpRequest(base, `/api/v1/tracking/provider-connections/${connection.data.id}/pull`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      trackerId: binding.data.tracker.id,
      from: "2026-05-15T13:00:00Z",
      to: "2026-05-15T13:12:00Z"
    }
  });
  const status = await httpRequest(base, `/api/v1/tracking/vehicles/${vehicle.data.id}/connection-status`, {
    token: admin.data.accessToken
  });
  const sensors = await httpRequest(base, `/api/v1/tracking/trackers/${binding.data.tracker.id}/sensors`, {
    token: admin.data.accessToken
  });
  const logs = await httpRequest(base, `/api/v1/tracking/trackers/${binding.data.tracker.id}/logs`, {
    token: admin.data.accessToken
  });
  const fleet = await httpRequest(base, `/api/v1/tracking/fleet-locations?vehicleId=${vehicle.data.id}`, {
    token: admin.data.accessToken
  });

  assert.equal(forbidden.data.error.code, "FORBIDDEN");
  assert.equal(testResult.data.ok, true);
  assert.equal(sensorSync.data.synced, 3);
  assert.equal(pull.data.accepted, 2);
  assert.equal(status.data.status, "connected");
  assert.equal(sensors.data.data.length >= 3, true);
  assert.equal(logs.data.data.some((log: any) => log.type === "pull"), true);
  assert.equal(fleet.data.data[0].vehicle.id, vehicle.data.id);
  assert.equal(fleet.data.data[0].latestPoint.provider, "wialon");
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
