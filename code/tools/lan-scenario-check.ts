import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm, cp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

type ClientSession = {
  accessToken: string;
  user: {
    id: string;
    email: string;
  };
};

type ProbeInput = {
  dataDir: string;
  presentOrderId: string;
  presentFileId: string;
  expectedDocumentText: string;
  absentOrderId?: string;
};

const serverIp = process.env.CARGORUN_LAN_SCENARIO_SERVER_IP ?? "192.168.1.10";
const publicBaseUrl = process.env.CARGORUN_LAN_SCENARIO_API_ORIGIN ?? `http://${serverIp}:4100`;
const webOrigin = process.env.CARGORUN_LAN_SCENARIO_WEB_ORIGIN ?? `http://${serverIp}:4200`;
const mobileOrigin = process.env.CARGORUN_LAN_SCENARIO_MOBILE_ORIGIN ?? `http://${serverIp}:4300`;
const desktopAOrigin = process.env.CARGORUN_LAN_SCENARIO_DESKTOP_A_ORIGIN ?? "http://192.168.1.21:4400";
const desktopBOrigin = process.env.CARGORUN_LAN_SCENARIO_DESKTOP_B_ORIGIN ?? "http://192.168.1.22:4400";
const allowedOrigins = [webOrigin, mobileOrigin, desktopAOrigin, desktopBOrigin];

const mode = process.argv[2];
if (mode === "--probe") {
  const input = JSON.parse(process.argv[3] ?? "{}") as ProbeInput;
  await runProbe(input);
} else {
  await runMain();
}

async function runMain() {
  const tempRoot = await mkdtemp(join(tmpdir(), "liner31-crm-lan-scenario-"));
  const dataDir = join(tempRoot, "data");
  const backupDir = join(tempRoot, "baseline-backup");
  let server: Awaited<ReturnType<typeof startApiServer>> | null = null;

  try {
    configureLanScenarioEnv(dataDir);
    server = await startApiServer();

    await assertPlatform(server.baseUrl);
    const scenario = await runMultiClientScenario(server.baseUrl);

    await cp(dataDir, backupDir, { recursive: true });
    const postBackupOrderId = await createPostBackupChange(server.baseUrl, scenario.desktopA.accessToken);

    await server.stop();
    server = null;

    await runProbeProcess({
      dataDir,
      presentOrderId: scenario.orderId,
      presentFileId: scenario.fileId,
      expectedDocumentText: scenario.documentText
    });

    await rm(dataDir, { recursive: true, force: true });
    await cp(backupDir, dataDir, { recursive: true });
    await runProbeProcess({
      dataDir,
      presentOrderId: scenario.orderId,
      presentFileId: scenario.fileId,
      expectedDocumentText: scenario.documentText,
      absentOrderId: postBackupOrderId
    });

    console.log("lan scenario ok");
    console.log(process.env.CARGORUN_KEEP_LAN_SCENARIO_DATA === "true"
      ? `scenario data kept: ${dataDir}`
      : "temporary scenario data removed");
  } finally {
    if (server) await server.stop();
    if (process.env.CARGORUN_KEEP_LAN_SCENARIO_DATA !== "true") {
      await rm(tempRoot, { recursive: true, force: true });
    }
  }
}

async function assertPlatform(baseUrl: string) {
  const health = await httpJson(baseUrl, "/health", { origin: webOrigin });
  assert.equal(health.data.status, "ok");
  assert.equal(health.data.runtimeProfile, "local-lan");
  assert.equal(health.headers["access-control-allow-origin"], webOrigin);

  const disallowedOrigin = await httpJson(baseUrl, "/health", { origin: "http://evil.example" });
  assert.equal(disallowedOrigin.headers["access-control-allow-origin"], undefined);

  const ready = await httpJson(baseUrl, "/ready", {
    headers: { "x-liner31-internal-token": "lan-scenario-internal" }
  });
  assert.equal(ready.data.status, "ready");

  const contract = await httpJson(baseUrl, "/api/v1/client/contract", { origin: webOrigin });
  assert.equal(contract.data.runtime.profile, "local-lan");
  assert.equal(contract.data.runtime.publicBaseUrl, publicBaseUrl);
  assert.equal(routeById(contract.data, "orders.create").clients.includes("desktop"), true);
  assert.equal(routeById(contract.data, "documents.attachments").permission, "documents.manage");
}

