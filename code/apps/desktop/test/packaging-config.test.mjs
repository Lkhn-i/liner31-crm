import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("desktop packaging includes bundled runtime sources and web public assets", () => {
  const extraResources = packageJson.build?.extraResources;
  assert.ok(Array.isArray(extraResources));
  assert.deepEqual(
    extraResources.map((entry) => entry.to),
    [
      "runtime/package.json",
      "runtime/apps/api/src",
      "runtime/apps/web/server.ts",
      "runtime/apps/web/public",
      "runtime/packages/shared/src"
    ]
  );
});
