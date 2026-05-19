import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

test("stage 27 regression pack keeps core operator journey supportable and observable", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: true
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const login = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  const token = login.data.accessToken as string;

  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-08-01T08:00:00Z",
      plannedEndAt: "2026-08-01T20:00:00Z",
      cargo: { name: "Regression cargo", weightKg: 12000 },
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Тверь, склад" }
      ]
    }
  });
  const route = await httpRequest(base, `/api/v1/orders/${order.data.order.id}/routes/calculate`, {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {}
  });
  const approvedRoute = await httpRequest(base, `/api/v1/orders/${order.data.order.id}/routes/${route.data.route.id}/approve`, {
    method: "POST",
    token,
    body: {}
  });
  assert.equal(approvedRoute.data.status, "approved");

  const reportJob = await httpRequest(base, "/api/v1/reports/jobs", {
    method: "POST",
    token,
    expectedStatus: 202,
    body: {
      type: "orders",
      from: "2026-08-01T00:00:00Z",
      to: "2026-08-31T23:59:59Z"
    }
  });
  const completedJob = await httpRequest(base, `/api/v1/reports/jobs/${reportJob.data.id}/run`, {
    method: "POST",
    token
  });
  assert.equal(completedJob.data.status, "completed");

  const systemCode = `regression-${Date.now()}`;
  const system = await httpRequest(base, "/api/v1/integrations/systems", {
    method: "POST",
    token,
    expectedStatus: 201,
    body: {
      code: systemCode,
      name: "Regression Sync",
      transport: "file",
      authType: "none"
    }
  });
  const task = await httpRequest(base, `/api/v1/integrations/systems/${system.data.id}/import/vehicles`, {
    method: "POST",
    token,
    expectedStatus: 202,
    body: {
      rows: [{ externalId: `veh-bad-${Date.now()}`, brand: "Broken row" }],
      maxAttempts: 1,
      idempotencyKey: `bad-import-${Date.now()}`
    }
  });
  const failedTask = await httpRequest(base, `/api/v1/integrations/tasks/${task.data.id}/run`, {
    method: "POST",
    token
  });
  assert.equal(failedTask.data.status, "failed");

  const supportAudit = await httpRequest(base, "/api/v1/support/audit?action=report.job_completed&entityType=report_job&limit=10", {
    token
  });
  const supportWorkspace = await httpRequest(base, "/api/v1/support/workspace?limit=20", {
    token
  });
  const ready = await httpRequest(base, "/ready");

  assert.equal(supportAudit.data.total >= 1, true);
  assert.equal(supportWorkspace.data.summary.failedIntegrations >= 1, true);
  assert.equal(supportWorkspace.data.requestLogs.some((entry: { path: string }) => entry.path === "/api/v1/orders"), true);
  assert.equal(Array.isArray(ready.data.backups), true);
});

async function httpRequest(
  base: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    expectedStatus?: number;
    body?: Record<string, unknown>;
  } = {}
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, options.expectedStatus ?? 200);
  return { status: response.status, data };
}
