export async function runDesktopDiagnostics(options) {
  const checkedAt = new Date().toISOString();
  const connection = await options.checkConnection(options.serverUrl);
  const offline = await options.getOfflineStatus();
  const update = options.getUpdateStatus();
  const report = {
    ok: Boolean(connection.ok),
    checkedAt,
    desktop: options.desktop,
    serverUrl: connection.serverUrl ?? options.serverUrl,
    connection,
    offline,
    update,
    logs: {
      logsPath: options.logsPath
    }
  };
  return report;
}

export function formatDiagnosticsSummary(report) {
  const connection = report.connection?.ok
    ? `сервер доступен, API contract ${report.connection.contractVersion}`
    : `сервер недоступен: ${report.connection?.code ?? "UNKNOWN"}`;
  const offline = report.offline?.available
    ? `офлайн-кэш есть, заявок ${report.offline.counts.orders}`
    : "офлайн-кэш пуст";
  const update = report.update?.state === "not_configured"
    ? "обновления не настроены"
    : `обновления: ${report.update?.state}`;
  return `${connection}; ${offline}; ${update}; логи: ${report.logs?.logsPath ?? "-"}.`;
}
