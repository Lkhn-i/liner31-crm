import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import type { WorkerConfig } from "../src/config.ts";
import { runWorker } from "../src/worker.ts";

test("P0 regression pack: worker can stop and restart against the API poll surface", { timeout: 10_000 }, async (t) => {
  let claimCount = 0;
  const server = createServer((request, response) => {
    if (request.method === "POST" && request.url === "/internal/report-jobs/claim") {
      claimCount += 1;
      response.writeHead(204).end();
      return;
    }
    response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: { code: "NOT_FOUND" } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const config: WorkerConfig = {
    env: "test",
    serviceName: "worker-test",
    apiBase: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    reportsPollPath: "/internal/report-jobs/claim",
    reportRunPathTemplate: "/internal/report-jobs/{jobId}/execute",
    pollIntervalMs: 5,
    requestTimeoutMs: 500,
    internalToken: "test-internal-token"
  };

  await runBriefly(config, () => claimCount >= 1);
  await runBriefly(config, () => claimCount >= 2);

  assert.equal(claimCount >= 2, true);
});

async function runBriefly(config: WorkerConfig, ready: () => boolean) {
  const controller = new AbortController();
  const running = runWorker(config, controller.signal);
  const deadline = Date.now() + 2_000;

  while (!ready()) {
    if (Date.now() > deadline) {
      controller.abort();
      await running;
      throw new Error("worker did not poll the API before timeout");
    }
    await delay(10);
  }

  controller.abort();
  await running;
}
