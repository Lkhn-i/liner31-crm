import test from "node:test";
import assert from "node:assert/strict";
import { buildHealthPayload, buildMetricsPayload, buildReadinessPayload } from "../src/health.ts";
import { loadConfig } from "../src/config.ts";

test("health payload exposes service identity", () => {
  const payload = buildHealthPayload(loadConfig({ CARGORUN_ENV: "test" }));
  assert.equal(payload.status, "ok");
  assert.equal(payload.service, "liner31-crm-api");
  assert.equal(payload.env, "test");
});

test("readiness reports configured dependencies", () => {
  const payload = buildReadinessPayload(loadConfig({
    DATABASE_URL: "postgres://example",
    REDIS_URL: "redis://example"
  }));
  assert.equal(payload.dependencies.database, "configured");
  assert.equal(payload.dependencies.redis, "configured");
  assert.equal(Array.isArray(payload.backups), true);
});

test("metrics payload is prometheus-compatible text", () => {
  assert.match(buildMetricsPayload(), /liner31_crm_api_info/);
  assert.match(buildMetricsPayload(), /liner31_crm_http_requests_total/);
  assert.match(buildMetricsPayload(), /liner31_crm_domain_entities/);
});
