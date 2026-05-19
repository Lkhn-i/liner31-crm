import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { revealWindowIfNeeded } from "../main/window-lifecycle.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

test("desktop main window starts visible for Finder and DMG launches", async () => {
  const source = await readFile(join(__dirname, "../main/main.mjs"), "utf8");
  assert.match(source, /show:\s*true/);
});

test("desktop main window is revealed even when ready-to-show does not fire", () => {
  const calls = [];
  const window = {
    isDestroyed: () => false,
    isVisible: () => false,
    show: () => calls.push("show"),
    focus: () => calls.push("focus")
  };
  const logger = {
    info: (...args) => calls.push(args)
  };

  assert.equal(revealWindowIfNeeded(window, logger, "did-finish-load"), true);
  assert.equal(calls[0], "show");
  assert.equal(calls[1], "focus");
  assert.deepEqual(calls[2], [
    "Desktop main window shown",
    { reason: "did-finish-load" }
  ]);
});

test("desktop main window reveal is idempotent for visible or destroyed windows", () => {
  assert.equal(revealWindowIfNeeded({ isDestroyed: () => true }, null, "timeout"), false);
  assert.equal(
    revealWindowIfNeeded({
      isDestroyed: () => false,
      isVisible: () => true,
      show: () => assert.fail("visible window should not be shown again")
    }, null, "timeout"),
    false
  );
});
