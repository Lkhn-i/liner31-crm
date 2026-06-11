import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SUPPORTED_SCRIPTS = new Set([
  "lint",
  "test",
  "test:lan",
  "lan:scenario",
  "db:verify",
  "db:seed:check",
  "migrate:list",
  "health:local",
  "server:config",
  "server:config:local"
]);

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJsonPath = resolve(rootDir, "package.json");

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function usage(message) {
  if (message) {
    console.error(message);
    console.error("");
  }

  console.error(
    [
      "Usage: node tools/codex-check.mjs <script> [-- <extra args>]",
      "",
      "Supported scripts:",
      ...Array.from(SUPPORTED_SCRIPTS).sort().map((scriptName) => `- ${scriptName}`)
    ].join("\n")
  );
  process.exit(1);
}

function parseArgs(argv) {
  const scriptName = argv[0];

  if (!scriptName) usage();

  const separatorIndex = argv.indexOf("--");
  const unexpectedArgs = separatorIndex === -1 ? argv.slice(1) : argv.slice(1, separatorIndex);
  if (unexpectedArgs.length > 0) {
    usage(`Unexpected arguments before '--': ${unexpectedArgs.join(" ")}`);
  }

  const extraArgs = separatorIndex === -1 ? [] : argv.slice(separatorIndex + 1);
  return { scriptName, extraArgs };
}

async function loadScript(scriptName) {
  const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const command = packageJson.scripts?.[scriptName];

  if (!command) {
    throw new Error(`Script '${scriptName}' is not defined in package.json.`);
  }

  if (/\bnpm\b/.test(command)) {
    throw new Error(`Script '${scriptName}' uses npm recursion and is intentionally not supported by this runner.`);
  }

  return command;
}

async function main() {
  const { scriptName, extraArgs } = parseArgs(process.argv.slice(2));

  if (!SUPPORTED_SCRIPTS.has(scriptName)) {
    usage(`Unsupported script '${scriptName}'.`);
  }

  const command = await loadScript(scriptName);
  const shellCommand = extraArgs.length > 0
    ? `${command} ${extraArgs.map(shellQuote).join(" ")}`
    : command;

  const child = spawn(
    "/bin/sh",
    [
      "-lc",
      `node() { ${shellQuote(process.execPath)} "$@"; }\n${shellCommand}`
    ],
    {
      cwd: rootDir,
      stdio: "inherit",
      env: process.env
    }
  );

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }

    process.exit(code ?? 1);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
