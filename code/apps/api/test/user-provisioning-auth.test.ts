import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { routeRequest } from "../src/routes.ts";

const repoRoot = new URL("../../..", import.meta.url);

test("manager can create ordinary employees, receives issued credentials, and cannot elevate roles", async (t) => {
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
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const adminLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: "admin@demo.local",
      password: "demo-admin-123"
    }
  });

  const managerPassword = "manager-demo-123";
  const managerEmail = `manager.${suffix}@demo.local`;
  const createdManager = await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: adminLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: managerEmail,
      fullName: "Manager Demo",
      password: managerPassword,
      roleCodes: ["manager"]
    }
  });
  assert.equal(createdManager.data.issuedCredentials.email, managerEmail);
  assert.equal(createdManager.data.issuedCredentials.password, managerPassword);

  const blockedSystemAdmin = await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: adminLogin.data.accessToken,
    expectedStatus: 403,
    body: {
      email: `blocked.admin.${suffix}@demo.local`,
      fullName: "Blocked System Admin",
      password: "blocked-admin-123",
      roleCodes: ["system_admin"]
    }
  });
  assert.match(blockedSystemAdmin.data.error.message, /Cannot assign requested roles: system_admin/);

  const managerLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: managerEmail,
      password: managerPassword
    }
  });

  const createdLogistician = await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: managerLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: `logistician.${suffix}@demo.local`,
      fullName: "Logistician Demo",
      password: "logistician-demo-123",
      roleCodes: ["logistician"]
    }
  });
  assert.deepEqual(createdLogistician.data.user.roleCodes, ["logistician"]);
  assert.equal(createdLogistician.data.issuedCredentials.email, `logistician.${suffix}@demo.local`);
  assert.equal(createdLogistician.data.issuedCredentials.password, "logistician-demo-123");
  assert.equal("passwordHash" in createdLogistician.data.user, false);
  assert.equal(Object.values(createdLogistician.data.user).includes("logistician-demo-123"), false);

  const createdDriver = await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: managerLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: `driver.${suffix}@demo.local`,
      fullName: "Driver Demo",
      password: "driver-demo-123",
      roleCodes: ["driver"]
    }
  });
  assert.deepEqual(createdDriver.data.user.roleCodes, ["driver"]);
  assert.equal(createdDriver.data.issuedCredentials.email, `driver.${suffix}@demo.local`);
  assert.equal(createdDriver.data.issuedCredentials.password, "driver-demo-123");
  assert.equal("passwordHash" in createdDriver.data.user, false);
  assert.equal(Object.values(createdDriver.data.user).includes("driver-demo-123"), false);

  const blockedPatch = await httpRequest(base, `/api/v1/users/${createdDriver.data.user.id}`, {
    method: "PATCH",
    token: adminLogin.data.accessToken,
    expectedStatus: 403,
    body: {
      roleCodes: ["system_admin"]
    }
  });
  assert.match(blockedPatch.data.error.message, /Cannot assign requested roles: system_admin/);

  for (const roleCode of ["organization_admin", "system_admin", "support", "integration_user"] as const) {
    const blockedUser = await httpRequest(base, "/api/v1/users", {
      method: "POST",
      token: managerLogin.data.accessToken,
      expectedStatus: 403,
      body: {
        email: `${roleCode}.${suffix}@demo.local`,
        fullName: `Blocked ${roleCode}`,
        password: `${roleCode}-demo-123`,
        roleCodes: [roleCode]
      }
    });
    assert.match(blockedUser.data.error.message, new RegExp(`Cannot assign requested roles: ${roleCode}`));

    const blockedInvitation = await httpRequest(base, "/api/v1/invitations", {
      method: "POST",
      token: managerLogin.data.accessToken,
      expectedStatus: 403,
      body: {
        email: `invite.${roleCode}.${suffix}@demo.local`,
        roleCodes: [roleCode]
      }
    });
    assert.match(blockedInvitation.data.error.message, new RegExp(`Cannot assign requested roles: ${roleCode}`));
  }

  for (const credentials of [
    createdLogistician.data.issuedCredentials,
    createdDriver.data.issuedCredentials
  ]) {
    const employeeLogin = await httpRequest(base, "/api/v1/auth/login", {
      method: "POST",
      body: credentials
    });
    const blocked = await httpRequest(base, "/api/v1/users", {
      method: "POST",
      token: employeeLogin.data.accessToken,
      expectedStatus: 403,
      body: {
        email: `blocked.employee.${suffix}@demo.local`,
        fullName: "Blocked Employee",
        password: "blocked-employee-123",
        roleCodes: ["driver"]
      }
    });
    assert.equal(blocked.data.error.code, "FORBIDDEN");
    assert.equal(blocked.data.error.message, "Недостаточно прав для этого действия.");
  }
});

