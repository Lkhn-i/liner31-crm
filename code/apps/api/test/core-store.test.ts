import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalFileStorage } from "../src/core/file-storage.ts";
import { FileObjectStorage } from "../src/core/object-storage.ts";
import { FileCoreStorePersistence, type CoreStoreSnapshot } from "../src/core/persistence.ts";
import { CoreStore } from "../src/core/store.ts";
import { hasPermission } from "../src/core/policy.ts";

test("admin can login and receives organization-scoped permissions", () => {
  const store = new CoreStore();
  const login = store.login("admin@demo.local", "demo-admin-123");

  assert.ok(login);
  assert.equal(login.organization.id, "org_demo");
  assert.equal(login.user.email, "admin@demo.local");
  assert.equal(hasPermission(login.permissions, "users.create"), true);
});

test("tenant isolation keeps users scoped to actor organization", () => {
  const store = new CoreStore();
  const login = store.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = store.getActor(login.accessToken);
  assert.ok(actor);

  const users = store.listUsers(actor);

  assert.equal(users.some((user) => user.email === "admin@demo.local"), true);
  assert.equal(users.some((user) => user.email === "admin@second.local"), false);
});

test("logistician lacks user creation permission", () => {
  const store = new CoreStore();
  const login = store.login("logistician@demo.local", "demo-logistician-123");
  assert.ok(login);

  assert.equal(hasPermission(login.permissions, "users.create"), false);
  assert.equal(hasPermission(login.permissions, "orders.create"), true);
});

test("disabled user cannot keep using an existing access token", () => {
  const store = new CoreStore();
  const adminLogin = store.login("admin@demo.local", "demo-admin-123");
  const logisticianLogin = store.login("logistician@demo.local", "demo-logistician-123");
  assert.ok(adminLogin);
  assert.ok(logisticianLogin);
  const admin = store.getActor(adminLogin.accessToken);
  assert.ok(admin);

  const disabled = store.disableUser(admin, "usr_demo_logistician");

  assert.equal(disabled?.status, "disabled");
  assert.equal(store.getActor(logisticianLogin.accessToken), null);
});

test("audit log records user changes", () => {
  const store = new CoreStore();
  const login = store.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = store.getActor(login.accessToken);
  assert.ok(actor);

  store.createUser(actor, {
    email: "new.user@demo.local",
    fullName: "New User",
    password: "new-user-123",
    roleCodes: ["logistician"]
  });

  const audit = store.listAuditLogs(actor);
  assert.equal(audit.some((entry) => entry.action === "user.created"), true);
});

test("feature flags are organization scoped", () => {
  const store = new CoreStore();
  const demoLogin = store.login("admin@demo.local", "demo-admin-123");
  const secondLogin = store.login("admin@second.local", "second-admin-123");
  assert.ok(demoLogin);
  assert.ok(secondLogin);
  const demoActor = store.getActor(demoLogin.accessToken);
  const secondActor = store.getActor(secondLogin.accessToken);
  assert.ok(demoActor);
  assert.ok(secondActor);

  store.updateFeatureFlag(demoActor, "core.audit_log", false);

  const demoFlag = store.listFeatureFlags(demoActor).find((flag) => flag.key === "core.audit_log");
  const secondFlag = store.listFeatureFlags(secondActor).find((flag) => flag.key === "core.audit_log");
  assert.equal(demoFlag?.enabled, false);
  assert.equal(secondFlag?.enabled, true);
});

