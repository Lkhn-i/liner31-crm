import test from "node:test";
import assert from "node:assert/strict";
import { createAutoUpdateService, resolveUpdateConfig } from "../main/auto-update.mjs";

test("desktop update config is disabled unless update feed URL is explicit", () => {
  assert.deepEqual(resolveUpdateConfig({}), {
    updateFeedUrl: null,
    autoCheck: false,
    allowPrerelease: false
  });
  assert.deepEqual(resolveUpdateConfig({
    CARGORUN_DESKTOP_UPDATE_URL: "http://192.168.1.10/releases",
    CARGORUN_DESKTOP_AUTO_UPDATE: "true",
    CARGORUN_DESKTOP_ALLOW_PRERELEASE: "1"
  }), {
    updateFeedUrl: "http://192.168.1.10/releases/",
    autoCheck: true,
    allowPrerelease: true
  });
  assert.throws(
    () => resolveUpdateConfig({ CARGORUN_DESKTOP_UPDATE_URL: "file:///tmp/releases" }),
    /http or https/
  );
});

test("desktop update service reports not configured and unsupported states", async () => {
  const disabled = createAutoUpdateService({
    env: {},
    platform: "win32"
  });
  assert.equal((await disabled.checkForUpdates()).state, "not_configured");

  const unsupported = createAutoUpdateService({
    env: { CARGORUN_DESKTOP_UPDATE_URL: "https://updates.example.test/desktop/" },
    platform: "linux"
  });
  assert.equal((await unsupported.checkForUpdates()).state, "unsupported");
});

test("desktop update service checks configured Windows and macOS feeds through injected updater", async () => {
  let checked = false;
  const windowsService = createAutoUpdateService({
    env: { CARGORUN_DESKTOP_UPDATE_URL: "https://updates.example.test/desktop/" },
    platform: "win32",
    updaterFactory: async () => ({
      on: () => {},
      checkForUpdates: async () => {
        checked = true;
        return {
          updateInfo: {
            version: "0.1.1"
          }
        };
      }
    })
  });

  const status = await windowsService.checkForUpdates();
  assert.equal(checked, true);
  assert.equal(status.state, "available");
  assert.equal(status.updateInfo.version, "0.1.1");

  const macService = createAutoUpdateService({
    env: { CARGORUN_DESKTOP_UPDATE_URL: "https://updates.example.test/desktop/" },
    platform: "darwin",
    updaterFactory: async () => ({
      on: () => {},
      checkForUpdates: async () => ({ updateInfo: null })
    })
  });

  assert.equal((await macService.checkForUpdates()).state, "not_available");
});
