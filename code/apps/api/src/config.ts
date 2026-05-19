import {
  defaultBindHostForProfile,
  isLoopbackBindHost,
  isSharedServerProfile,
  resolveRuntimeProfile,
  type RuntimeProfile
} from "../../../packages/shared/src/runtime-profile.ts";

export type ApiConfig = {
  env: string;
  runtimeProfile: RuntimeProfile;
  serviceName: string;
  host: string;
  port: number;
  publicBaseUrl: string;
  webOrigin: string;
  allowedOrigins: string[];
  allowedHosts: string[];
  databaseUrl?: string;
  redisUrl?: string;
  metricsEnabled: boolean;
  internalApiToken?: string;
};

export function loadConfig(env = process.env): ApiConfig {
  const runtimeProfile = resolveRuntimeProfile(env);
  const port = numberFromEnv(env.CARGORUN_API_PORT, 4100, "CARGORUN_API_PORT");
  const host = env.CARGORUN_BIND_HOST ?? defaultBindHostForProfile(runtimeProfile);
  validateBindHost(host, runtimeProfile);
  const publicBaseUrl = resolvePublicBaseUrl(env, runtimeProfile, port);
  const origins = resolveAllowedOrigins(env, runtimeProfile);
  const allowedHosts = resolveAllowedHosts(env, runtimeProfile, publicBaseUrl, origins);

  return {
    env: env.CARGORUN_ENV ?? "local",
    runtimeProfile,
    serviceName: env.CARGORUN_SERVICE_NAME ?? "api",
    host,
    port,
    publicBaseUrl,
    webOrigin: env.CARGORUN_WEB_ORIGIN ?? origins[0] ?? "http://localhost:4200",
    allowedOrigins: origins,
    allowedHosts,
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    metricsEnabled: env.METRICS_ENABLED !== "false",
    internalApiToken: env.CARGORUN_INTERNAL_API_TOKEN
  };
}

function resolvePublicBaseUrl(env: Record<string, string | undefined>, runtimeProfile: RuntimeProfile, port: number) {
  const configured = env.CARGORUN_PUBLIC_BASE_URL ?? env.CARGORUN_PUBLIC_API_BASE_URL;
  if (configured) {
    const normalized = normalizeBaseUrl(configured, "CARGORUN_PUBLIC_BASE_URL");
    if (runtimeProfile === "production-cloud" && new URL(normalized).protocol !== "https:") {
      throw new Error("CARGORUN_PUBLIC_BASE_URL must use https for production-cloud profile");
    }
    return normalized;
  }
  if (!isSharedServerProfile(runtimeProfile)) return `http://localhost:${port}`;
  throw new Error("CARGORUN_PUBLIC_BASE_URL is required for local-lan and production-cloud profiles");
}

function resolveAllowedOrigins(env: Record<string, string | undefined>, runtimeProfile: RuntimeProfile) {
  const configured = [
    ...splitList(env.CARGORUN_ALLOWED_ORIGINS),
    env.CARGORUN_WEB_ORIGIN,
    env.CARGORUN_MOBILE_ORIGIN,
    env.CARGORUN_DESKTOP_ORIGIN
  ].filter(Boolean) as string[];

  const origins = unique(configured.map((value) => normalizeOrigin(value, "CARGORUN_ALLOWED_ORIGINS", runtimeProfile)));
  if (!isSharedServerProfile(runtimeProfile)) {
    return unique([
      ...origins,
      "http://localhost:4200",
      "http://127.0.0.1:4200",
      "http://localhost:4300",
      "http://127.0.0.1:4300",
      "http://localhost:4400",
      "http://127.0.0.1:4400"
    ]);
  }

  if (origins.length === 0) {
    throw new Error("CARGORUN_ALLOWED_ORIGINS or client origin variables are required for local-lan and production-cloud profiles");
  }
  return origins;
}

function resolveAllowedHosts(
  env: Record<string, string | undefined>,
  runtimeProfile: RuntimeProfile,
  publicBaseUrl: string,
  origins: string[]
) {
  const hosts = [
    ...splitList(env.CARGORUN_ALLOWED_HOSTS).map((value) => normalizeHost(value, "CARGORUN_ALLOWED_HOSTS")),
    hostnameFromUrl(publicBaseUrl),
    ...origins.map(hostnameFromUrl)
  ];

  if (!isSharedServerProfile(runtimeProfile)) {
    hosts.push("localhost", "127.0.0.1", "::1");
  }

  return unique(hosts.filter(Boolean));
}

function numberFromEnv(value: string | undefined, fallback: number, name: string) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${name} must be a positive number`);
  return Math.floor(parsed);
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

function normalizeOrigin(value: string, name: string, runtimeProfile: RuntimeProfile) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(`${name} contains invalid origin: ${value}`);
    }
    if (runtimeProfile === "production-cloud" && url.protocol !== "https:") {
      throw new Error(`${name} origins must use https for production-cloud profile`);
    }
    return url.origin;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(name)) throw error;
    throw new Error(`${name} contains invalid origin: ${value}`);
  }
}

function normalizeHost(value: string, name: string) {
  try {
    const url = value.includes("://") ? new URL(value) : new URL(`http://${value}`);
    return url.hostname.toLowerCase();
  } catch {
    throw new Error(`${name} contains invalid host: ${value}`);
  }
}

function hostnameFromUrl(value: string) {
  return new URL(value).hostname.toLowerCase();
}

function splitList(value?: string) {
  return value?.split(",").map((entry) => entry.trim()).filter(Boolean) ?? [];
}

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

function validateBindHost(host: string, runtimeProfile: RuntimeProfile) {
  if (isSharedServerProfile(runtimeProfile) || isLoopbackBindHost(host)) return;
  throw new Error("Non-loopback CARGORUN_BIND_HOST requires CARGORUN_RUNTIME_PROFILE=local-lan or production-cloud");
}
