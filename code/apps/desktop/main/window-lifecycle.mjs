export function revealWindowIfNeeded(window, logger, reason) {
  if (!window || window.isDestroyed?.()) return false;
  if (window.isVisible?.()) return false;

  window.show?.();
  window.focus?.();
  logger?.info?.("Desktop main window shown", { reason });
  return true;
}

export function logWindowEvent(logger, eventName, details = {}) {
  logger?.info?.("Desktop window lifecycle event", {
    eventName,
    ...details
  });
}
