import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import {
  createLocalRuntimeManager,
  resolveLocalRuntimeDataDir,
  resolveLocalRuntimeEnvPath,
  resolveLocalRuntimeLayout,
  shouldAutostartLocalRuntime
} from "../main/local-runtime.mjs";

test("desktop local runtime autostart is the default desktop behavior", () => {
  assert.equal(shouldAutostartLocalRuntime("http://127.0.0.1:4200"), true);
  assert.equal(shouldAutostartLocalRuntime("http://192.168.1.10:4200"), true);
  assert.equal(
    shouldAutostartLocalRuntime("http://127.0.0.1:4200", {
      CARGORUN_DESKTOP_AUTOSTART_LOCAL: "false"
    }),
    false
  );
  assert.equal(
    shouldAutostartLocalRuntime("http://192.168.1.10:4200", {
      CARGORUN_DESKTOP_AUTOSTART_LOCAL: "true"
    }),
    true
  );
});

test("desktop local runtime layout resolves bundled resources when packaged", () => {
  assert.deepEqual(
    resolveLocalRuntimeLayout({
      isPackaged: true,
      resourcesPath: "/Applications/Liner31 CRM.app/Contents/Resources"
    }),
    {
      runtimeRoot: "/Applications/Liner31 CRM.app/Contents/Resources/runtime",
      apiEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/api/src/index.ts",
      webEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/web/server.ts"
    }
  );
});

test("desktop local runtime data dir and env file stay outside bundled runtime resources", () => {
  const app = {
    getPath(name) {
      assert.equal(name, "userData");
      return "/Users/demo/Library/Application Support/liner31-crm";
    }
  };
  const firstLayout = resolveLocalRuntimeLayout({
    isPackaged: true,
    resourcesPath: "/Applications/Liner31 CRM.app/Contents/Resources"
  });
  const nextLayout = resolveLocalRuntimeLayout({
    isPackaged: true,
    resourcesPath: "/Applications/Liner31 CRM 2.app/Contents/Resources"
  });
  const dataDir = resolveLocalRuntimeDataDir(app);
  const envPath = resolveLocalRuntimeEnvPath(app);

  assert.equal(dataDir, "/Users/demo/Library/Application Support/liner31-crm/runtime-data");
  assert.equal(envPath, "/Users/demo/Library/Application Support/liner31-crm/runtime.env");
  assert.notEqual(firstLayout.runtimeRoot, nextLayout.runtimeRoot);
  assert.equal(resolveLocalRuntimeDataDir(app), dataDir);
  assert.equal(resolveLocalRuntimeEnvPath(app), envPath);
  assert.equal(isNestedPath(firstLayout.runtimeRoot, dataDir), false);
  assert.equal(isNestedPath(nextLayout.runtimeRoot, dataDir), false);
  assert.equal(isNestedPath(firstLayout.runtimeRoot, envPath), false);
  assert.equal(isNestedPath(nextLayout.runtimeRoot, envPath), false);
});

test("desktop local runtime manager spawns bundled api/web processes with runtime resources", async () => {
  const spawned = [];
  let availabilityChecks = 0;
  const logger = {
    info: () => {},
    warn: () => {}
  };

  const spawnProcess = (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.exitCode = null;
    child.kill = () => {
      child.exitCode = 0;
      queueMicrotask(() => child.emit("exit", 0, null));
      return true;
    };
    spawned.push({ command, args, options, child });
    return child;
  };

  const manager = createLocalRuntimeManager({
    app: {
      isPackaged: true,
      getPath(name) {
        assert.equal(name, "userData");
        return "/tmp/liner31-crm-user-data";
      }
    },
    env: {},
    logger,
    spawnProcess,
    reservePort: async (preferredPort) => preferredPort || 45123,
    checkServer: async (serverUrl) => {
      availabilityChecks += 1;
      if (availabilityChecks === 1) {
        return {
          ok: false,
          serverUrl,
          message: "not running"
        };
      }
      return {
        ok: true,
        serverUrl
      };
    },
    processExecPath: "/Applications/Liner31 CRM.app/Contents/MacOS/Liner31 CRM",
    runtimeLayout: {
      runtimeRoot: "/Applications/Liner31 CRM.app/Contents/Resources/runtime",
      apiEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/api/src/index.ts",
      webEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/web/server.ts"
    }
  });

  const result = await manager.ensureRunning("http://127.0.0.1:4200");
  assert.deepEqual(result, {
    serverUrl: "http://127.0.0.1:4200",
    apiBase: "http://127.0.0.1:4100",
    owned: true
  });
  assert.equal(manager.getServerUrl(), "http://127.0.0.1:4200");
  assert.equal(spawned.length, 2);
  assert.deepEqual(spawned.map((item) => item.command), [
    "/Applications/Liner31 CRM.app/Contents/MacOS/Liner31 CRM",
    "/Applications/Liner31 CRM.app/Contents/MacOS/Liner31 CRM"
  ]);
  assert.deepEqual(spawned.map((item) => item.args[0]), [
    "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/api/src/index.ts",
    "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/web/server.ts"
  ]);
  assert.equal(spawned.every((item) => item.options.cwd === "/Applications/Liner31 CRM.app/Contents/Resources/runtime"), true);
  assert.equal(spawned.every((item) => item.options.env.ELECTRON_RUN_AS_NODE === "1"), true);
  assert.equal(spawned[0].options.env.CARGORUN_DATA_DIR, "/tmp/liner31-crm-user-data/runtime-data");
  assert.equal(spawned[0].options.env.CARGORUN_PUBLIC_BASE_URL, "http://127.0.0.1:4100");
  assert.equal(spawned[0].options.env.CARGORUN_CORE_STORE_MODE, "file");
  assert.equal(spawned[0].options.env.CARGORUN_MASTER_DATA_STORE_MODE, "file");
  assert.equal(spawned[0].options.env.CARGORUN_TMS_STORE_MODE, "file");
  assert.equal(spawned[0].options.env.CARGORUN_RUNTIME_SNAPSHOT_MODE, "file");
  assert.equal(spawned[0].options.env.CARGORUN_REPORT_JOBS_MODE, "in_process");
  assert.equal(spawned[0].options.env.CARGORUN_REPORT_JOBS_STORE, "file");
  assert.equal(spawned[0].options.env.CARGORUN_DOCUMENT_STORAGE_MODE, "local");
  assert.equal(spawned[0].options.env.CARGORUN_OBJECT_STORAGE_MODE, "file");
  assert.equal(spawned[1].options.env.CARGORUN_API_BASE, "http://127.0.0.1:4100");

  await manager.stop();
  assert.equal(spawned.every((item) => item.child.exitCode === 0), true);
});

