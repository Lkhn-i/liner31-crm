import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DesktopApiClient, InMemoryDesktopTokenStore, assertDesktopDoesNotUseServerDataSources } from "../../desktop/src/index.ts";
import { routeRequest } from "../src/routes.ts";

test("public API contract and desktop client use the same server API boundary", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      runtimeProfile: "local-dev",
      serviceName: "api-test",
      host: "127.0.0.1",
      port: 0,
      publicBaseUrl: "http://127.0.0.1:4100",
      webOrigin: "http://localhost:4200",
      allowedOrigins: ["http://localhost:4200"],
      allowedHosts: ["127.0.0.1", "localhost"],
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const tokenStore = new InMemoryDesktopTokenStore();
  const desktop = new DesktopApiClient({ apiBase: base, tokenStore });
  const contract = await desktop.getContract();
  assert.equal(contract.stage, "stage_36_fns_registry_desktop_packaging");
  assert.equal(contract.routes.some((route) => route.id === "orders.create" && route.clients.includes("desktop")), true);
  assert.equal(contract.routes.some((route) => route.id === "companies.suggest" && route.auth === "public"), true);
  assert.equal(contract.routes.some((route) => route.id === "roles.create" && route.permission === "roles.manage"), true);
  assert.equal(contract.routes.some((route) => route.id === "permissions.list" && route.clients.includes("web")), true);
  assert.equal(contract.routes.some((route) => route.id === "tracking.fleet-locations" && route.permission === "tracking.read"), true);
  assert.equal(contract.invariants.some((item) => item.includes("PostgreSQL")), true);

  const login = await desktop.login({
    email: "admin@demo.local",
    password: "demo-admin-123",
    deviceId: "desktop-test-workstation",
    deviceLabel: "QA desktop"
  });
  assert.equal(login.user.email, "admin@demo.local");

  const me = await desktop.me() as { user: { email: string }; permissions: string[] };
  assert.equal(me.user.email, "admin@demo.local");
  assert.equal(me.permissions.includes("orders.read"), true);

  const sessions = await desktop.request<{ data: Array<{ id: string; clientType?: string; clientFamily?: string; deviceId?: string; isCurrent?: boolean }> }>("/api/v1/me/sessions");
  const current = sessions.data.find((session) => session.isCurrent);
  assert.equal(current?.clientType, "desktop");
  assert.equal(current?.clientFamily, "desktop");
  assert.equal(current?.deviceId, "desktop-test-workstation");

  await desktop.logout();
  assert.equal(await tokenStore.read(), null);
});

test("desktop client gets authorization decisions from API permissions", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      runtimeProfile: "local-dev",
      serviceName: "api-test",
      host: "127.0.0.1",
      port: 0,
      publicBaseUrl: "http://127.0.0.1:4100",
      webOrigin: "http://localhost:4200",
      allowedOrigins: ["http://localhost:4200"],
      allowedHosts: ["127.0.0.1", "localhost"],
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const driverDesktop = new DesktopApiClient({
    apiBase: base,
    tokenStore: new InMemoryDesktopTokenStore()
  });
  await driverDesktop.login({
    email: "driver@demo.local",
    password: "demo-driver-123",
    deviceId: "desktop-driver-test",
    deviceLabel: "Driver desktop"
  });

  await assert.rejects(
    () => driverDesktop.request("/api/v1/users", {
      method: "POST",
      body: {
        email: "blocked@example.test",
        fullName: "Blocked User",
        password: "blocked-123",
        roleCodes: ["driver"]
      }
    }),
    /Недостаточно прав для этого действия/
  );
});

test("desktop config rejects direct server data-source variables", () => {
  assertDesktopDoesNotUseServerDataSources({
    CARGORUN_DESKTOP_API_BASE: "http://192.168.1.10:4100"
  });
  assert.throws(
    () => assertDesktopDoesNotUseServerDataSources({
      CARGORUN_DESKTOP_API_BASE: "http://192.168.1.10:4100",
      DATABASE_URL: "postgres://cargorun:cargorun@127.0.0.1:5432/cargorun"
    }),
    /Desktop client must use API only/
  );
});

test("desktop API client refuses non-API paths", async () => {
  const client = new DesktopApiClient({
    apiBase: "http://127.0.0.1:4100",
    tokenStore: new InMemoryDesktopTokenStore()
  });

  await assert.rejects(
    () => client.request("/ready"),
    /only calls API routes/
  );
});
