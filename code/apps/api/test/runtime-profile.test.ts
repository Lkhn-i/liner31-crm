import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { loadConfig } from "../src/config.ts";
import { isAllowedHost, resolveCorsOrigin, routeRequest } from "../src/routes.ts";

test("local-dev profile stays loopback and allows local web and mobile origins", () => {
  const config = loadConfig({});
  assert.equal(config.runtimeProfile, "local-dev");
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.publicBaseUrl, "http://localhost:4100");
  assert.equal(config.allowedOrigins.includes("http://localhost:4200"), true);
  assert.equal(config.allowedOrigins.includes("http://127.0.0.1:4300"), true);
  assert.equal(config.allowedOrigins.includes("http://localhost:4400"), true);
  assert.equal(resolveCorsOrigin(config, "http://127.0.0.1:4200"), "http://127.0.0.1:4200");
});

test("local-dev rejects accidental non-loopback bind host", () => {
  assert.throws(
    () => loadConfig({ CARGORUN_BIND_HOST: "0.0.0.0" }),
    /Non-loopback CARGORUN_BIND_HOST/
  );
});

test("local-lan requires explicit public base url and allowed origins", () => {
  assert.throws(
    () => loadConfig({ CARGORUN_RUNTIME_PROFILE: "local-lan" }),
    /CARGORUN_PUBLIC_BASE_URL is required/
  );
  assert.throws(
    () => loadConfig({
      CARGORUN_RUNTIME_PROFILE: "local-lan",
      CARGORUN_PUBLIC_BASE_URL: "http://192.168.1.10:4100"
    }),
    /CARGORUN_ALLOWED_ORIGINS/
  );
});

test("local-lan profile exposes LAN bind host and strict origins", () => {
  const config = loadConfig({
    CARGORUN_RUNTIME_PROFILE: "local-lan",
    CARGORUN_PUBLIC_BASE_URL: "http://192.168.1.10:4100",
    CARGORUN_ALLOWED_ORIGINS: "http://192.168.1.10:4200,http://192.168.1.10:4300",
    CARGORUN_ALLOWED_HOSTS: "192.168.1.10,liner31.local"
  });

  assert.equal(config.host, "0.0.0.0");
  assert.equal(config.publicBaseUrl, "http://192.168.1.10:4100");
  assert.deepEqual(config.allowedOrigins, ["http://192.168.1.10:4200", "http://192.168.1.10:4300"]);
  assert.equal(resolveCorsOrigin(config, "http://192.168.1.10:4200"), "http://192.168.1.10:4200");
  assert.equal(resolveCorsOrigin(config, "http://evil.example"), undefined);
  assert.equal(isAllowedHost(config, "192.168.1.10:4100"), true);
  assert.equal(isAllowedHost(config, "liner31.local:4100"), true);
  assert.equal(isAllowedHost(config, "evil.example"), false);
});

test("production-cloud requires https public base and origins", () => {
  assert.throws(
    () => loadConfig({
      CARGORUN_RUNTIME_PROFILE: "production-cloud",
      CARGORUN_PUBLIC_BASE_URL: "http://cargo.example",
      CARGORUN_ALLOWED_ORIGINS: "https://cargo.example"
    }),
    /must use https/
  );

  assert.throws(
    () => loadConfig({
      CARGORUN_RUNTIME_PROFILE: "production-cloud",
      CARGORUN_PUBLIC_BASE_URL: "https://api.cargo.example",
      CARGORUN_ALLOWED_ORIGINS: "http://cargo.example"
    }),
    /origins must use https/
  );

  const config = loadConfig({
    CARGORUN_RUNTIME_PROFILE: "production-cloud",
    CARGORUN_PUBLIC_BASE_URL: "https://api.cargo.example",
    CARGORUN_ALLOWED_ORIGINS: "https://cargo.example"
  });
  assert.equal(config.host, "0.0.0.0");
  assert.deepEqual(config.allowedOrigins, ["https://cargo.example"]);
});

test("CORS preflight allows configured LAN origin and denies fallback for unknown origin", async (t) => {
  const config = loadConfig({
    CARGORUN_RUNTIME_PROFILE: "local-lan",
    CARGORUN_PUBLIC_BASE_URL: "http://127.0.0.1:4100",
    CARGORUN_ALLOWED_ORIGINS: "http://127.0.0.1:4200",
    CARGORUN_ALLOWED_HOSTS: "127.0.0.1"
  });
  const server = createServer((request, response) => {
    routeRequest(config, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const allowed = await fetch(`${base}/api/v1/version`, {
    method: "OPTIONS",
    headers: { origin: "http://127.0.0.1:4200" }
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://127.0.0.1:4200");

  const denied = await fetch(`${base}/api/v1/version`, {
    method: "OPTIONS",
    headers: { origin: "http://evil.example" }
  });
  assert.equal(denied.status, 204);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});