test("organization admin can create custom positions and assign their permissions", async (t) => {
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
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const adminLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: "admin@demo.local",
      password: "demo-admin-123"
    }
  });

  const permissionsPayload = await httpRequest(base, "/api/v1/permissions", {
    token: adminLogin.data.accessToken
  });
  assert.equal(permissionsPayload.data.data.includes("finance.read"), true);
  assert.equal(permissionsPayload.data.blocks.some((block: { key: string }) => block.key === "finance"), true);

  const roleResponse = await httpRequest(base, "/api/v1/roles", {
    method: "POST",
    token: adminLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      name: "Помощник бухгалтера",
      description: "Готовит документы и отчёты без доступа к платежам.",
      permissions: ["finance.read", "documents.read", "reports.read"]
    }
  });
  const customRole = roleResponse.data.data;
  assert.equal(customRole.kind, "custom");
  assert.equal(customRole.status, "active");
  assert.match(customRole.code, /^custom_/);
  assert.deepEqual(customRole.permissions, ["documents.read", "finance.read", "reports.read"]);

  const employeePassword = "custom-role-demo-123";
  const employeeEmail = `assistant.accountant.${suffix}@demo.local`;
  const createdEmployee = await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: adminLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: employeeEmail,
      fullName: "Assistant Accountant",
      password: employeePassword,
      roleCodes: [customRole.code]
    }
  });
  assert.deepEqual(createdEmployee.data.user.roleCodes, [customRole.code]);

  const firstLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: employeeEmail,
      password: employeePassword
    }
  });
  assert.equal(firstLogin.data.permissions.includes("finance.read"), true);
  assert.equal(firstLogin.data.permissions.includes("documents.read"), true);
  assert.equal(firstLogin.data.permissions.includes("finance.manage_payments"), false);

  const updatedRole = await httpRequest(base, `/api/v1/roles/${customRole.code}`, {
    method: "PATCH",
    token: adminLogin.data.accessToken,
    body: {
      permissions: ["finance.read", "finance.export", "documents.read", "reports.read"]
    }
  });
  assert.equal(updatedRole.data.data.permissions.includes("finance.export"), true);

  const secondLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: employeeEmail,
      password: employeePassword
    }
  });
  assert.equal(secondLogin.data.permissions.includes("finance.export"), true);

  const managerPassword = "custom-role-manager-123";
  const managerEmail = `custom.manager.${suffix}@demo.local`;
  await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: adminLogin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: managerEmail,
      fullName: "Custom Role Manager",
      password: managerPassword,
      roleCodes: ["manager"]
    }
  });
  const managerLogin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: managerEmail,
      password: managerPassword
    }
  });
  const blockedRoleCreate = await httpRequest(base, "/api/v1/roles", {
    method: "POST",
    token: managerLogin.data.accessToken,
    expectedStatus: 403,
    body: {
      name: "Скрытая должность",
      permissions: ["finance.read"]
    }
  });
  assert.equal(blockedRoleCreate.data.error.code, "FORBIDDEN");
  assert.equal(blockedRoleCreate.data.error.message, "Недостаточно прав для этого действия.");
});

