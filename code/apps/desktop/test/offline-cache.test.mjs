import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  assertReadOnlyCachePath,
  buildOfflineCacheSnapshot,
  createCookieHeader,
  getOfflineCacheStatus,
  readOfflineCache,
  writeOfflineCache
} from "../main/offline-cache.mjs";

test("offline cache builds a read-only snapshot from allowlisted web shell endpoints", async () => {
  const requested = [];
  const fetchImpl = async (url, init) => {
    const pathname = new URL(url).pathname;
    requested.push({ method: init.method, pathname, cookie: init.headers.cookie });
    if (pathname === "/api/v1/me") {
      return jsonResponse({
        user: { id: "usr_1", email: "user@example.test", name: "User", roleIds: ["role_dispatcher"], accessToken: "hidden" },
        organization: { id: "org_1", name: "Demo", secret: "hidden" }
      });
    }
    if (pathname === "/api/v1/orders") {
      return jsonResponse({
        data: [
          { id: "ord_old", number: "1", updatedAt: "2026-05-10T10:00:00.000Z" },
          { id: "ord_new", number: "2", updatedAt: "2026-05-12T10:00:00.000Z" }
        ]
      });
    }
    if (pathname.startsWith("/api/v1/documents/orders/") && pathname.endsWith("/files")) {
      return jsonResponse({ data: [{ id: `file_${pathname.split("/").at(-2)}`, filename: "waybill.pdf" }] });
    }
    if (pathname.startsWith("/api/v1/documents/orders/")) {
      return jsonResponse({ data: [{ id: `doc_${pathname.split("/").at(-1)}`, type: "waybill" }] });
    }
    return jsonResponse({ data: [{ id: pathname.split("/").at(-1) }] });
  };

  const snapshot = await buildOfflineCacheSnapshot("http://127.0.0.1:4200", {
    fetchImpl,
    cookieHeader: "liner31_crm_web_session=sess_1",
    orderLimit: 1,
    now: () => "2026-05-14T10:00:00.000Z"
  });

  assert.equal(snapshot.user.accessToken, undefined);
  assert.equal(snapshot.organization.secret, undefined);
  assert.deepEqual(snapshot.recentOrders.map((order) => order.id), ["ord_new"]);
  assert.equal(snapshot.documentsByOrder.ord_new.length, 1);
  assert.equal(snapshot.documentFilesByOrder.ord_new.length, 1);
  assert.equal(snapshot.pendingMutations.length, 0);
  assert.equal(requested.every((request) => request.method === "GET"), true);
  assert.equal(requested.every((request) => request.cookie === "liner31_crm_web_session=sess_1"), true);
  assert.equal(requested.some((request) => request.pathname.includes("/content")), false);
});

test("offline cache path allowlist blocks commands, file contents and unknown API paths", () => {
  assertReadOnlyCachePath("/api/v1/orders");
  assertReadOnlyCachePath("/api/v1/master-data/vehicles");
  assertReadOnlyCachePath("/api/v1/documents/orders/ord_1");
  assertReadOnlyCachePath("/api/v1/documents/orders/ord_1/files");
  assert.throws(() => assertReadOnlyCachePath("/api/v1/orders/ord_1/status"), /allowlisted/);
  assert.throws(() => assertReadOnlyCachePath("/api/v1/files/file_1/content"), /allowlisted/);
  assert.throws(() => assertReadOnlyCachePath("/api/v1/support/workspace"), /allowlisted/);
});

test("offline cache persists snapshot and reports status counts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liner31-crm-offline-"));
  const file = join(dir, "offline-cache.json");
  try {
    await writeOfflineCache(file, {
      version: 1,
      serverUrl: "http://127.0.0.1:4200/orders",
      fetchedAt: "2026-05-14T10:00:00.000Z",
      user: { id: "usr_1", email: "user@example.test", name: "User" },
      organization: { id: "org_1", name: "Demo" },
      masterData: { vehicles: [{ id: "veh_1" }], drivers: [{ id: "drv_1" }] },
      recentOrders: [{ id: "ord_1" }],
      documentsByOrder: { ord_1: [{ id: "doc_1" }] },
      documentFilesByOrder: { ord_1: [{ id: "file_1" }] },
      pendingMutations: [{ id: "should_drop" }]
    });

    const raw = await readFile(file, "utf8");
    assert.equal(raw.includes("should_drop"), false);
    const snapshot = await readOfflineCache(file);
    assert.equal(snapshot.serverUrl, "http://127.0.0.1:4200");
    assert.deepEqual(snapshot.pendingMutations, []);

    const status = await getOfflineCacheStatus(file);
    assert.equal(status.available, true);
    assert.equal(status.counts.vehicles, 1);
    assert.equal(status.counts.drivers, 1);
    assert.equal(status.counts.orders, 1);
    assert.equal(status.counts.documents, 1);
    assert.equal(status.counts.files, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("offline cache creates cookie header without exposing token storage", () => {
  assert.equal(
    createCookieHeader([
      { name: "liner31_crm_web_session", value: "sess_1" },
      { name: "", value: "ignored" }
    ]),
    "liner31_crm_web_session=sess_1"
  );
});

test("offline renderer is view-only and has no edit controls", async () => {
  const [html, js] = await Promise.all([
    readFile(new URL("../renderer/offline.html", import.meta.url), "utf8"),
    readFile(new URL("../renderer/offline.js", import.meta.url), "utf8")
  ]);
  assert.equal(/<form\b/i.test(html), false);
  assert.equal(/<input\b|<textarea\b|contenteditable=/i.test(html), false);
  assert.equal(/method:\s*["'`](POST|PUT|PATCH|DELETE)["'`]/i.test(js), false);
  assert.equal(/fetch\(/i.test(js), false);
  assert.equal(js.includes("getOfflineCache"), true);
});

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
  });
}
