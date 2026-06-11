import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

test("P0 regression pack: API restart, backup restore and multi-client consistency", { timeout: 90_000 }, async () => {
  const result = await runNode(["tools/lan-scenario-check.ts"], {
    CARGORUN_KEEP_LAN_SCENARIO_DATA: "false"
  });

  assert.equal(result.code, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /lan scenario ok/);
});

function runNode(args: string[], env: Record<string, string>) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        ...env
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
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}
