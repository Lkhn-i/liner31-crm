import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import log from "electron-log/main";

export const SUPPORT_LOG_EXPORT_PREFIX = "liner31-crm-support-logs";

export function configureDesktopLogging(app, options = {}) {
  app.setAppLogsPath();
  const logsPath = app.getPath("logs");
  log.initialize?.();
  log.transports.file.level = options.fileLevel ?? process.env.CARGORUN_DESKTOP_LOG_LEVEL ?? "info";
  log.transports.file.fileName = "main.log";
  log.transports.file.maxSize = options.maxSize ?? 5 * 1024 * 1024;
  log.transports.console.level = app.isPackaged ? "warn" : "debug";
  log.info("Liner31 CRM desktop logging initialized", {
    appName: app.getName(),
    version: app.getVersion(),
    logsPath
  });
  return {
    logger: log,
    logsPath,
    mainLogPath: join(logsPath, "main.log")
  };
}

export async function appendDiagnosticsLog(app, payload) {
  const logsPath = app.getPath("logs");
  await mkdir(logsPath, { recursive: true });
  await writeFile(
    join(logsPath, "diagnostics.log"),
    `${JSON.stringify({ createdAt: new Date().toISOString(), ...payload })}\n`,
    { encoding: "utf8", flag: "a" }
  );
}

export async function exportSupportLogs(app, destinationDirectory) {
  const logsPath = app.getPath("logs");
  const exportDir = join(destinationDirectory, `${SUPPORT_LOG_EXPORT_PREFIX}-${timestampForFileName()}`);
  await mkdir(exportDir, { recursive: true });

  const copied = [];
  await mkdir(logsPath, { recursive: true });
  for (const entry of await readdir(logsPath, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = join(logsPath, entry.name);
    const target = join(exportDir, basename(entry.name));
    const redacted = redactSupportLogText(await readFile(source, "utf8"));
    await writeFile(target, redacted, "utf8");
    const info = await stat(target);
    copied.push({
      fileName: entry.name,
      bytes: info.size
    });
  }

  const manifest = {
    exportedAt: new Date().toISOString(),
    appName: app.getName(),
    appVersion: app.getVersion(),
    sourceLogsPath: logsPath,
    files: copied
  };
  await writeFile(join(exportDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return {
    ok: true,
    exportDir,
    fileCount: copied.length,
    manifest
  };
}

export function redactSupportLogText(value) {
  return String(value)
    .replace(/(authorization\s*:\s*bearer\s+)[^"',\s]+/gi, "$1[REDACTED]")
    .replace(/(password|пароль)(["':=\s]+)([^"',\s]+)/gi, "$1$2[REDACTED]")
    .replace(/(cookie|set-cookie|authorization|bearer|refreshToken|accessToken|token)(["':=\s]+)([^"',\s]+)/gi, "$1$2[REDACTED]")
    .replace(/(liner31_crm_web_session=)[^;,\s]+/gi, "$1[REDACTED]")
    .replace(/(liner31_crm_web_session=)[^;,\s]+/gi, "$1[REDACTED]");
}

function timestampForFileName() {
  return new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
}
