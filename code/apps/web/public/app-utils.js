export function readConfiguredForm(form, fields) {
  const body = {};
  fields.forEach((field) => {
    const input = form.querySelector(`[name='${field.key}']`);
    if (!input) return;
    if (field.type === "number") {
      const numeric = toNumber(input.value);
      if (numeric !== undefined) body[field.key] = numeric;
      return;
    }
    const value = input.value.trim();
    if (value) body[field.key] = value;
  });
  return body;
}

export function buildQuery(params) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  });
  const raw = query.toString();
  return raw ? `?${raw}` : "";
}

export function toNumber(value) {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function toIsoValue(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function toDateValue(value) {
  if (!value) return undefined;
  return value;
}

export function toDateTimeLocal(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const tzOffset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
}

export function toDateInputValue(value) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ru-RU");
}

export function formatMoney(value, currency = "RUB") {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return "—";
  const normalizedCurrency = typeof currency === "string" && currency.trim() ? currency.trim().toUpperCase() : "RUB";

  try {
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: normalizedCurrency
    }).format(Number(value));
  } catch {
    return `${Number(value).toLocaleString("ru-RU")} ${normalizedCurrency}`;
  }
}

export function compactText(...values) {
  return values.filter(Boolean).join(" ").trim() || "—";
}

export function sanitizeLogPayload(payload) {
  if (Array.isArray(payload)) return payload.map(sanitizeLogPayload);
  if (!payload || typeof payload !== "object") {
    if (typeof payload === "string" && payload.length > 240) return `${payload.slice(0, 240)}…`;
    return payload;
  }

  return Object.fromEntries(Object.entries(payload).map(([key, value]) => {
    if (typeof value === "string" && value.length > 240) return [key, `${value.slice(0, 240)}…`];
    if (key === "base64" && typeof value === "string") return [key, `${value.slice(0, 60)}…`];
    return [key, sanitizeLogPayload(value)];
  }));
}

export function normalizeError(error) {
  if (error instanceof Error) return { message: error.message, status: error.status, payload: error.payload };
  return { message: String(error) };
}

export function parseCsvList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function compactObject(value) {
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== "");
  return entries.length ? Object.fromEntries(entries) : undefined;
}
