const { appendFileSync, mkdirSync } = require("node:fs");
const { homedir } = require("node:os");
const { dirname, join } = require("node:path");
const { pathToFileURL } = require("node:url");

const bootstrapLogPath = join(homedir(), "Library", "Logs", "Liner31 CRM", "bootstrap.log");

function writeBootstrapLog(message, error) {
  try {
    mkdirSync(dirname(bootstrapLogPath), { recursive: true });
    appendFileSync(
      bootstrapLogPath,
      `${new Date().toISOString()} ${message}${error ? ` ${formatError(error)}` : ""}\n`,
      "utf8"
    );
  } catch {
    // Ignore emergency logger failures; Electron should continue startup.
  }
}

function formatError(error) {
  if (error && typeof error === "object" && "stack" in error) {
    return String(error.stack);
  }
  return String(error);
}

process.on("uncaughtException", (error) => {
  writeBootstrapLog("uncaughtException", error);
  throw error;
});

process.on("unhandledRejection", (error) => {
  writeBootstrapLog("unhandledRejection", error);
});

writeBootstrapLog("bootstrap starting");

import(pathToFileURL(join(__dirname, "main.mjs")).href)
  .then(() => {
    writeBootstrapLog("main module imported");
  })
  .catch((error) => {
    writeBootstrapLog("main module import failed", error);
    process.exitCode = 1;
  });
