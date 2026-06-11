import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

type HttpResult<T = any> = {
  data: T;
  headers: Headers;
  status: number;
};

type Session = {
  accessToken: string;
  permissions: string[];
  user: {
    email: string;
    fullName: string;
    id: string;
    roleCodes: string[];
  };
};

test("manager role keeps crm workspace access but receives 403 on admin-platform routes", async (t) => {
  const { base } = await startApi(t);
  const manager = await createUserSession(base, {
    emailPrefix: "role-workspace-manager",
    fullName: "Role Workspace Manager",
    roleCodes: ["manager"]
  });

  assert.deepEqual(manager.user.roleCodes, ["manager"]);
  assert.equal(manager.permissions.includes("crm.read"), true);
  assert.equal(manager.permissions.includes("crm.manage"), true);
  assert.equal(manager.permissions.includes("crm.reports"), true);
  assert.equal(manager.permissions.some((permission) => permission.startsWith("admin_platform.")), false);

  const crmWorkspace = await httpRequest(base, "/api/v1/commercial-office/workspace", {
    token: manager.accessToken
  });
  assert.equal(typeof crmWorkspace.data.metrics.cards, "number");
  assert.equal(Array.isArray(crmWorkspace.data.requests), true);
  assert.equal(Array.isArray(crmWorkspace.data.claims), true);
  assert.equal(crmWorkspace.data.reports.byMargin.groupBy, "margin");
  assert.equal(crmWorkspace.data.reports.byMargin.type, "commercial");

  const adminPlatformDenied = await httpRequest(base, "/api/v1/admin-platform/workspace", {
    token: manager.accessToken,
    expectedStatus: 403
  });
  assert.equal(adminPlatformDenied.data.error.code, "FORBIDDEN");
});

async function startApi(t: TestContext) {
  const server = createServer((request, response) => {
    routeRequest({
      allowedHosts: ["127.0.0.1", "localhost"],
      allowedOrigins: ["http://localhost:4200"],
      env: "test",
      host: "127.0.0.1",
      metricsEnabled: false,
      port: 0,
      publicBaseUrl: "http://127.0.0.1:4100",
      runtimeProfile: "local-dev",
      serviceName: "api-test",
      webOrigin: "http://localhost:4200"
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({
        error: {
          code: "TEST_ERROR",
          message: error instanceof Error ? error.message : String(error)
        }
      }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  };
}

async function createUserSession(base: string, options: {
  emailPrefix: string;
  fullName: string;
  roleCodes: string[];
}) {
  const admin = await httpRequest<Session>(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: "admin@demo.local",
      password: "demo-admin-123"
    }
  });
  const suffix = unique(options.emailPrefix);
  const email = `${options.emailPrefix}.${suffix}@demo.local`;
  const password = `pw-${suffix}-123`;

  await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      email,
      fullName: options.fullName,
      password,
      roleCodes: options.roleCodes
    }
  });

  const login = await httpRequest<Session>(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email,
      password
    }
  });
  return login.data;
}

async function httpRequest<T = any>(base: string, path: string, options: {
  body?: Record<string, unknown>;
  expectedStatus?: number;
  method?: string;
  token?: string;
} = {}): Promise<HttpResult<T>> {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json();
  assert.equal(response.status, options.expectedStatus ?? 200);
  return {
    data,
    headers: response.headers,
    status: response.status
  };
}

function unique(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
