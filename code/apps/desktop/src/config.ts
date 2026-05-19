import { resolveClientApiBase, resolveRuntimeProfile, type RuntimeProfile } from "../../../packages/shared/src/runtime-profile.ts";

export type DesktopClientConfig = {
  clientType: "desktop";
  runtimeProfile: RuntimeProfile;
  apiBase: string;
  webUrl: string;
  tokenStorage: "secure-os-store-required";
  directDataSourcesBlocked: true;
};

const forbiddenDirectDataSourceKeys = [
  "DATABASE_URL",
  "REDIS_URL",
  "OBJECT_STORAGE_ENDPOINT",
  "OBJECT_STORAGE_ACCESS_KEY",
  "OBJECT_STORAGE_SECRET_KEY",
  "MINIO_ROOT_USER",
  "MINIO_ROOT_PASSWORD",
  "CARGORUN_DOCUMENT_STORAGE_DIR"
];

export function loadDesktopClientConfig(env: Record<string, string | undefined> = process.env): DesktopClientConfig {
  assertDesktopDoesNotUseServerDataSources(env);
  const runtimeProfile = resolveRuntimeProfile(env);
  const apiBase = resolveClientApiBase({
    ...env,
    CARGORUN_API_BASE: env.CARGORUN_DESKTOP_API_BASE ?? env.CARGORUN_API_BASE
  }, runtimeProfile);
  const webUrl = normalizeClientBaseUrl(
    env.CARGORUN_DESKTOP_WEB_URL ?? env.CARGORUN_WEB_ORIGIN ?? "http://127.0.0.1:4200",
    "CARGORUN_DESKTOP_WEB_URL"
  );

  return {
    clientType: "desktop",
    runtimeProfile,
    apiBase,
    webUrl,
    tokenStorage: "secure-os-store-required",
    directDataSourcesBlocked: true
  };
}

export function assertDesktopDoesNotUseServerDataSources(env: Record<string, string | undefined>) {
  const present = forbiddenDirectDataSourceKeys.filter((key) => Boolean(env[key]?.trim()));
  if (present.length === 0) return;
  throw new Error(`Desktop client must use API only; remove server data-source variables: ${present.join(", ")}`);
}

function normalizeClientBaseUrl(value: string, name: string) {
  try {
    const url = new URL(value);
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${name} must be a valid absolute URL`);
  }
}