test("web shell login and signup bootstrap set cookie without nextShellSession failure", async (t) => {
  const upstream = createServer(async (request, response) => {
    if (request.method !== "POST" || (request.url !== "/api/v1/auth/login" && request.url !== "/api/v1/organizations")) {
      response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "NOT_FOUND", message: "stub route missing" } }));
      return;
    }

    const raw = await readText(request);
    const body = raw ? JSON.parse(raw) as { email?: string; adminEmail?: string } : {};
    const email = body.email ?? body.adminEmail ?? "bootstrap@demo.local";
    const status = request.url === "/api/v1/organizations" ? 201 : 200;
    response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(buildBootstrapPayload(email)));
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => upstream.close(() => resolve())));
  const upstreamBase = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  const webPort = await reservePort();
  const logs: string[] = [];
  const child = spawn(process.execPath, ["apps/web/server.ts"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      CARGORUN_WEB_PORT: String(webPort),
      CARGORUN_WEB_BIND_HOST: "127.0.0.1",
      CARGORUN_API_BASE: upstreamBase
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr.on("data", (chunk) => logs.push(String(chunk)));
  t.after(async () => {
    if (child.exitCode === null && !child.killed) child.kill("SIGTERM");
    if (child.exitCode === null) await Promise.race([once(child, "exit"), delay(2000)]);
  });

  await waitForHealth(`http://127.0.0.1:${webPort}/health`, child, logs);

  const loginResponse = await fetch(`http://127.0.0.1:${webPort}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({
      email: "bootstrap-login@demo.local",
      password: "bootstrap-login-123"
    })
  });
  const loginPayload = await loginResponse.json();
  assert.equal(loginResponse.status, 200);
  assert.equal(loginPayload.accessToken, undefined);
  assert.equal(loginPayload.refreshToken, undefined);
  assert.match(loginResponse.headers.get("set-cookie") ?? "", /liner31_crm_web_session=shs_/);

  const signupResponse = await fetch(`http://127.0.0.1:${webPort}/api/v1/organizations`, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({
      organizationName: "Bootstrap Demo",
      adminEmail: "bootstrap-signup@demo.local",
      adminFullName: "Bootstrap Signup",
      adminPassword: "bootstrap-signup-123"
    })
  });
  const signupPayload = await signupResponse.json();
  assert.equal(signupResponse.status, 201);
  assert.equal(signupPayload.accessToken, undefined);
  assert.equal(signupPayload.refreshToken, undefined);
  assert.match(signupResponse.headers.get("set-cookie") ?? "", /liner31_crm_web_session=shs_/);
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
  return {
    status: response.status,
    data,
    headers: Object.fromEntries(response.headers.entries())
  };
}

function buildBootstrapPayload(email: string) {
  const now = Date.now();
  return {
    accessToken: `access-${Math.random().toString(36).slice(2)}`,
    refreshToken: `refresh-${Math.random().toString(36).slice(2)}`,
    expiresAt: new Date(now + 15 * 60_000).toISOString(),
    refreshExpiresAt: new Date(now + 24 * 60 * 60_000).toISOString(),
    organization: {
      id: "org_demo",
      name: "Bootstrap Demo",
      status: "active",
      timezone: "Europe/Moscow",
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString()
    },
    permissions: ["users.read"],
    user: {
      id: "usr_bootstrap",
      organizationId: "org_demo",
      email,
      fullName: "Bootstrap User",
      status: "active",
      roleCodes: ["organization_admin"],
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString()
    }
  };
}

async function readText(request: Parameters<typeof createServer>[0] extends (request: infer T, response: unknown) => unknown ? T : never) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function reservePort() {
  const server = createServer(() => undefined);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitForHealth(url: string, child: ReturnType<typeof spawn>, logs: string[]) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`web server exited early with code ${child.exitCode}\n${logs.join("")}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Ignore connection races while the child server boots.
    }
    await delay(100);
  }
  throw new Error(`web server did not become healthy\n${logs.join("")}`);
}
