import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  checkServerAvailability,
  normalizeServerUrl,
  readDesktopSettings,
  resolveInitialDesktopWebUrl,
  writeDesktopSettings
} from "../main/server-connection.mjs";

test("desktop server URL normalizer accepts LAN host shorthand and strips path credentials", () => {
  assert.equal(normalizeServerUrl("192.168.1.10:4200/some/path?x=1"), "http://192.168.1.10:4200");
  assert.equal(normalizeServerUrl("https://user:pass@cargo.local:4200/app"), "https://cargo.local:4200");
  assert.throws(() => normalizeServerUrl("file:///tmp/app"), /http or https/);
});

test("desktop initial web URL prefers desktop web URL over web origin", () => {
  assert.equal(
    resolveInitialDesktopWebUrl({
      CARGORUN_DESKTOP_WEB_URL: "http://192.168.1.10:4200",
      CARGORUN_WEB_ORIGIN: "http://127.0.0.1:4200"
    }),
    "http://192.168.1.10:4200"
  );
});

test("desktop settings persist only normalized server URL metadata", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liner31-crm-desktop-"));
  const file = join(dir, "desktop-settings.json");
  try {
    const written = await writeDesktopSettings(file, {
      serverUrl: "http://192.168.1.10:4200/shell"
    });
    assert.equal(written.serverUrl, "http://192.168.1.10:4200");
    const raw = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(Object.keys(raw).sort(), ["serverUrl", "updatedAt"]);
    assert.equal(raw.serverUrl, "http://192.168.1.10:4200");
    assert.deepEqual(await readDesktopSettings(file), {
      serverUrl: "http://192.168.1.10:4200"
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("desktop availability check validates health, API contract and web shell", async () => {
  const fetchImpl = async (url) => {
    const pathname = new URL(url).pathname;
    if (pathname === "/health") {
      return jsonResponse({ status: "ok" });
    }
    if (pathname === "/api/v1/client/contract") {
      return jsonResponse({
        contractVersion: "2026-05-14.stage-32",
        stage: "stage_36_fns_registry_desktop_packaging",
        routes: [{ id: "orders.list" }]
      });
    }
    return htmlResponse("<!doctype html><html></html>");
  };

  const result = await checkServerAvailability("http://127.0.0.1:4200", { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.serverUrl, "http://127.0.0.1:4200");
  assert.equal(result.routeCount, 1);
});

test("desktop availability check rejects API-only address without web shell", async () => {
  const fetchImpl = async (url) => {
    const pathname = new URL(url).pathname;
    if (pathname === "/health") {
      return jsonResponse({ status: "ok" });
    }
    if (pathname === "/api/v1/client/contract") {
      return jsonResponse({
        contractVersion: "2026-05-14.stage-32",
        routes: [{ id: "orders.list" }]
      });
    }
    return jsonResponse({ service: "api" });
  };

  const result = await checkServerAvailability("http://127.0.0.1:4100", { fetchImpl });
  assert.equal(result.ok, false);
  assert.equal(result.code, "WEB_UI_NOT_FOUND");
});

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
  });
}

function htmlResponse(payload) {
  return new Response(payload, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8"
    }
  });
}