test("desktop local runtime manager loads runtime.env keys without overriding manager-owned values", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "liner31-crm-local-runtime-"));
  const spawned = [];
  let availabilityChecks = 0;
  let manager = null;

  await writeFile(
    join(userDataDir, "runtime.env"),
    [
      "# desktop-only secrets",
      'CARGORUN_YANDEX_MAPS_BROWSER_KEY="runtime-yandex-key"',
      "CARGORUN_FNS_API_KEY=runtime-fns-key # trailing comment stays outside the value",
      "CARGORUN_API_PORT=9998",
      "CARGORUN_WEB_PORT=9999",
      "CARGORUN_DATA_DIR=/tmp/should-not-win",
      "CARGORUN_RUNTIME_PROFILE=production-cloud",
      "CARGORUN_API_BASE=http://127.0.0.1:9998",
      "CARGORUN_PUBLIC_BASE_URL=http://127.0.0.1:9998",
      "CARGORUN_WEB_ORIGIN=http://127.0.0.1:9999"
    ].join("\n")
  );

  try {
    manager = createLocalRuntimeManager({
      app: {
        isPackaged: true,
        getPath(name) {
          assert.equal(name, "userData");
          return userDataDir;
        }
      },
      env: {
        CARGORUN_YANDEX_MAPS_BROWSER_KEY: "shell-yandex-key",
        CARGORUN_FNS_API_KEY: "shell-fns-key"
      },
      logger: {
        info: () => {},
        warn: () => {}
      },
      spawnProcess: (command, args, options) => {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.exitCode = null;
        child.kill = () => {
          child.exitCode = 0;
          queueMicrotask(() => child.emit("exit", 0, null));
          return true;
        };
        spawned.push({ command, args, options, child });
        return child;
      },
      reservePort: async (preferredPort) => preferredPort || 45123,
      checkServer: async (serverUrl) => {
        availabilityChecks += 1;
        if (availabilityChecks === 1) {
          return {
            ok: false,
            serverUrl,
            message: "not running"
          };
        }
        return {
          ok: true,
          serverUrl
        };
      },
      processExecPath: "/Applications/Liner31 CRM.app/Contents/MacOS/Liner31 CRM",
      runtimeLayout: {
        runtimeRoot: "/Applications/Liner31 CRM.app/Contents/Resources/runtime",
        apiEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/api/src/index.ts",
        webEntry: "/Applications/Liner31 CRM.app/Contents/Resources/runtime/apps/web/server.ts"
      }
    });

    const result = await manager.ensureRunning("http://127.0.0.1:4200");
    assert.deepEqual(result, {
      serverUrl: "http://127.0.0.1:4200",
      apiBase: "http://127.0.0.1:4100",
      owned: true
    });
    assert.equal(spawned.length, 2);

    for (const item of spawned) {
      assert.equal(item.options.env.CARGORUN_YANDEX_MAPS_BROWSER_KEY, "runtime-yandex-key");
      assert.equal(item.options.env.CARGORUN_FNS_API_KEY, "runtime-fns-key");
      assert.equal(item.options.env.CARGORUN_RUNTIME_PROFILE, "local-dev");
      assert.equal(item.options.env.CARGORUN_DATA_DIR, `${userDataDir}/runtime-data`);
      assert.equal(item.options.env.CARGORUN_API_PORT, "4100");
      assert.equal(item.options.env.CARGORUN_WEB_PORT, "4200");
      assert.equal(item.options.env.CARGORUN_API_BASE, "http://127.0.0.1:4100");
      assert.equal(item.options.env.CARGORUN_PUBLIC_BASE_URL, "http://127.0.0.1:4100");
      assert.equal(item.options.env.CARGORUN_WEB_ORIGIN, "http://127.0.0.1:4200");
    }
  } finally {
    await manager?.stop();
    await rm(userDataDir, { recursive: true, force: true });
  }
});

function isNestedPath(parent, child) {
  const path = relative(parent, child);
  return path === "" || (!path.startsWith("..") && !path.startsWith("/"));
}

test("desktop local runtime manager reuses a healthy loopback shell instead of spawning duplicates", async () => {
  const manager = createLocalRuntimeManager({
    app: {
      isPackaged: false,
      getPath: () => "/tmp/liner31-crm-user-data"
    },
    env: {},
    logger: {
      info: () => {},
      warn: () => {}
    },
    spawnProcess: () => {
      throw new Error("spawn should not be called");
    },
    checkServer: async () => ({
      ok: true,
      serverUrl: "http://127.0.0.1:4200"
    })
  });

  const result = await manager.ensureRunning("http://127.0.0.1:4200");
  assert.deepEqual(result, {
    serverUrl: "http://127.0.0.1:4200",
    owned: false
  });
});
