import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

test("support, security and observability routes expose password reset, sessions and request ids", async (t) => {
  const previousExposeDebugReset = process.env.CARGORUN_EXPOSE_DEBUG_RESET_TOKEN;
  const previousBodyLimit = process.env.CARGORUN_MAX_JSON_BODY_BYTES;
  process.env.CARGORUN_EXPOSE_DEBUG_RESET_TOKEN = "true";
  delete process.env.CARGORUN_MAX_JSON_BODY_BYTES;
  t.after(() => {
    if (previousExposeDebugReset === undefined) delete process.env.CARGORUN_EXPOSE_DEBUG_RESET_TOKEN;
    else process.env.CARGORUN_EXPOSE_DEBUG_RESET_TOKEN = previousExposeDebugReset;
    if (previousBodyLimit === undefined) delete process.env.CARGORUN_MAX_JSON_BODY_BYTES;
    else process.env.CARGORUN_MAX_JSON_BODY_BYTES = previousBodyLimit;
  });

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
    headers: { "x-request-id": "client-request-id" },
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  assert.ok(login.headers["x-request-id"]);
  assert.notEqual(login.headers["x-request-id"], "client-request-id");

  const sessions = await httpRequest(base, "/api/v1/me/sessions", {
    token: login.data.accessToken
  });
  assert.equal(sessions.data.data.length > 0, true);
  assert.equal(Boolean(sessions.data.data[0].id), true);
  assert.equal("accessToken" in sessions.data.data[0], false);
  assert.equal("accessTokenHash" in sessions.data.data[0], false);
  assert.equal("refreshTokenHash" in sessions.data.data[0], false);
  assert.equal(sessions.data.data[0].clientFamily, "web");

  const supportBefore = await httpRequest(base, "/api/v1/support/workspace?limit=10", {
    token: login.data.accessToken
  });
  assert.equal(Array.isArray(supportBefore.data.backups), true);

  const resetRequest = await httpRequest(base, "/api/v1/auth/password-reset/request", {
    method: "POST",
    expectedStatus: 202,
    body: { email: "admin@demo.local" }
  });
  assert.ok(resetRequest.data.debug.resetToken);

  const resetConfirm = await httpRequest(base, "/api/v1/auth/password-reset/confirm", {
    method: "POST",
    body: { token: resetRequest.data.debug.resetToken, password: "demo-admin-456" }
  });
  assert.equal(resetConfirm.data.status, "ok");

  const staleSession = await httpRequest(base, "/api/v1/me", {
    token: login.data.accessToken,
    expectedStatus: 401
  });
  assert.equal(staleSession.data.error.code, "AUTH_INVALID");

  const relogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-456" }
  });
  const secondLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-456" }
  });
  const browserAFirst = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-456", clientType: "web", deviceId: "browser-a", deviceLabel: "Browser A" }
  });
  const browserASecond = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-456", clientType: "web", deviceId: "browser-a", deviceLabel: "Browser A duplicate" }
  });
  const browserB = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-456", clientType: "web", deviceId: "browser-b", deviceLabel: "Browser B" }
  });
  const deviceLogout = await httpRequest(base, "/api/v1/me/devices/logout", {
    method: "POST",
    token: browserB.data.accessToken,
    body: { clientFamily: "web", deviceId: "browser-a" }
  });
  assert.equal(deviceLogout.data.status, "ok");
  assert.equal(deviceLogout.data.data.length, 2);
  assert.equal(deviceLogout.data.data.every((entry: { status?: string; clientFamily?: string; deviceId?: string }) =>
    entry.status === "revoked" && entry.clientFamily === "web" && entry.deviceId === "browser-a"
  ), true);
  const browserARevoked = await httpRequest(base, "/api/v1/me", {
    token: browserAFirst.data.accessToken,
    expectedStatus: 401
  });
  assert.equal(browserARevoked.data.error.code, "AUTH_INVALID");
  await httpRequest(base, "/api/v1/me", {
    token: browserB.data.accessToken
  });
  const reloginSessions = await httpRequest(base, "/api/v1/me/sessions", {
    token: relogin.data.accessToken
  });
  const reloginCurrentId = reloginSessions.data.data.find((entry: { isCurrent?: boolean }) => entry.isCurrent)?.id;
  const allSessions = await httpRequest(base, "/api/v1/sessions?userId=usr_demo_admin", {
    token: relogin.data.accessToken
  });
  assert.equal(allSessions.data.data.length >= 2, true);
  assert.ok(reloginCurrentId);
  const revoked = await httpRequest(base, `/api/v1/sessions/${reloginCurrentId}/revoke`, {
    method: "POST",
    token: relogin.data.accessToken
  });
  assert.ok(revoked.data.id);

  for (let index = 0; index < 4; index += 1) {
    await httpRequest(base, "/api/v1/auth/password-reset/request", {
      method: "POST",
      expectedStatus: 202,
      body: { email: "admin@demo.local" }
    });
  }
  const limited = await httpRequest(base, "/api/v1/auth/password-reset/request", {
    method: "POST",
    expectedStatus: 429,
    body: { email: "admin@demo.local" }
  });
  assert.equal(limited.data.error.code, "RATE_LIMITED");

  for (let index = 0; index < 10; index += 1) {
    await httpRequest(base, "/api/v1/auth/login", {
      method: "POST",
      expectedStatus: 401,
      headers: { "x-forwarded-for": `198.51.100.${index}` },
      body: { email: "spoofed@example.local", password: "wrong-password" }
    });
  }
  const spoofLimited = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    expectedStatus: 429,
    headers: { "x-forwarded-for": "203.0.113.200" },
    body: { email: "spoofed@example.local", password: "wrong-password" }
  });
  assert.equal(spoofLimited.data.error.code, "RATE_LIMITED");

  process.env.CARGORUN_MAX_JSON_BODY_BYTES = "96";
  const oversized = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    expectedStatus: 413,
    body: {
      email: "admin@demo.local",
      password: "x".repeat(256)
    }
  });
  assert.equal(oversized.data.error.code, "PAYLOAD_TOO_LARGE");

  const supportAfter = await httpRequest(base, "/api/v1/support/workspace?limit=10", {
    token: secondLogin.data.accessToken
  });
  assert.equal(supportAfter.data.security.rateLimits.hits >= 1, true);
  assert.equal(supportAfter.data.audit.data.some((entry: { action?: string; payload?: { revokedCount?: number; clientFamily?: string } }) =>
    entry.action === "device.sessions_revoked"
    && entry.payload?.revokedCount === 2
    && entry.payload?.clientFamily === "web"
  ), true);

  const metrics = await rawRequest(base, "/metrics");
  assert.equal(metrics.status, 200);
  assert.match(metrics.text, /liner31_crm_http_requests_total/);
  assert.match(metrics.text, /liner31_crm_security_events_total/);
});

async function httpRequest(
  base: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    expectedStatus?: number;
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
  } = {}
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(options.headers ?? {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, options.expectedStatus ?? 200);
  return {
    status: response.status,
    data,
    headers: Object.fromEntries(response.headers.entries())
  };
}

async function rawRequest(base: string, path: string) {
  const response = await fetch(`${base}${path}`);
  return {
    status: response.status,
    text: await response.text()
  };
}
