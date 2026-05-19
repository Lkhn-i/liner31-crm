import type {
  AdapterPullResult,
  AdapterPushResult,
  DeliveryProvider,
  DeliveryProviderTestInput,
  DeliveryProviderTestResult,
  DeliverySendInput,
  DeliverySendResult,
  ExportEntityType,
  ImportEntityType,
  IntegrationAdapter,
  SyncSystem
} from "./types.ts";

type FetchLike = typeof fetch;

export class FileIntegrationAdapter implements IntegrationAdapter {
  kind = "file" as const;
  private inbound = new Map<string, Record<string, unknown>[]>();
  private outbound: Array<{
    systemId: string;
    entityType: ExportEntityType;
    rows: Record<string, unknown>[];
    reference: string;
  }> = [];

  seedInbound(systemId: string, entityType: ImportEntityType, rows: Record<string, unknown>[]) {
    this.inbound.set(key(systemId, entityType), structuredClone(rows));
  }

  async pull(system: SyncSystem, entityType: ImportEntityType): Promise<AdapterPullResult> {
    return {
      rows: structuredClone(this.inbound.get(key(system.id, entityType)) ?? [])
    };
  }

  async push(system: SyncSystem, entityType: ExportEntityType, rows: Record<string, unknown>[]): Promise<AdapterPushResult> {
    const reference = `file://${system.code}/${entityType}/${this.outbound.length + 1}`;
    this.outbound.push({
      systemId: system.id,
      entityType,
      rows: structuredClone(rows),
      reference
    });
    return {
      accepted: rows.length,
      reference
    };
  }

  listOutbound(systemId?: string) {
    return structuredClone(systemId ? this.outbound.filter((item) => item.systemId === systemId) : this.outbound);
  }
}

export class ApiIntegrationAdapter implements IntegrationAdapter {
  kind = "api" as const;
  private request: FetchLike;

  constructor(request: FetchLike = fetch) {
    this.request = request;
  }

  async pull(system: SyncSystem, entityType: ImportEntityType): Promise<AdapterPullResult> {
    const response = await this.request(new URL(`/import/${entityType}`, requireUrl(system.baseUrl)), {
      headers: buildSystemHeaders(system)
    });
    if (!response.ok) throw await toHttpError(response, `Failed to pull ${entityType} rows`);
    const body = await readJsonResponse(response);
    const rows = normalizeRows(body.rows ?? body.data ?? body);
    return { rows };
  }

  async push(system: SyncSystem, entityType: ExportEntityType, rows: Record<string, unknown>[]): Promise<AdapterPushResult> {
    const response = await this.request(new URL(`/export/${entityType}`, requireUrl(system.baseUrl)), {
      method: "POST",
      headers: {
        ...buildSystemHeaders(system),
        "content-type": "application/json"
      },
      body: JSON.stringify({ rows })
    });
    if (!response.ok) throw await toHttpError(response, `Failed to push ${entityType} rows`);
    const body = await readJsonResponse(response);
    return {
      accepted: typeof body.accepted === "number" ? body.accepted : rows.length,
      reference: typeof body.reference === "string" ? body.reference : response.url
    };
  }
}

export interface DeliveryProviderAdapter {
  test(provider: DeliveryProvider, input: DeliveryProviderTestInput): Promise<DeliveryProviderTestResult>;
  send(provider: DeliveryProvider, input: DeliverySendInput): Promise<DeliverySendResult>;
}

export class ApiDeliveryAdapter implements DeliveryProviderAdapter {
  private request: FetchLike;

  constructor(request: FetchLike = fetch) {
    this.request = request;
  }

  async test(provider: DeliveryProvider, input: DeliveryProviderTestInput): Promise<DeliveryProviderTestResult> {
    const checkedAt = nowIso();
    const response = await this.request(new URL("/test", requireUrl(provider.baseUrl)), {
      method: "POST",
      headers: {
        ...buildDeliveryHeaders(provider),
        "content-type": "application/json"
      },
      body: JSON.stringify({
        channel: provider.channel,
        recipient: input.recipient,
        subject: input.subject,
        title: input.title,
        body: input.body,
        simulateError: input.simulateError
      })
    });
    if (!response.ok) throw await toHttpError(response, `Failed to test ${provider.channel} delivery provider`);
    const body = await readJsonResponse(response);
    return {
      ok: body.ok !== false,
      status: body.ok === false ? "error" : "active",
      message: typeof body.message === "string" ? body.message : `Test ${provider.channel} delivery accepted`,
      checkedAt: typeof body.checkedAt === "string" ? body.checkedAt : checkedAt
    };
  }

  async send(provider: DeliveryProvider, input: DeliverySendInput): Promise<DeliverySendResult> {
    const response = await this.request(new URL("/send", requireUrl(provider.baseUrl)), {
      method: "POST",
      headers: {
        ...buildDeliveryHeaders(provider),
        "content-type": "application/json"
      },
      body: JSON.stringify({
        channel: provider.channel,
        recipient: input.recipient,
        subject: input.subject,
        title: input.title,
        body: input.body,
        idempotencyKey: input.idempotencyKey,
        simulateError: input.simulateError,
        metadata: input.metadata ?? {}
      })
    });
    if (!response.ok) throw await toHttpError(response, `Failed to send ${provider.channel} delivery`);
    const body = await readJsonResponse(response);
    return {
      providerMessageId: typeof body.providerMessageId === "string"
        ? body.providerMessageId
        : typeof body.messageId === "string"
          ? body.messageId
          : `dmsg_${Date.now()}`,
      message: typeof body.message === "string" ? body.message : `${provider.channel} delivery accepted`
    };
  }
}

function key(systemId: string, entityType: string) {
  return `${systemId}:${entityType}`;
}

function requireUrl(value?: string) {
  if (!value?.trim()) throw new Error("baseUrl is required");
  return value;
}

function buildSystemHeaders(system: SyncSystem) {
  const headers: Record<string, string> = {};
  if (system.authType === "token") {
    const tokenRef = system.secretRefs.token ?? stringSetting(system.settings, "tokenRef");
    if (tokenRef) headers.authorization = `Bearer ${tokenRef}`;
  }
  if (system.authType === "basic") {
    const username = stringSetting(system.settings, "username") ?? "integration";
    const passwordRef = system.secretRefs.password ?? stringSetting(system.settings, "passwordRef") ?? "secret-ref";
    headers.authorization = `Basic ${Buffer.from(`${username}:${passwordRef}`).toString("base64")}`;
  }
  return headers;
}

function buildDeliveryHeaders(provider: DeliveryProvider) {
  const headers: Record<string, string> = {};
  if (provider.authType === "token" && provider.secretRef) {
    headers.authorization = `Bearer ${provider.secretRef}`;
  }
  return headers;
}

function stringSetting(settings: Record<string, unknown>, keyName: string) {
  const value = settings[keyName];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function normalizeRows(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => row && typeof row === "object" && !Array.isArray(row) ? [structuredClone(row as Record<string, unknown>)] : []);
}

async function readJsonResponse(response: Response): Promise<Record<string, unknown>> {
  try {
    return await response.json() as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function toHttpError(response: Response, prefix: string) {
  const body = await readJsonResponse(response);
  const suffix = typeof body.message === "string"
    ? body.message
    : typeof body.error === "string"
      ? body.error
      : `${response.status} ${response.statusText}`.trim();
  return new Error(`${prefix}: ${suffix}`);
}

function nowIso() {
  return new Date().toISOString();
}