async function runMultiClientScenario(baseUrl: string) {
  const desktopA = await login(baseUrl, {
    email: "logistician@demo.local",
    password: "demo-logistician-123",
    clientType: "desktop",
    deviceId: "lan-desktop-a",
    deviceLabel: "WS-01 Desktop A",
    origin: desktopAOrigin
  });
  const desktopB = await login(baseUrl, {
    email: "admin@demo.local",
    password: "demo-admin-123",
    clientType: "desktop",
    deviceId: "lan-desktop-b",
    deviceLabel: "WS-02 Desktop B",
    origin: desktopBOrigin
  });
  const web = await login(baseUrl, {
    email: "admin@demo.local",
    password: "demo-admin-123",
    clientType: "web",
    deviceId: "lan-web-browser",
    deviceLabel: "WS-03 Browser",
    origin: webOrigin
  });

  const sessions = await httpJson(baseUrl, "/api/v1/me/sessions", {
    token: desktopB.accessToken,
    origin: desktopBOrigin
  });
  const adminSessions = dataArray(sessions.data);
  assert.equal(adminSessions.some((session) => session.clientType === "desktop" && session.deviceId === "lan-desktop-b"), true);
  assert.equal(adminSessions.some((session) => session.clientType === "web" && session.deviceId === "lan-web-browser"), true);

  const order = await httpJson(baseUrl, "/api/v1/orders", {
    method: "POST",
    token: desktopA.accessToken,
    origin: desktopAOrigin,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-05-15T06:00:00Z",
      plannedEndAt: "2026-05-15T18:00:00Z",
      cargo: {
        name: "LAN acceptance cargo",
        weightKg: 1200,
        volumeM3: 8
      },
      points: [
        { type: "loading", addressText: "Moscow LAN warehouse" },
        { type: "unloading", addressText: "Tver LAN receiver" }
      ]
    }
  });
  const orderId = order.data.order.id as string;

  const desktopBOrders = await httpJson(baseUrl, "/api/v1/orders", {
    token: desktopB.accessToken,
    origin: desktopBOrigin
  });
  assert.equal(dataArray(desktopBOrders.data).some((item) => item.id === orderId), true);

  const webOrder = await httpJson(baseUrl, `/api/v1/orders/${orderId}`, {
    token: web.accessToken,
    origin: webOrigin
  });
  assert.equal(webOrder.data.order.id, orderId);

  await httpJson(baseUrl, "/api/v1/users", {
    method: "POST",
    token: desktopA.accessToken,
    origin: desktopAOrigin,
    expectedStatus: 403,
    body: {
      email: "blocked-lan-user@example.test",
      fullName: "Blocked LAN User",
      password: "blocked-123456",
      roleCodes: ["manager"]
    }
  });

  const documentText = `LAN document body ${Date.now()}`;
  const attachment = await httpJson(baseUrl, `/api/v1/documents/orders/${orderId}/attachments`, {
    method: "POST",
    token: desktopA.accessToken,
    origin: desktopAOrigin,
    expectedStatus: 201,
    body: {
      filename: "lan-acceptance.txt",
      contentType: "text/plain",
      title: "LAN acceptance attachment",
      base64: Buffer.from(documentText, "utf8").toString("base64")
    }
  });
  const fileId = attachment.data.file.id as string;

  const desktopBDocuments = await httpJson(baseUrl, `/api/v1/documents/orders/${orderId}`, {
    token: desktopB.accessToken,
    origin: desktopBOrigin
  });
  assert.equal(dataArray(desktopBDocuments.data).some((item) => item.fileId === fileId), true);

  const desktopBFiles = await httpJson(baseUrl, `/api/v1/documents/orders/${orderId}/files`, {
    token: desktopB.accessToken,
    origin: desktopBOrigin
  });
  assert.equal(dataArray(desktopBFiles.data).some((entry) => entry.file.id === fileId), true);

  const fileContent = await httpJson(baseUrl, `/api/v1/files/${fileId}/content`, {
    token: desktopB.accessToken,
    origin: desktopBOrigin
  });
  assert.equal(Buffer.from(fileContent.data.base64, "base64").toString("utf8"), documentText);

  await httpJson(baseUrl, `/api/v1/files/${fileId}/content`, {
    token: (await login(baseUrl, {
      email: "admin@second.local",
      password: "second-admin-123",
      clientType: "desktop",
      deviceId: "second-org-desktop",
      deviceLabel: "Second Org Desktop",
      origin: desktopBOrigin
    })).accessToken,
    origin: desktopBOrigin,
    expectedStatus: 404
  });

  const audit = await httpJson(baseUrl, "/api/v1/audit-logs", {
    token: web.accessToken,
    origin: webOrigin
  });
  const auditLogs = dataArray(audit.data);
  assert.equal(auditLogs.some((entry) => entry.action === "auth.login" && entry.payload?.deviceId === "lan-desktop-a"), true);
  assert.equal(auditLogs.some((entry) => entry.action === "order.created" && entry.entityId === orderId), true);
  assert.equal(auditLogs.some((entry) => entry.action === "file.created" && entry.entityId === fileId), true);
  assert.equal(JSON.stringify(auditLogs).includes(documentText), false);

  const supportAudit = await httpJson(baseUrl, `/api/v1/support/audit?action=order.created&entityType=order&entityId=${orderId}`, {
    token: web.accessToken,
    origin: webOrigin
  });
  assert.equal(dataArray(supportAudit.data).some((entry) => entry.entityId === orderId), true);

  return {
    desktopA,
    desktopB,
    web,
    orderId,
    fileId,
    documentText
  };
}

