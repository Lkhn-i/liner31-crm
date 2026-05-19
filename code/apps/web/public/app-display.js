import { displayLabels } from "./app-catalogs.js";

export function renderStatusBadge(value, tone = "info") {
  return `<span class="status-badge ${escapeHtml(tone)}">${escapeHtml(displayLabel(value))}</span>`;
}

export function displayLabel(value) {
  if (value === null || value === undefined || value === "") return "—";
  const key = String(value);
  return displayLabels[key] || key;
}

export function cleanOperationalText(value) {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  const replacements = {
    "No telemetry points for order in requested period": "Нет точек телематики по заявке за выбранный период",
    "No telemetry points for vehicle in requested period": "Нет точек телематики по машине за выбранный период",
    "FMS service window completed": "Сервисное окно завершено",
    "Stage 25 STO canonical": "СТО Южный пост",
    "Stage 25 STO": "СТО Северный пост",
    "Stage 25 canonical work": "Плановое ТО",
    "Stage 25 smoke work": "Проверка ходовой",
    "Stage 25 smoke request canonical": "Повторная заявка водителя",
    "Stage 25 smoke request": "Заявка водителя"
  };
  return replacements[text] || text;
}

export function formatEventAction(value) {
  if (value === null || value === undefined || value === "") return "—";
  const key = String(value);
  const actions = {
    "auth.password_reset_completed": "Сброс пароля завершен",
    "report.job_completed": "Отчет сформирован",
    "tracking.diagnostic": "Диагностика мониторинга",
    tracking: "Мониторинг",
    diagnostic: "Диагностика"
  };
  if (actions[key]) return actions[key];
  const label = displayLabel(key);
  if (label !== key) return label;
  return key.replaceAll(".", " ").replaceAll("_", " ");
}

export function sanitizeApiPayload(value) {
  if (Array.isArray(value)) return value.map((item) => sanitizeApiPayload(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, sanitizeApiPayload(entry)]));
  }
  if (typeof value === "string") {
    const cleaned = cleanOperationalText(value);
    const label = displayLabel(cleaned);
    return label !== cleaned ? label : cleaned;
  }
  return value;
}

export function statusTone(value) {
  if (["active", "completed", "approved", "paid", "signed", "enabled", "success", "connected", "on_time", "accepted", "resolved", "free", "available_until", "delivered", "sent", "available", "winner", "selected", "carrier_selected", "converted", "assigned", "released", "passed", "replayed", "read"].includes(value)) return "success";
  if (["warning", "draft", "queued", "pending", "at_risk", "ready", "busy", "service_window", "partial_success", "maintenance", "planned", "in_work", "in_progress", "in_transit", "titles_prepared", "created", "searching_transport", "responses_received", "shortlisted", "reserved", "auction_bid", "price_offer", "open", "in_service", "quality_check", "paused", "sent_stub", "suppressed_quiet_hours", "trial", "trialing", "grace"].includes(value)) return "warning";
  if (["error", "failed", "cancelled", "blocked", "overdue", "late", "rejected", "inactive", "disabled", "archived", "not_configured", "offline", "degraded", "long_stop", "route_deviation", "withdrawn", "blocked", "expired", "suspended"].includes(value)) return "danger";
  return "info";
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("\n", " ");
}
