import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bootstrapSource = await readFile(new URL("../main/bootstrap.cjs", import.meta.url), "utf8");

test("desktop uses a CommonJS bootstrap before importing the ESM main module", () => {
  assert.match(bootstrapSource, /import\(pathToFileURL\(join\(__dirname,\s*"main\.mjs"\)\)\.href\)/);
  assert.match(bootstrapSource, /bootstrap\.log/);
  assert.match(bootstrapSource, /unhandledRejection/);
  assert.match(bootstrapSource, /uncaughtException/);
});
