import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { checkServerAvailability } from "../main/server-connection.mjs";

test("P0 regression pack: desktop degrades cleanly when the server is unavailable", async () => {
  const result = await checkServerAvailability("http://127.0.0.1:4200", {
    timeoutMs: 10,
    fetchImpl: async () => {
      throw new Error("ECONNREFUSED");
    }
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "SERVER_NOT_FOUND");
  assert.match(result.message, /ECONNREFUSED/);
});

test("P0 regression pack: web shell returns API_PROXY_FAILED when upstream API is unavailable", { timeout: 20_000 }, async (t) => {
  const port = await reservePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["apps/web/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CARGORUN_WEB_PORT: String(port),
      CARGORUN_WEB_BIND_HOST: "127.0.0.1",
      CARGORUN_API_BASE: "http://127.0.0.1:9",
      CARGORUN_RUNTIME_PROFILE: "local-dev"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  t.after(() => {
    child.kill("SIGTERM");
  });

  await waitForHealth(base, () => `${stdout}\n${stderr}`);
  const response = await fetch(`${base}/api/v1/client/contract`);
  const payload = await response.json();

  assert.equal(response.status, 502);
  assert.equal(payload.error.code, "API_PROXY_FAILED");
});

async function reservePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForHealth(base, diagnostics) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return;
    } catch {
      await delay(100);
      continue;
    }
    await delay(100);
  }
  throw new Error(`web shell did not become healthy:\n${diagnostics()}`);
}