async function createPostBackupChange(baseUrl: string, token: string) {
  const order = await httpJson(baseUrl, "/api/v1/orders", {
    method: "POST",
    token,
    origin: desktopAOrigin,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-05-16T06:00:00Z",
      plannedEndAt: "2026-05-16T18:00:00Z",
      cargo: {
        name: "post backup order",
        weightKg: 100,
        volumeM3: 1
      },
      points: [
        { type: "loading", addressText: "Post backup loading" },
        { type: "unloading", addressText: "Post backup unloading" }
      ]
    }
  });
  return order.data.order.id as string;
}

async function runProbe(input: ProbeInput) {
  assert.ok(input.dataDir, "dataDir is required");
  assert.ok(input.presentOrderId, "presentOrderId is required");
  assert.ok(input.presentFileId, "presentFileId is required");
  configureLanScenarioEnv(input.dataDir);
  const server = await startApiServer();

  try {
    const admin = await login(server.baseUrl, {
      email: "admin@demo.local",
      password: "demo-admin-123",
      clientType: "desktop",
      deviceId: "lan-probe-desktop",
      deviceLabel: "LAN Restart Probe",
      origin: desktopBOrigin
    });

    const order = await httpJson(server.baseUrl, `/api/v1/orders/${input.presentOrderId}`, {
      token: admin.accessToken,
      origin: desktopBOrigin
    });
    assert.equal(order.data.order.id, input.presentOrderId);

    const files = await httpJson(server.baseUrl, `/api/v1/documents/orders/${input.presentOrderId}/files`, {
      token: admin.accessToken,
      origin: desktopBOrigin
    });
    assert.equal(dataArray(files.data).some((entry) => entry.file.id === input.presentFileId), true);

    const content = await httpJson(server.baseUrl, `/api/v1/files/${input.presentFileId}/content`, {
      token: admin.accessToken,
      origin: desktopBOrigin
    });
    assert.equal(Buffer.from(content.data.base64, "base64").toString("utf8"), input.expectedDocumentText);

    const documents = await httpJson(server.baseUrl, `/api/v1/documents/orders/${input.presentOrderId}`, {
      token: admin.accessToken,
      origin: desktopBOrigin
    });
    assert.equal(dataArray(documents.data).some((document) => document.fileId === input.presentFileId), true);

    if (input.absentOrderId) {
      await httpJson(server.baseUrl, `/api/v1/orders/${input.absentOrderId}`, {
        token: admin.accessToken,
        origin: desktopBOrigin,
        expectedStatus: 404
      });
    }

    console.log("lan probe ok");
  } finally {
    await server.stop();
  }
}

