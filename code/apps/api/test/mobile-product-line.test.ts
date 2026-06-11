import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

test("mobile product line routes enforce session scope and expose logist and manager workspaces", async (t) => {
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
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const managerCredentials = {
    email: `mobile-manager.${suffix}@demo.local`,
    password: "mobile-manager-demo-123"
  };

  const admin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: managerCredentials.email,
      fullName: "Mobile Manager Demo",
      password: managerCredentials.password,
      roleCodes: ["manager"]
    }
  });
  const wrongMobileRole = await httpRequest(base, "/api/v1/mobile/logist/auth/login", {
    method: "POST",
    expectedStatus: 403,
    body: {
      email: "driver@demo.local",
      password: "demo-driver-123",
      deviceId: "wrong-mobile-role-device"
    }
  });
  const driverSessionsAfterDeniedLogin = await httpRequest(base, "/api/v1/sessions?userId=usr_demo_driver", {
    token: admin.data.accessToken
  });
  assert.equal(wrongMobileRole.data.error.code, "MOBILE_LOGIST_ROLE_REQUIRED");
  assert.equal(driverSessionsAfterDeniedLogin.data.data.some((session: { deviceId?: string }) => session.deviceId === "wrong-mobile-role-device"), false);
  const driverMobile = await httpRequest(base, "/api/v1/mobile/auth/login", {
    method: "POST",
    body: { email: "driver@demo.local", password: "demo-driver-123", deviceId: "driver-stage23" }
  });
  const logistMobile = await httpRequest(base, "/api/v1/mobile/logist/auth/login", {
    method: "POST",
    body: { email: "logistician@demo.local", password: "demo-logistician-123", deviceId: "logist-stage23" }
  });
  const managerMobile = await httpRequest(base, "/api/v1/mobile/manager/auth/login", {
    method: "POST",
    body: { email: managerCredentials.email, password: managerCredentials.password, deviceId: "manager-stage23" }
  });
  const version = await httpRequest(base, "/api/v1/version", { token: admin.data.accessToken });

  const vehicles = await httpRequest(base, "/api/v1/master-data/vehicles", { token: admin.data.accessToken });
  const drivers = await httpRequest(base, "/api/v1/master-data/drivers?includeArchived=true", { token: admin.data.accessToken });
  const linkedDriver = drivers.data.data.find((candidate: { userId?: string }) => candidate.userId === "usr_demo_driver");
  assert.ok(vehicles.data.data[0]);
  assert.ok(linkedDriver);

  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-08-01T08:00:00Z",
      plannedEndAt: "2026-08-01T20:00:00Z",
      priceAmount: 120000,
      cargo: { name: "Stage 23 cargo", weightKg: 8000 },
      points: [
        { type: "loading", addressText: "Москва, склад", lat: 55.7558, lon: 37.6173 },
        { type: "unloading", addressText: "Тверь, склад", lat: 56.8587, lon: 35.9176 }
      ]
    }
  });
  await httpRequest(base, `/api/v1/orders/${order.data.order.id}/ready`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {}
  });
  await httpRequest(base, `/api/v1/orders/${order.data.order.id}/assignments`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      vehicleId: vehicles.data.data[0].id,
      driverId: linkedDriver.id
    }
  });
  await httpRequest(base, `/api/v1/execution/orders/${order.data.order.id}/evaluate`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      from: "2026-08-01T08:00:00Z",
      to: "2026-08-01T20:00:00Z"
    }
  });

  const driverTrips = await httpRequest(base, "/api/v1/mobile/driver/trips", {
    token: driverMobile.data.accessToken
  });
  const webDeniedFromLogist = await httpRequest(base, "/api/v1/mobile/logist/workspace", {
    token: admin.data.accessToken,
    expectedStatus: 403
  });
  const webDeniedFromManager = await httpRequest(base, "/api/v1/mobile/manager/workspace", {
    token: admin.data.accessToken,
    expectedStatus: 403
  });

  const logistWorkspace = await httpRequest(base, "/api/v1/mobile/logist/workspace", {
    token: logistMobile.data.accessToken
  });
  assert.equal(logistWorkspace.data.incidents.length > 0, true);
  assert.equal(logistWorkspace.data.openTasks.length > 0, true);

  await httpRequest(base, "/api/v1/mobile/logist/chat", {
    method: "POST",
    token: logistMobile.data.accessToken,
    expectedStatus: 201,
    body: {
      orderId: order.data.order.id,
      body: "Логист на связи"
    }
  });
  const driverTrip = await httpRequest(base, `/api/v1/mobile/driver/trips/${order.data.order.id}`, {
    token: driverMobile.data.accessToken
  });
  const managerWorkspace = await httpRequest(base, "/api/v1/mobile/manager/workspace", {
    token: managerMobile.data.accessToken
  });

  const firstIncidentId = logistWorkspace.data.incidents[0].incident.id;
  const firstTaskId = logistWorkspace.data.openTasks[0].id;
  for (const unauthorizedActor of [
    { label: "manager", token: managerMobile.data.accessToken },
    { label: "driver", token: driverMobile.data.accessToken }
  ]) {
    const blockedIncidentClose = await httpRequest(base, `/api/v1/mobile/logist/incidents/${firstIncidentId}/close`, {
      method: "POST",
      token: unauthorizedActor.token,
      expectedStatus: 403,
      body: { reason: `Blocked ${unauthorizedActor.label} incident close attempt` }
    });
    const blockedTaskClose = await httpRequest(base, `/api/v1/mobile/logist/tasks/${firstTaskId}/close`, {
      method: "POST",
      token: unauthorizedActor.token,
      expectedStatus: 403,
      body: { reason: `Blocked ${unauthorizedActor.label} task close attempt` }
    });
    assert.equal(blockedIncidentClose.data.error.code, "FORBIDDEN");
    assert.equal(blockedIncidentClose.data.error.message, "Недостаточно прав для этого действия.");
    assert.equal(blockedTaskClose.data.error.code, "FORBIDDEN");
    assert.equal(blockedTaskClose.data.error.message, "Недостаточно прав для этого действия.");
  }
  await httpRequest(base, `/api/v1/mobile/logist/incidents/${firstIncidentId}/close`, {
    method: "POST",
    token: logistMobile.data.accessToken,
    body: { reason: "Closed in Stage 23 test" }
  });
  await httpRequest(base, `/api/v1/mobile/logist/tasks/${firstTaskId}/close`, {
    method: "POST",
    token: logistMobile.data.accessToken,
    body: { reason: "Task closed in Stage 23 test" }
  });
  const logistWorkspaceAfterClose = await httpRequest(base, "/api/v1/mobile/logist/workspace", {
    token: logistMobile.data.accessToken
  });

  assert.equal(version.data.stage, "stage_36_fns_registry_desktop_packaging");
  assert.equal(driverTrips.data.data.some((trip: { order: { id: string } }) => trip.order.id === order.data.order.id), true);
  assert.equal(webDeniedFromLogist.data.error.code, "MOBILE_SESSION_SCOPE_INVALID");
  assert.equal(webDeniedFromManager.data.error.code, "MOBILE_SESSION_SCOPE_INVALID");
  assert.equal(driverTrip.data.chatMessages.some((message: { authorRole: string; body: string }) => message.authorRole === "logistician" && message.body === "Логист на связи"), true);
  assert.equal(logistWorkspaceAfterClose.data.incidents.length < logistWorkspace.data.incidents.length, true);
  assert.equal(logistWorkspaceAfterClose.data.openTasks.length < logistWorkspace.data.openTasks.length, true);
  assert.equal(managerWorkspace.data.kpi.activeOrders >= 1, true);
  assert.equal(managerWorkspace.data.kpi.openIncidents >= 1, true);
  assert.equal(managerWorkspace.data.fleet.totalVehicles >= 1, true);
  assert.equal(managerWorkspace.data.criticalTrips.some((trip: { order: { id: string } }) => trip.order.id === order.data.order.id), true);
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
