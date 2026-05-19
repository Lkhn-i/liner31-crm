import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

test("company suggestions are available without authorization for known registry queries", async (t) => {
  const base = await startApiServer(t);

  for (const [query, expected] of [
    ["газпром", { name: "Газпром", inn: "7736050003" }],
    ["сбер", { name: "Сбер", inn: "7707083893" }],
    ["7707083893", { name: "Сбер", inn: "7707083893" }],
    ["яндекс", { name: "Яндекс", inn: "7736207543" }],
    ["деловые линии", { name: "Деловые Линии", inn: "7826156685" }]
  ] as const) {
    const response = await httpJson(base, `/api/v1/company-suggestions?query=${encodeURIComponent(query)}`);
    assert.equal(response.status, 200);
    assert.equal(Array.isArray(response.data.data), true);
    assert.equal(response.data.data[0]?.name, expected.name);
    assert.equal(response.data.data[0]?.inn, expected.inn);
    assert.equal(response.data.data[0]?.legalName.length > 0, true);
    assert.equal(response.data.data[0]?.ogrn.length > 0, true);
    assert.equal(response.data.data[0]?.legalAddress.length > 0, true);
    assert.equal(response.data.data[0]?.status, "active");
  }
});

test("company suggestions return an unverified custom fallback when there is no catalog match", async (t) => {
  const base = await startApiServer(t);
  const response = await httpJson(base, "/api/v1/company-suggestions?query=%D0%9E%D0%9E%D0%9E%20%D0%A0%D0%BE%D0%BC%D0%B0%D1%88%D0%BA%D0%B0%2077");

  assert.equal(response.status, 200);
  assert.deepEqual(response.data.data, [{
    name: "ООО Ромашка 77",
    legalName: "ООО Ромашка 77",
    inn: "77",
    kpp: "",
    ogrn: "",
    legalAddress: "",
    status: "unverified"
  }]);
});

test("organization signup stores requisites and keeps legacy minimal payload working", async (t) => {
  const base = await startApiServer(t);
  const suffix = Date.now().toString(36);

  const signup = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Сбер",
      legalName: "Публичное акционерное общество \"Сбербанк России\"",
      inn: "7707083893",
      kpp: "773601001",
      ogrn: "1027700132195",
      legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
      ownerPosition: "Генеральный директор",
      adminEmail: `signup-full-${suffix}@example.test`,
      adminFullName: "Full Signup",
      adminPassword: "signup-password-123"
    }
  });

  assert.equal(signup.status, 201);
  assert.equal(signup.data.organization.name, "Сбер");
  assert.equal(signup.data.organization.legalName, "Публичное акционерное общество \"Сбербанк России\"");
  assert.equal(signup.data.organization.inn, "7707083893");
  assert.equal(signup.data.organization.kpp, "773601001");
  assert.equal(signup.data.organization.ogrn, "1027700132195");
  assert.equal(signup.data.organization.legalAddress, "117312, г. Москва, ул. Вавилова, д. 19");
  assert.equal(signup.data.organization.ownerPosition, "Генеральный директор");

  const legacy = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Legacy Minimal Org",
      adminEmail: `signup-legacy-${suffix}@example.test`,
      adminFullName: "Legacy Signup",
      adminPassword: "legacy-password-123"
    }
  });

  assert.equal(legacy.status, 201);
  assert.equal(legacy.data.organization.name, "Legacy Minimal Org");
  assert.equal(legacy.data.organization.legalName, "Legacy Minimal Org");
  assert.equal("inn" in legacy.data.organization, false);
  assert.equal("legalAddress" in legacy.data.organization, false);
  assert.equal("ownerPosition" in legacy.data.organization, false);
});

async function startApiServer(t: { after: (callback: () => Promise<void>) => void }) {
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
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function httpJson(
  base: string,
  path: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
  } = {}
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: options.body ? { "content-type": "application/json; charset=utf-8" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  return {
    status: response.status,
    data: text ? JSON.parse(text) : null
  };
}