test("file-backed core store survives restart with users, sessions and flags", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-core-store-"));
  const filePath = join(directory, "core-store.json");

  try {
    const first = new CoreStore({
      persistence: new FileCoreStorePersistence(filePath)
    });
    const login = first.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = first.getActor(login.accessToken);
    assert.ok(actor);

    const created = first.createUser(actor, {
      email: "persisted.user@demo.local",
      fullName: "Persisted User",
      password: "persisted-user-123",
      roleCodes: ["logistician"]
    });
    first.updateFeatureFlag(actor, "core.audit_log", false);

    const second = new CoreStore({
      persistence: new FileCoreStorePersistence(filePath)
    });
    const reloadedActor = second.getActor(login.accessToken);
    assert.ok(reloadedActor);

    const persisted = second.listUsers(reloadedActor).find((user) => user.id === created.id);
    const flag = second.listFeatureFlags(reloadedActor).find((item) => item.key === "core.audit_log");

    assert.equal(persisted?.email, "persisted.user@demo.local");
    assert.equal(flag?.enabled, false);
    assert.equal(second.listAuditLogs(reloadedActor).some((entry) => entry.action === "user.created"), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("loading an existing core snapshot does not write it during startup", () => {
  let snapshot: CoreStoreSnapshot | null = null;
  const seedPersistence = {
    load: () => null,
    save: (nextSnapshot: CoreStoreSnapshot) => {
      snapshot = structuredClone(nextSnapshot);
    }
  };
  new CoreStore({ persistence: seedPersistence });
  assert.ok(snapshot);

  let saves = 0;
  const existingPersistence = {
    load: () => structuredClone(snapshot),
    save: () => {
      saves += 1;
    }
  };

  const store = new CoreStore({ persistence: existingPersistence });
  assert.equal(saves, 0);
  assert.ok(store.login("admin@demo.local", "demo-admin-123"));
  assert.equal(saves > 0, true);
});

test("file-backed object storage keeps uploaded file content across restart", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-core-files-"));
  const storePath = join(directory, "core-store.json");
  const objectsPath = join(directory, "objects");

  try {
    const first = new CoreStore({
      persistence: new FileCoreStorePersistence(storePath),
      objectStorage: new FileObjectStorage(objectsPath)
    });
    const login = first.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = first.getActor(login.accessToken);
    assert.ok(actor);

    const file = first.createFile(actor, {
      filename: "proof.txt",
      contentType: "text/plain",
      byteSize: 0,
      entityType: "test",
      entityId: "test_entity",
      base64: Buffer.from("persistent file body", "utf8").toString("base64")
    });

    const second = new CoreStore({
      persistence: new FileCoreStorePersistence(storePath),
      objectStorage: new FileObjectStorage(objectsPath)
    });
    const reloadedActor = second.getActor(login.accessToken);
    assert.ok(reloadedActor);
    const content = second.readFileContent(reloadedActor, file.id);

    assert.ok(content);
    assert.equal(content.file.byteSize, Buffer.byteLength("persistent file body"));
    assert.equal(Buffer.from(content.object.base64, "base64").toString("utf8"), "persistent file body");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("file-backed object storage does not let filename control filesystem path", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-core-files-safe-"));
  const storePath = join(directory, "core-store.json");
  const objectsPath = join(directory, "objects");

  try {
    const store = new CoreStore({
      persistence: new FileCoreStorePersistence(storePath),
      objectStorage: new FileObjectStorage(objectsPath)
    });
    const login = store.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = store.getActor(login.accessToken);
    assert.ok(actor);

    const file = store.createFile(actor, {
      filename: "../../escape.txt",
      contentType: "text/plain",
      byteSize: 0,
      entityType: "test",
      entityId: "test_entity",
      base64: Buffer.from("safe body", "utf8").toString("base64")
    });

    assert.equal(file.filename, "escape.txt");
    assert.equal(file.storageKey.includes("escape.txt"), false);
    assert.equal(existsSync(join(objectsPath, "escape.txt.json")), false);
    assert.ok(store.readFileContent(actor, file.id));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("document file content is server-authorized by organization and documents permission", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-document-storage-"));

  try {
    const store = new CoreStore({
      fileStorage: new LocalFileStorage(join(directory, "documents"))
    });
    const adminLogin = store.login("admin@demo.local", "demo-admin-123");
    const logisticianLogin = store.login("logistician@demo.local", "demo-logistician-123");
    const secondAdminLogin = store.login("admin@second.local", "second-admin-123");
    assert.ok(adminLogin);
    assert.ok(logisticianLogin);
    assert.ok(secondAdminLogin);
    const admin = store.getActor(adminLogin.accessToken);
    const logistician = store.getActor(logisticianLogin.accessToken);
    const secondAdmin = store.getActor(secondAdminLogin.accessToken);
    assert.ok(admin);
    assert.ok(logistician);
    assert.ok(secondAdmin);
    assert.equal(hasPermission(logistician.permissions, "documents.read"), true);

    const file = store.createFile(admin, {
      filename: "signed-contract.pdf",
      contentType: "application/pdf",
      byteSize: 0,
      entityType: "order_document",
      entityId: "ord_demo",
      base64: Buffer.from("document body", "utf8").toString("base64")
    });

    const allowed = store.readFileContent(logistician, file.id);

    assert.ok(allowed);
    assert.equal(Buffer.from(allowed.object.base64, "base64").toString("utf8"), "document body");
    assert.equal(store.readFileContent(secondAdmin, file.id), null);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("password reset rotates credentials and revokes active sessions", () => {
  const store = new CoreStore();
  const login = store.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);

  const reset = store.requestPasswordReset("admin@demo.local");
  assert.ok(reset);

  const changed = store.confirmPasswordReset(reset.token, "demo-admin-456");
  assert.equal(changed?.email, "admin@demo.local");
  assert.equal(store.getActor(login.accessToken), null);

  const relogin = store.login("admin@demo.local", "demo-admin-456");
  assert.ok(relogin);
  const actor = store.getActor(relogin.accessToken);
  assert.ok(actor);
  const audit = store.listAuditLogs(actor);
  assert.equal(audit.some((entry) => entry.action === "auth.password_reset_requested"), true);
  assert.equal(audit.some((entry) => entry.action === "auth.password_reset_completed"), true);
});

test("session revocation exposes public session ids and file access stays scoped", () => {
  const store = new CoreStore();
  const adminLogin = store.login("admin@demo.local", "demo-admin-123");
  const logisticianLogin = store.login("logistician@demo.local", "demo-logistician-123");
  assert.ok(adminLogin);
  assert.ok(logisticianLogin);
  const admin = store.getActor(adminLogin.accessToken);
  const logistician = store.getActor(logisticianLogin.accessToken);
  assert.ok(admin);
  assert.ok(logistician);

  const file = store.createFile(admin, {
    filename: "restricted.txt",
    contentType: "text/plain",
    byteSize: 0,
    entityType: "support_secret",
    entityId: "secret_1",
    base64: Buffer.from("restricted", "utf8").toString("base64")
  });

  const sessions = store.listSessions(admin, logistician.user.id);
  assert.equal(sessions.length > 0, true);
  assert.equal("accessToken" in sessions[0], false);
  assert.equal(store.readFileContent(logistician, file.id), null);

  const revoked = store.revokeSession(admin, sessions[0].id);
  assert.ok(revoked);
  assert.equal(store.getActor(logisticianLogin.accessToken), null);
});
