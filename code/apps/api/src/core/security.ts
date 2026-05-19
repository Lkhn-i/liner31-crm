import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function nowIso() {
  return new Date().toISOString();
}

export function minutesFromNow(minutes: number) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export function daysFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export function createToken(prefix: string) {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export function createId(prefix: string) {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, passwordHash: string) {
  const [salt, hash] = passwordHash.split(":");
  if (!salt || !hash) return false;
  const actual = Buffer.from(scryptSync(password, salt, 32).toString("hex"));
  const expected = Buffer.from(hash);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function safeCompare(left: string | undefined, right: string | undefined) {
  if (!left || !right) return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function stripPassword<T extends { passwordHash: string }>(user: T): Omit<T, "passwordHash"> {
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

export function sanitizeSensitivePayload<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => sanitizeSensitivePayload(item)) as T;
  if (!value || typeof value !== "object") return sanitizePrimitive(value) as T;

  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (isSensitiveKey(key)) return [key, maskSensitiveValue(item)];
    return [key, sanitizeSensitivePayload(item)];
  })) as T;
}

function sanitizePrimitive<T>(value: T): T {
  if (typeof value === "string" && value.length > 240) return `${value.slice(0, 240)}...` as T;
  return value;
}

function maskSensitiveValue(value: unknown) {
  if (typeof value === "string" && value.length > 0) {
    if (/base64/i.test(value)) return "[masked-base64]";
    return "***masked***";
  }
  if (typeof value === "number") return 0;
  if (typeof value === "boolean") return false;
  if (Array.isArray(value)) return value.map(() => "***masked***");
  if (value && typeof value === "object") return "***masked***";
  return value;
}

function isSensitiveKey(key: string) {
  return /password|secret|token|authorization|cookie|base64|credentials/i.test(key);
}