async function startApiServer() {
  const { loadConfig } = await import("../apps/api/src/config.ts");
  const { localRuntimeStateStore } = await import("../apps/api/src/runtime/local-state.ts");
  const { routeRequest } = await import("../apps/api/src/routes.ts");
  const config = {
    ...loadConfig(),
    host: "127.0.0.1",
    port: 0
  };

  localRuntimeStateStore.load();

  const server = createServer((request, response) => {
    routeRequest(config, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({
        error: {
          code: "LAN_SCENARIO_ERROR",
          message: error instanceof Error ? error.message : String(error)
        }
      }));
    }).finally(() => {
      if (localRuntimeStateStore.shouldCheckpoint(request.method)) localRuntimeStateStore.save();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    stop: async () => {
      localRuntimeStateStore.save();
      await closeServer(server);
    }
  };
}

function configureLanScenarioEnv(dataDir: string) {
  Object.assign(process.env, {
    NODE_ENV: "test",
    CARGORUN_ENV: "test",
    CARGORUN_ENABLE_DEMO_SEED: "true",
    CARGORUN_RUNTIME_PROFILE: "local-lan",
    CARGORUN_BIND_HOST: "0.0.0.0",
    CARGORUN_PUBLIC_BASE_URL: publicBaseUrl,
    CARGORUN_WEB_ORIGIN: webOrigin,
    CARGORUN_MOBILE_ORIGIN: mobileOrigin,
    CARGORUN_DESKTOP_ORIGIN: desktopAOrigin,
    CARGORUN_ALLOWED_ORIGINS: allowedOrigins.join(","),
    CARGORUN_ALLOWED_HOSTS: ["127.0.0.1", "localhost", serverIp, "liner31.local"].join(","),
    CARGORUN_INTERNAL_API_TOKEN: "lan-scenario-internal",
    CARGORUN_CORE_STORE_MODE: "file",
    CARGORUN_MASTER_DATA_STORE_MODE: "file",
    CARGORUN_TMS_STORE_MODE: "file",
    CARGORUN_RUNTIME_SNAPSHOT_MODE: "file",
    CARGORUN_DOCUMENT_STORAGE_MODE: "local-storage",
    CARGORUN_OBJECT_STORAGE_MODE: "file",
    CARGORUN_DATA_DIR: dataDir
  });
}

async function login(baseUrl: string, input: {
  email: string;
  password: string;
  clientType: "web" | "desktop";
  deviceId: string;
  deviceLabel: string;
  origin: string;
}): Promise<ClientSession> {
  const response = await httpJson(baseUrl, "/api/v1/auth/login", {
    method: "POST",
    origin: input.origin,
    body: {
      email: input.email,
      password: input.password,
      clientType: input.clientType,
      deviceId: input.deviceId,
      deviceLabel: input.deviceLabel
    }
  });
  assert.ok(response.data.accessToken);
  assert.equal(response.data.user.email, input.email);
  return response.data as ClientSession;
}

async function httpJson(baseUrl: string, path: string, input: {
  method?: string;
  token?: string;
  origin?: string;
  headers?: Record<string, string>;
  expectedStatus?: number;
  body?: Record<string, unknown>;
} = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: input.method ?? "GET",
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(input.origin ? { origin: input.origin } : {}),
      ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
      ...(input.headers ?? {})
    },
    body: input.body === undefined ? undefined : JSON.stringify(input.body)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, input.expectedStatus ?? 200, `${input.method ?? "GET"} ${path}: ${text}`);
  return {
    status: response.status,
    data,
    headers: Object.fromEntries(response.headers.entries())
  };
}

async function runProbeProcess(input: ProbeInput) {
  const scriptPath = fileURLToPath(import.meta.url);
  const output = await runProcess(process.execPath, [scriptPath, "--probe", JSON.stringify(input)]);
  assert.match(output.stdout, /lan probe ok/);
}

async function runProcess(command: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}\n${stdout}\n${stderr}`));
    });
  });
}

async function closeServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function dataArray(payload: unknown): any[] {
  const candidate = (payload as { data?: unknown })?.data;
  assert.equal(Array.isArray(candidate), true);
  return candidate as any[];
}

function routeById(contract: unknown, id: string): any {
  const routes = dataRouteArray(contract);
  const route = routes.find((item) => item.id === id);
  assert.ok(route, `route ${id} is missing from public API contract`);
  return route;
}

function dataRouteArray(contract: unknown): any[] {
  const routes = (contract as { routes?: unknown })?.routes;
  assert.equal(Array.isArray(routes), true);
  return routes as any[];
}
