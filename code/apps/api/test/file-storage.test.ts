import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildStoredFileObject, createDefaultFileStorage, resolveFileStorageMode } from "../src/core/file-storage.ts";

test("document file storage mode resolver supports local, memory, s3 and legacy object mode", () => {
  assert.equal(resolveFileStorageMode({ CARGORUN_DOCUMENT_STORAGE_MODE: "local" } as NodeJS.ProcessEnv), "local");
  assert.equal(resolveFileStorageMode({ CARGORUN_DOCUMENT_STORAGE_MODE: "local-storage" } as NodeJS.ProcessEnv), "local");
  assert.equal(resolveFileStorageMode({ CARGORUN_DOCUMENT_STORAGE_MODE: "s3" } as NodeJS.ProcessEnv), "s3");
  assert.equal(resolveFileStorageMode({ CARGORUN_DOCUMENT_STORAGE_MODE: "memory" } as NodeJS.ProcessEnv), "memory");
  assert.equal(resolveFileStorageMode({ CARGORUN_OBJECT_STORAGE_MODE: "file" } as NodeJS.ProcessEnv), "local");
});

test("local document storage uses configured server directory", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-document-storage-mode-"));

  try {
    const storage = createDefaultFileStorage({
      CARGORUN_DOCUMENT_STORAGE_MODE: "local",
      CARGORUN_DOCUMENT_STORAGE_DIR: directory
    } as NodeJS.ProcessEnv);
    const stored = storage.put(buildStoredFileObject({
      storageKey: "org_demo/object_1",
      contentType: "text/plain",
      base64: Buffer.from("server document", "utf8").toString("base64")
    }));
    const loaded = storage.get(stored.storageKey);

    assert.equal(existsSync(join(directory, "org_demo", "object_1.json")), true);
    assert.ok(loaded);
    assert.equal(Buffer.from(loaded.base64, "base64").toString("utf8"), "server document");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("s3 document storage boundary fails fast until adapter is implemented", () => {
  const storage = createDefaultFileStorage({ CARGORUN_DOCUMENT_STORAGE_MODE: "s3" } as NodeJS.ProcessEnv);

  assert.throws(() => storage.get("org/object"), /S3 file storage adapter is planned/);
});
