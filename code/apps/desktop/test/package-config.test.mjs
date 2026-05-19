import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const packageJson = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8")
);

test("desktop package exposes explicit Windows and macOS distribution scripts", () => {
  assert.match(packageJson.scripts["dist:win"], /--win nsis --x64/);
  assert.match(packageJson.scripts["dist:mac"], /--mac dmg zip --universal/);
});

test("desktop package builds installable Windows and macOS artifacts", () => {
  assert.equal(packageJson.name, "@liner31/crm-desktop");
  assert.equal(packageJson.main, "main/bootstrap.cjs");
  assert.equal(packageJson.productName, "Liner31 CRM");
  assert.equal(packageJson.build.appId, "ru.liner31.crm");
  assert.equal(packageJson.build.productName, "Liner31 CRM");
  assert.deepEqual(packageJson.build.win.target, [
    {
      target: "nsis",
      arch: ["x64"]
    }
  ]);
  assert.deepEqual(packageJson.build.mac.target, [
    {
      target: "dmg",
      arch: ["universal"]
    },
    {
      target: "zip",
      arch: ["universal"]
    }
  ]);
  assert.equal(packageJson.build.mac.icon, "build/icon.icns");
  assert.equal(packageJson.build.mac.identity, "-");
});
