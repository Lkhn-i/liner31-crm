import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildPublicApiContract, publicRoutesForClient } from "../src/api-contract.ts";
import { InMemorySessionStore } from "../src/browser-shell.ts";
import { resolveClientApiBase, resolveRuntimeProfile } from "../src/runtime-profile.ts";

test("client API base keeps local-dev fallback but requires explicit shared-server URL", () => {
  assert.equal(resolveRuntimeProfile({}), "local-dev");
  assert.equal(resolveClientApiBase({}, "local-dev"), "http://127.0.0.1:4100");
  assert.equal(resolveClientApiBase({
    CARGORUN_RUNTIME_PROFILE: "local-lan",
    CARGORUN_PUBLIC_BASE_URL: "http://192.168.1.10:4100/"
  }, "local-lan"), "http://192.168.1.10:4100");
  assert.throws(
    () => resolveClientApiBase({ CARGORUN_RUNTIME_PROFILE: "local-lan" }, "local-lan"),
    /CARGORUN_API_BASE or CARGORUN_PUBLIC_BASE_URL/
  );
});

test("public API contract publishes one API boundary for web, desktop and mobile", () => {
  const contract = buildPublicApiContract({
    runtimeProfile: "local-lan",
    publicBaseUrl: "http://192.168.1.10:4100"
  });
  const desktopRoutes = publicRoutesForClient("desktop");
  const mobileRoutes = publicRoutesForClient("mobile");

  assert.equal(contract.basePath, "/api/v1");
  assert.equal(contract.clients.desktop.storageRule.includes("localStorage"), true);
  assert.equal(contract.invariants.some((item) => item.includes("localStorage/sessionStorage")), true);
  assert.equal(contract.invariants.some((item) => item.includes("only through /api/v1")), true);
  assert.equal(desktopRoutes.some((route) => route.id === "auth.login"), true);
  assert.equal(desktopRoutes.some((route) => route.id === "me.devices.logout"), true);
  assert.equal(desktopRoutes.some((route) => route.id === "mobile.driver.login"), false);
  assert.equal(mobileRoutes.some((route) => route.id === "mobile.driver.login"), true);
  assert.equal(mobileRoutes.some((route) => route.id === "me.devices.logout"), true);
});

test("browser client bundles do not persist bearer or refresh tokens in Web Storage", () => {
  const files = [
    resolve("apps/web/public/app.js"),
    resolve("apps/mobile/public/app.js")
  ];
  const forbiddenStorageTokenPattern = /(?:localStorage|sessionStorage)\s*\.\s*(?:setItem|getItem)\s*\(\s*["'`][^"'`]*(?:accessToken|refreshToken|bearer|token)/i;

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, forbiddenStorageTokenPattern, file);
  }
});

test("browser shell sessions expire according to server refresh lifetime", () => {
  const store = new InMemorySessionStore<{ userId: string }>();
  const activeId = store.create({ userId: "usr_active" }, { expiresAt: "2999-01-01T00:00:00.000Z" });
  const expiredId = store.create({ userId: "usr_expired" }, { expiresAt: "2000-01-01T00:00:00.000Z" });

  assert.deepEqual(store.get(activeId), { userId: "usr_active" });
  assert.equal(store.get(expiredId), null);
});
