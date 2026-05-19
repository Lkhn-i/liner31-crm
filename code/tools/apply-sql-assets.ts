import { access } from "node:fs/promises";
import { spawn } from "node:child_process";

type AssetKind = "migrations" | "seeds";

const docker = process.env.CARGORUN_DOCKER_BIN ?? "docker";
const { assetKind, composeFile, envFile } = parseArgs(process.argv.slice(2));

await Promise.all([
  access(composeFile),
  access(assetKind === "migrations" ? "db/migrations" : "db/seeds")
]);

const assetDir = assetKind === "migrations" ? "migrations" : "seeds";
const label = assetKind === "migrations" ? "migration" : "seed";

await run([
  ...composeArgs(),
  "exec",
  "-T",
  "postgres",
  "sh",
  "-lc",
  [
    "set -eu",
    `dir="/docker-entrypoint-initdb.d/${assetDir}"`,
    "count=0",
    'for file in "$dir"/*.sql; do',
    '  [ -e "$file" ] || continue',
    `  echo "Applying ${label}: $file"`,
    '  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$file"',
    "  count=$((count + 1))",
    "done",
    `echo "Applied ${label} files: $count"`
  ].join("\n")
]);

function composeArgs() {
  const args = ["compose"];
  if (envFile) args.push("--env-file", envFile);
  args.push("-f", composeFile);
  return args;
}

function parseArgs(args: string[]) {
  const assetKind = args[0];
  if (assetKind !== "migrations" && assetKind !== "seeds") {
    throw new Error("Usage: node tools/apply-sql-assets.ts migrations|seeds [--compose <file>] [--env-file <file>]");
  }

  let composeFile = "docker-compose.yml";
  let envFile: string | undefined;

  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--compose") {
      composeFile = requiredValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === "--env-file") {
      envFile = requiredValue(args, index, arg);
      index += 1;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }

  return { assetKind, composeFile, envFile } as { assetKind: AssetKind; composeFile: string; envFile?: string };
}

function requiredValue(args: string[], index: number, option: string) {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${option} requires a value`);
  return value;
}

async function run(args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(docker, args, { cwd: process.cwd(), stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${docker} ${args.join(" ")} exited with code ${code}`));
    });
  });
}
