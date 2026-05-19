import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const docker = process.env.CARGORUN_DOCKER_BIN ?? "docker";
const volumeHelperImage = process.env.CARGORUN_BACKUP_HELPER_IMAGE ?? "alpine:3.20";
const options = parseArgs(process.argv.slice(2));
const backupRoot = process.env.CARGORUN_BACKUP_DIR ?? "var/backups";
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const targetDir = resolve(process.cwd(), backupRoot, `liner31-crm-${timestamp}`);
const postgresUser = process.env.POSTGRES_USER ?? "liner31";
const postgresDb = process.env.POSTGRES_DB ?? "liner31_crm";
const files = ["postgres.dump", "redis-dump.rdb", "minio-data.tar"];

await mkdir(targetDir, { recursive: true });

await runToFile([...composeArgs(), "exec", "-T", "postgres", "pg_dump", "-U", postgresUser, "-d", postgresDb, "-Fc"], join(targetDir, "postgres.dump"));
await run([...composeArgs(), "exec", "-T", "redis", "redis-cli", "SAVE"]);
await runToFile([...composeArgs(), "exec", "-T", "redis", "sh", "-lc", "cat /data/dump.rdb"], join(targetDir, "redis-dump.rdb"));
await runVolumeToFile("minio", "/data", join(targetDir, "minio-data.tar"));

if (options.includeAppData) {
  await runVolumeToFile("api", "/srv/liner31-crm-data", join(targetDir, "app-data.tar"));
  files.push("app-data.tar");
}

const manifest = {
  createdAt: new Date().toISOString(),
  profile: process.env.CARGORUN_RUNTIME_PROFILE ?? "local-dev",
  composeFile: options.composeFile,
  includeAppData: options.includeAppData,
  files,
  restore: options.includeAppData
    ? "CARGORUN_RESTORE_CONFIRM=restore npm run server:restore -- <backup-dir>"
    : "CARGORUN_RESTORE_CONFIRM=restore npm run office:restore -- <backup-dir>"
};

await writeFile(join(targetDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`backup created: ${targetDir}`);

function composeArgs() {
  const args = ["compose"];
  if (options.envFile) args.push("--env-file", options.envFile);
  args.push("-f", options.composeFile);
  return args;
}

function parseArgs(args: string[]) {
  let composeFile = "docker-compose.yml";
  let envFile: string | undefined;
  let includeAppData = false;

  for (let index = 0; index < args.length; index += 1) {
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
    if (arg === "--include-app-data") {
      includeAppData = true;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }

  return { composeFile, envFile, includeAppData };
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

async function runVolumeToFile(service: string, dir: string, file: string) {
  const containerId = await resolveContainerId(service);
  await runToFile(
    [
      "run",
      "--rm",
      "--volumes-from",
      containerId,
      "-e",
      `CARGORUN_VOLUME_DIR=${dir}`,
      volumeHelperImage,
      "sh",
      "-lc",
      'cd "$CARGORUN_VOLUME_DIR" && tar -cf - .'
    ],
    file
  );
}

async function resolveContainerId(service: string) {
  const output = await runCapture([...composeArgs(), "ps", "-q", service]);
  const containerId = output.trim().split(/\s+/)[0];
  if (!containerId) throw new Error(`Cannot resolve compose container id for service: ${service}`);
  return containerId;
}

async function runCapture(args: string[]) {
  return await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const child = spawn(docker, args, { cwd: process.cwd(), stdio: ["ignore", "pipe", "inherit"] });
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve(Buffer.concat(chunks).toString("utf8"));
      else reject(new Error(`${docker} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function runToFile(args: string[], file: string) {
  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(file);
    const child = spawn(docker, args, { cwd: process.cwd(), stdio: ["ignore", "pipe", "inherit"] });
    let exitCode: number | null = null;
    let outputClosed = false;

    const finish = () => {
      if (!outputClosed || exitCode === null) return;
      if (exitCode === 0) resolve();
      else reject(new Error(`${docker} ${args.join(" ")} exited with code ${exitCode}`));
    };

    child.stdout.pipe(output);
    output.on("error", reject);
    output.on("close", () => {
      outputClosed = true;
      finish();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      exitCode = code ?? 1;
      finish();
    });
  });
}
