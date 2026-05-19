import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const OFFLINE_CACHE_VERSION = 1;
export const DEFAULT_OFFLINE_ORDER_LIMIT = 20;
export const OFFLINE_CACHE_FILE_NAME = "offline-cache.json";

export const masterDataResources = [
  ["vehicles", "/api/v1/master-data/vehicles"],
  ["trailers", "/api/v1/master-data/trailers"],
  ["drivers", "/api/v1/master-data/drivers"],
  ["counterparties", "/api/v1/master-data/counterparties"],
  ["addresses", "/api/v1/master-data/addresses"]
];

export async function buildOfflineCacheSnapshot(serverUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const cookieHeader = options.cookieHeader ?? "";
  const orderLimit = options.orderLimit ?? DEFAULT_OFFLINE_ORDER_LIMIT;
  const fetchedAt = options.now?.() ?? new Date().toISOString();

  const me = await fetchWebShellJson(serverUrl, "/api/v1/me", { fetchImpl, cookieHeader });
  const masterDataEntries = await Promise.all(masterDataResources.map(async ([key, path]) => {
    const payload = await fetchWebShellJson(serverUrl, path, { fetchImpl, cookieHeader });
    return [key, asDataArray(payload)];
  }));

  const ordersPayload = await fetchWebShellJson(serverUrl, "/api/v1/orders", { fetchImpl, cookieHeader });
  const recentOrders = sortRecentOrders(asDataArray(ordersPayload)).slice(0, orderLimit);
  const orderIds = recentOrders.map((order) => order.id).filter(Boolean);

  const documentEntries = await Promise.all(orderIds.map(async (orderId) => {
    const [documents, files] = await Promise.all([
      fetchOptionalDataArray(serverUrl, `/api/v1/documents/orders/${encodeURIComponent(orderId)}`, { fetchImpl, cookieHeader }),
      fetchOptionalDataArray(serverUrl, `/api/v1/documents/orders/${encodeURIComponent(orderId)}/files`, { fetchImpl, cookieHeader })
    ]);
    return {
      orderId,
      documents,
      files
    };
  }));

  return sanitizeOfflineSnapshot({
    version: OFFLINE_CACHE_VERSION,
    serverUrl: normalizeCacheServerUrl(serverUrl),
    fetchedAt,
    user: pickSafeUser(me?.user),
    organization: pickSafeOrganization(me?.organization),
    masterData: Object.fromEntries(masterDataEntries),
    recentOrders,
    documentsByOrder: Object.fromEntries(documentEntries.map((entry) => [entry.orderId, entry.documents])),
    documentFilesByOrder: Object.fromEntries(documentEntries.map((entry) => [entry.orderId, entry.files])),
    pendingMutations: []
  });
}

export async function fetchWebShellJson(serverUrl, path, options = {}) {
  assertReadOnlyCachePath(path);
  const fetchImpl = options.fetchImpl ?? fetch;
  const target = new URL(path, normalizeCacheServerUrl(serverUrl));
  const response = await fetchImpl(target, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(options.cookieHeader ? { cookie: options.cookieHeader } : {})
    }
  });

  if (response.status === 401) {
    throw new Error("Нет активной web-сессии. Откройте сервер, войдите в web UI и обновите офлайн-кэш.");
  }
  if (!response.ok) {
    throw new Error(`Не удалось обновить офлайн-кэш: GET ${path} вернул HTTP ${response.status}.`);
  }
  return await response.json();
}

export async function fetchOptionalDataArray(serverUrl, path, options = {}) {
  try {
    return asDataArray(await fetchWebShellJson(serverUrl, path, options));
  } catch (error) {
    if (/HTTP (403|404)/.test(error instanceof Error ? error.message : "")) return [];
    throw error;
  }
}

