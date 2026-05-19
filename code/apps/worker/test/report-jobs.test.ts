import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig, resolveReportRunPath } from "../src/config.ts";
import { extractReportJobId } from "../src/report-jobs.ts";

test("worker config applies local defaults", () => {
  const config = loadConfig({});

  assert.equal(config.apiBase, "http://localhost:4100");
  assert.equal(config.reportsPollPath, "/internal/report-jobs/claim");
  assert.equal(config.reportRunPathTemplate, "/internal/report-jobs/{jobId}/execute");
  assert.equal(config.pollIntervalMs, 3000);
  assert.equal(config.requestTimeoutMs, 10000);
});

test("run path template injects encoded job id", () => {
  assert.equal(
    resolveReportRunPath("/internal/report-jobs/{jobId}/execute", "rjob/123"),
    "/internal/report-jobs/rjob%2F123/execute"
  );
});

test("poll response accepts conservative job id shapes", () => {
  assert.equal(extractReportJobId({ jobId: "rjob_1" }), "rjob_1");
  assert.equal(extractReportJobId({ id: "rjob_2" }), "rjob_2");
  assert.equal(extractReportJobId({ job: { id: "rjob_3" } }), "rjob_3");
  assert.equal(extractReportJobId({ data: { id: "rjob_4" } }), "rjob_4");
  assert.equal(extractReportJobId({ data: { job: { id: "rjob_5" } } }), "rjob_5");
  assert.equal(extractReportJobId({ queued: true }), null);
});
