import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { appendDiagnosticsLog, exportSupportLogs, redactSupportLogText } from "../main/desktop-log.mjs";
import { formatDiagnosticsSummary, runDesktopDiagnostics } from "../main/support-diagnostics.mjs";

test("desktop diagnostics combines connection, cache, update and logs status", async () => {
  const report = await runDesktopDiagnostics({
    serverUrl: "http://127.0.0.1:4200",
    checkConnection: async (serverUrl) => ({
      ok: true,
      serverUrl,
      contractVersion: "2026-05-14.stage-32"
    }),
    getOfflineStatus: async () => ({
      available: true,
      counts: {
        orders: 3
      }
    }),
    getUpdateStatus: () => ({
      state: "not_configured"
    }),
    desktop: {
      version: "0.1.0"
    },
    logsPath: "/tmp/liner31-crm-logs"
  });

  assert.equal(report.ok, true);
  assert.match(formatDiagnosticsSummary(report), /сервер доступен/);
  assert.match(formatDiagnosticsSummary(report), /офлайн-кэш есть/);
});

test("desktop support log export copies logs and writes manifest", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liner31-crm-support-"));
  const logsPath = join(dir, "logs");
  const exportTarget = join(dir, "export");
  const app = {
    getName: () => "Liner31 CRM",
    getVersion: () => "0.1.0",
    getPath: (name) => {
      assert.equal(name, "logs");
      return logsPath;
    }
  };

  try {
    await mkdir(logsPath, { recursive: true });
    await writeFile(
      join(logsPath, "main.log"),
      "hello Authorization: Bearer secret liner31_crm_web_session=sess_1\n",
      { encoding: "utf8", flag: "a" }
    );
    await appendDiagnosticsLog(app, { ok: true });
    const result = await exportSupportLogs(app, exportTarget);
    assert.equal(result.ok, true);
    assert.equal(result.fileCount, 2);
    assert.match(result.exportDir, /liner31-crm-support-logs/);
    const manifest = JSON.parse(await readFile(join(result.exportDir, "manifest.json"), "utf8"));
    assert.equal(manifest.appName, "Liner31 CRM");
    assert.equal(manifest.files.length, 2);
    const exportedLog = await readFile(join(result.exportDir, "main.log"), "utf8");
    assert.equal(exportedLog.includes("secret"), false);
    assert.equal(exportedLog.includes("sess_1"), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("desktop support log redaction removes common secret shapes", () => {
  const redacted = redactSupportLogText("password=abc token:xyz cookie test liner31_crm_web_session=sess_1");
  assert.equal(redacted.includes("abc"), false);
  assert.equal(redacted.includes("xyz"), false);
  assert.equal(redacted.includes("sess_1"), false);
});