export async function readOfflineCache(filePath) {
  try {
    const raw = await readFile(filePath, "utf8");
    return sanitizeOfflineSnapshot(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function writeOfflineCache(filePath, snapshot) {
  const sanitized = sanitizeOfflineSnapshot(snapshot);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(sanitized, null, 2)}\n`, "utf8");
  return sanitized;
}

export async function getOfflineCacheStatus(filePath) {
  const snapshot = await readOfflineCache(filePath);
  if (!snapshot) {
    return {
      available: false,
      counts: emptyCounts()
    };
  }

  return {
    available: true,
    serverUrl: snapshot.serverUrl,
    fetchedAt: snapshot.fetchedAt,
    user: snapshot.user,
    organization: snapshot.organization,
    counts: countOfflineSnapshot(snapshot)
  };
}

export function createCookieHeader(cookies) {
  return cookies
    .filter((cookie) => cookie?.name && typeof cookie.value === "string")
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export function countOfflineSnapshot(snapshot) {
  const masterData = snapshot.masterData ?? {};
  const documentCount = Object.values(snapshot.documentsByOrder ?? {})
    .reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0), 0);
  const fileCount = Object.values(snapshot.documentFilesByOrder ?? {})
    .reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0), 0);
  return {
    vehicles: masterData.vehicles?.length ?? 0,
    trailers: masterData.trailers?.length ?? 0,
    drivers: masterData.drivers?.length ?? 0,
    counterparties: masterData.counterparties?.length ?? 0,
    addresses: masterData.addresses?.length ?? 0,
    orders: snapshot.recentOrders?.length ?? 0,
    documents: documentCount,
    files: fileCount
  };
}

export function sanitizeOfflineSnapshot(value) {
  return {
    version: value?.version === OFFLINE_CACHE_VERSION ? value.version : OFFLINE_CACHE_VERSION,
    serverUrl: normalizeCacheServerUrl(value?.serverUrl ?? "http://127.0.0.1:4200"),
    fetchedAt: typeof value?.fetchedAt === "string" ? value.fetchedAt : new Date(0).toISOString(),
    user: pickSafeUser(value?.user),
    organization: pickSafeOrganization(value?.organization),
    masterData: sanitizeMasterData(value?.masterData),
    recentOrders: Array.isArray(value?.recentOrders) ? value.recentOrders : [],
    documentsByOrder: sanitizeRecordOfArrays(value?.documentsByOrder),
    documentFilesByOrder: sanitizeRecordOfArrays(value?.documentFilesByOrder),
    pendingMutations: []
  };
}

export function assertReadOnlyCachePath(path) {
  const allowed = [
    "/api/v1/me",
    "/api/v1/orders",
    ...masterDataResources.map(([, resourcePath]) => resourcePath)
  ];
  if (allowed.includes(path)) return;
  if (/^\/api\/v1\/documents\/orders\/[^/]+$/.test(path)) return;
  if (/^\/api\/v1\/documents\/orders\/[^/]+\/files$/.test(path)) return;
  throw new Error(`Offline cache can only read allowlisted API paths, received: ${path}`);
}

function sortRecentOrders(orders) {
  return [...orders].sort((left, right) => {
    const leftTime = Date.parse(left.updatedAt ?? left.createdAt ?? left.date ?? "");
    const rightTime = Date.parse(right.updatedAt ?? right.createdAt ?? right.date ?? "");
    return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
  });
}

function asDataArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function sanitizeMasterData(value) {
  return {
    vehicles: Array.isArray(value?.vehicles) ? value.vehicles : [],
    trailers: Array.isArray(value?.trailers) ? value.trailers : [],
    drivers: Array.isArray(value?.drivers) ? value.drivers : [],
    counterparties: Array.isArray(value?.counterparties) ? value.counterparties : [],
    addresses: Array.isArray(value?.addresses) ? value.addresses : []
  };
}

function sanitizeRecordOfArrays(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, rows]) => key && Array.isArray(rows))
  );
}

function pickSafeUser(user) {
  if (!user || typeof user !== "object") return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roleIds: Array.isArray(user.roleIds) ? user.roleIds : []
  };
}

function pickSafeOrganization(organization) {
  if (!organization || typeof organization !== "object") return null;
  return {
    id: organization.id,
    name: organization.name
  };
}

function normalizeCacheServerUrl(value) {
  const url = new URL(value);
  url.username = "";
  url.password = "";
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function emptyCounts() {
  return {
    vehicles: 0,
    trailers: 0,
    drivers: 0,
    counterparties: 0,
    addresses: 0,
    orders: 0,
    documents: 0,
    files: 0
  };
}
