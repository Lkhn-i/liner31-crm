import test from "node:test";
import assert from "node:assert/strict";
import { defaultBindHostForProfile, resolveRuntimeProfile } from "../src/runtime-profile.ts";

test("runtime profile defaults to local-dev", () => {
  assert.equal(resolveRuntimeProfile({}), "local-dev");
  assert.equal(defaultBindHostForProfile("local-dev"), "127.0.0.1");
});

test("runtime profile supports LAN and cloud aliases", () => {
  assert.equal(resolveRuntimeProfile({ CARGORUN_PROFILE: "lan" }), "local-lan");
  assert.equal(resolveRuntimeProfile({ CARGORUN_RUNTIME_PROFILE: "cloud" }), "production-cloud");
  assert.equal(resolveRuntimeProfile({ CARGORUN_ENV: "local-lan" }), "local-lan");
  assert.equal(defaultBindHostForProfile("local-lan"), "0.0.0.0");
});

test("runtime profile rejects unknown values", () => {
  assert.throws(() => resolveRuntimeProfile({ CARGORUN_RUNTIME_PROFILE: "office" }), /Unsupported/);
});
