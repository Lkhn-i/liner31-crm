export type RuntimeProfile = "local-dev" | "local-lan" | "production-cloud";

type EnvLike = Record<string, string | undefined>;

const runtimeProfiles: RuntimeProfile[] = ["local-dev", "local-lan", "production-cloud"];

export function resolveRuntimeProfile(env: EnvLike = process.env): RuntimeProfile {
  const explicit = env.CARGORUN_RUNTIME_PROFILE
    ?? env.CARGORUN_PROFILE
    ?? env.CARGORUN_ENV_PROFILE
    ?? env.CARGORUN_DEPLOYMENT_PROFILE
    ?? profileLikeEnvName(env.CARGORUN_ENV);
  const normalized = explicit?.trim().toLowerCase();
  if (!normalized) return "local-dev";
  if (runtimeProfiles.includes(normalized as RuntimeProfile)) return normalized as RuntimeProfile;
  if (normalized === "lan") return "local-lan";
  if (normalized === "cloud") return "production-cloud";
  throw new Error(`Unsupported CARGORUN_RUNTIME_PROFILE: ${explicit}`);
}

export function defaultBindHostForProfile(profile: RuntimeProfile) {
  return profile === "local-dev" ? "127.0.0.1" : "0.0.0.0";
}

export function isSharedServerProfile(profile: RuntimeProfile) {
  return profile === "local-lan" || profile === "production-cloud";
}

export function isLoopbackBindHost(value: string) {
  return value === "127.0.0.1" || value === "localhost" || value === "::1";
}

export function resolveClientApiBase(
  env: EnvLike = process.env,
  runtimeProfile = resolveRuntimeProfile(env),
  fallbackLocalBase = "http://127.0.0.1:4100"
) {
  const configured = env.CARGORUN_API_BASE
    ?? env.CARGORUN_PUBLIC_BASE_URL
    ?? env.CARGORUN_PUBLIC_API_BASE_URL;
  if (configured) return normalizeBaseUrl(configured, "CARGORUN_API_BASE");
  if (!isSharedServerProfile(runtimeProfile)) return normalizeBaseUrl(fallbackLocalBase, "fallbackLocalBase");
  throw new Error("CARGORUN_API_BASE or CARGORUN_PUBLIC_BASE_URL is required for local-lan and production-cloud clients");
}

function profileLikeEnvName(value?: string) {
  const normalized = value?.trim().toLowerCase();
  return runtimeProfiles.includes(normalized as RuntimeProfile) ? normalized : undefined;
}

function normalizeBaseUrl(value: string, name: string) {
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${name} must be a valid absolute URL`);
  }
}
