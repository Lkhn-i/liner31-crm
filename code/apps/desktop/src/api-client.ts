import type { PublicApiContract } from "../../../packages/shared/src/api-contract.ts";

export type DesktopLoginInput = {
  email: string;
  password: string;
  deviceId: string;
  deviceLabel?: string;
};

export type DesktopSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: Record<string, unknown>;
  organization: Record<string, unknown>;
  permissions: string[];
};

export type DesktopTokenStore = {
  read(): DesktopSession | null | Promise<DesktopSession | null>;
  write(session: DesktopSession): void | Promise<void>;
  clear(): void | Promise<void>;
};

export type DesktopApiClientOptions = {
  apiBase: string;
  tokenStore: DesktopTokenStore;
  fetchImpl?: typeof fetch;
};

export class InMemoryDesktopTokenStore implements DesktopTokenStore {
  private session: DesktopSession | null = null;

  read() {
    return this.session ? structuredClone(this.session) : null;
  }

  write(session: DesktopSession) {
    this.session = structuredClone(session);
  }

  clear() {
    this.session = null;
  }
}

export class DesktopApiClient {
  private readonly apiBase: string;
  private readonly tokenStore: DesktopTokenStore;
  private readonly fetchImpl: typeof fetch;

  constructor(options: DesktopApiClientOptions) {
    this.apiBase = normalizeApiBase(options.apiBase);
    this.tokenStore = options.tokenStore;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async getContract(): Promise<PublicApiContract> {
    return await this.request<PublicApiContract>("/api/v1/client/contract", { auth: false });
  }

  async login(input: DesktopLoginInput): Promise<Omit<DesktopSession, "accessToken" | "refreshToken">> {
    const session = await this.request<DesktopSession>("/api/v1/auth/login", {
      auth: false,
      method: "POST",
      body: {
        email: input.email,
        password: input.password,
        clientType: "desktop",
        deviceId: input.deviceId,
        deviceLabel: input.deviceLabel ?? "desktop-client"
      }
    });
    await this.tokenStore.write(session);
    return stripSessionTokens(session);
  }

  async me() {
    return await this.request("/api/v1/me");
  }

  async logout() {
    try {
      await this.request("/api/v1/auth/logout", { method: "POST" });
    } finally {
      await this.tokenStore.clear();
    }
  }

  async request<T = unknown>(
    path: string,
    options: {
      method?: string;
      body?: Record<string, unknown>;
      auth?: boolean;
      retryOnUnauthorized?: boolean;
    } = {}
  ): Promise<T> {
    const response = await this.fetchJson(path, options);
    if (response.status === 401 && options.auth !== false && options.retryOnUnauthorized !== false) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        const retry = await this.fetchJson(path, { ...options, retryOnUnauthorized: false });
        return parseApiResponse<T>(retry, path);
      }
      await this.tokenStore.clear();
    }
    return parseApiResponse<T>(response, path);
  }

  private async refreshSession() {
    const session = await this.tokenStore.read();
    if (!session?.refreshToken) return null;
    const response = await this.fetchImpl(new URL("/api/v1/auth/refresh", this.apiBase), {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({ refreshToken: session.refreshToken })
    });
    if (!response.ok) return null;
    const refreshed = await response.json() as DesktopSession;
    await this.tokenStore.write(refreshed);
    return refreshed;
  }

  private async fetchJson(path: string, options: { method?: string; body?: Record<string, unknown>; auth?: boolean }) {
    assertApiPath(path);
    const session = options.auth === false ? null : await this.tokenStore.read();
    return await this.fetchImpl(new URL(path, this.apiBase), {
      method: options.method ?? "GET",
      headers: {
        ...(options.body ? { "content-type": "application/json; charset=utf-8" } : {}),
        ...(session?.accessToken ? { authorization: `Bearer ${session.accessToken}` } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  }
}

function stripSessionTokens(session: DesktopSession): Omit<DesktopSession, "accessToken" | "refreshToken"> {
  const { accessToken: _accessToken, refreshToken: _refreshToken, ...safeSession } = session;
  return safeSession;
}

function normalizeApiBase(value: string) {
  const url = new URL(value);
  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function assertApiPath(path: string) {
  if (path.startsWith("/api/")) return;
  throw new Error(`DesktopApiClient only calls API routes, received path: ${path}`);
}

async function parseApiResponse<T>(response: Response, path: string): Promise<T> {
  const raw = response.status === 204 ? "" : await response.text();
  const payload = raw ? JSON.parse(raw) : null;
  if (response.ok) return payload as T;
  const message = payload?.error?.message ?? `HTTP ${response.status} for ${path}`;
  const error = new Error(message);
  Object.assign(error, { status: response.status, payload });
  throw error;
}
