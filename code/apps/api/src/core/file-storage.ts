import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

export type FileStorageMode = "memory" | "local" | "s3";

export type StoredFileObject = {
  storageKey: string;
  contentType: string;
  byteSize: number;
  encoding: "base64";
  base64: string;
};

export interface FileStorage {
  put(input: StoredFileObject): StoredFileObject;
  get(storageKey: string): StoredFileObject | null;
}

export class MemoryFileStorage implements FileStorage {
  private objects = new Map<string, StoredFileObject>();

  put(input: StoredFileObject) {
    this.objects.set(input.storageKey, clone(input));
    return clone(input);
  }

  get(storageKey: string) {
    const object = this.objects.get(storageKey);
    return object ? clone(object) : null;
  }
}

export class LocalFileStorage implements FileStorage {
  private rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  put(input: StoredFileObject) {
    const filePath = this.pathFor(input.storageKey);
    mkdirSync(dirname(filePath), { recursive: true });
    const tempFile = `${filePath}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(input, null, 2)}\n`);
    renameSync(tempFile, filePath);
    return clone(input);
  }

  get(storageKey: string) {
    const filePath = this.pathFor(storageKey);
    if (!existsSync(filePath)) return null;
    const raw = readFileSync(filePath, "utf8").trim();
    if (!raw) return null;
    return clone(JSON.parse(raw) as StoredFileObject);
  }

  private pathFor(storageKey: string) {
    const parts = storageKey.split("/").filter(Boolean).map(encodeStorageSegment);
    const rootDir = resolve(this.rootDir);
    const filePath = resolve(rootDir, ...parts) + ".json";
    if (filePath === `${rootDir}.json` || filePath.startsWith(`${rootDir}${sep}`)) return filePath;
    throw new Error("Invalid storage key");
  }
}

export class S3FileStorage implements FileStorage {
  put(): StoredFileObject {
    throw new Error("S3 file storage adapter is planned but not implemented yet");
  }

  get(): StoredFileObject | null {
    throw new Error("S3 file storage adapter is planned but not implemented yet");
  }
}

export function resolveFileStorageMode(env = process.env): FileStorageMode {
  const explicit = env.CARGORUN_DOCUMENT_STORAGE_MODE?.trim().toLowerCase();
  if (explicit === "local" || explicit === "local-storage" || explicit === "file") return "local";
  if (explicit === "s3" || explicit === "s3-storage") return "s3";
  if (explicit === "memory") return "memory";

  const legacy = env.CARGORUN_OBJECT_STORAGE_MODE?.trim().toLowerCase();
  if (legacy === "file") return "local";
  if (legacy === "s3") return "s3";
  return "memory";
}

export function createDefaultFileStorage(env = process.env): FileStorage {
  const mode = resolveFileStorageMode(env);
  if (mode === "local") {
    const dataDir = env.CARGORUN_DATA_DIR || join(process.cwd(), ".liner31-crm-data");
    return new LocalFileStorage(env.CARGORUN_DOCUMENT_STORAGE_DIR || join(dataDir, "documents"));
  }
  if (mode === "s3") return new S3FileStorage();
  return new MemoryFileStorage();
}

export function buildStoredFileObject(input: { storageKey: string; contentType: string; base64: string }): StoredFileObject {
  const bytes = Buffer.from(input.base64, "base64");
  return {
    storageKey: input.storageKey,
    contentType: input.contentType,
    byteSize: bytes.byteLength,
    encoding: "base64",
    base64: bytes.toString("base64")
  };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function encodeStorageSegment(value: string) {
  const normalized = value.trim();
  if (!normalized || normalized === "." || normalized === "..") {
    throw new Error("Invalid storage key segment");
  }
  return encodeURIComponent(normalized);
}
