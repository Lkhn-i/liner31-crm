export {
  MemoryFileStorage as MemoryObjectStorage,
  LocalFileStorage as FileObjectStorage,
  S3FileStorage as S3ObjectStorage,
  createDefaultFileStorage as createDefaultObjectStorage,
  buildStoredFileObject as buildStoredObject
} from "./file-storage.ts";
export type {
  FileStorage as ObjectStorage,
  StoredFileObject as StoredObject
} from "./file-storage.ts";
import { resolveFileStorageMode } from "./file-storage.ts";

export type ObjectStorageMode = "memory" | "file" | "s3";

export function resolveObjectStorageMode(env = process.env): ObjectStorageMode {
  const mode = resolveFileStorageMode(env);
  if (mode === "local") return "file";
  return mode;
}
