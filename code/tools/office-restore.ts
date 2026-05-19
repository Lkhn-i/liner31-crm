import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const docker = process.env.CARGORUN_DOCKER_BIN ?? "docker";
const volumeHelperImage = process.env.CARGORUN_BACKUP_HELPER_IMAGE ?? "alpine:3.20";
const options = parseArgs(process.argv.slice(2));
const backupDir = resolve(options.backupDir ?? process.env.CARGORUN_RESTORE_DIR ?? "");
const postgresUser = process.env.POSTGRES_USER ?? "liner31";
const postgresDb = process.env.POSTGRES_DB ?? "liner31_crm";

if (!backupDir || backupDir === process.cwd()) {
  throw new Error("Usage: CARGORUN_RESTORE_CONFIRM=restore npm run office:restore -- <backup-dir>");
}

if (process.env.CARGORUN_RESTORE_CONFIRM !== "restore") {
  throw new Error("Refusing restore without CARGORUN_RESTORE_CONFIRM=restore");
}

const postgresDump = join(backupDir, "postgres.dump");
const redisDump = join(backupDir, "redis-dump.rdb");
const minioTar = join(backupDir, "minio-data.tar");
const appDataTar = join(backupDir, "app-data.tar");

const requiredFiles = [postgresDump, redisDump, minioTar];
if (options.includeAppData) requiredFiles.push(appDataTar);
await Promise.all(requiredFiles.map((file) => access(file)));

await runFromFile([...composeArgs(), "exec", "-T", "postgres", "pg_restore", "--clean", "--if-exists", "-U", postgresUser, "-d", postgresDb], postgresDump);
await run([...composeArgs(), "stop", "redis"]);
await run([...composeArgs(), "cp", redisDump, "redis:/data/dump.rdb"]);
await run([...composeArgs(), "start", "redis"]);
await restoreVolumeFromFile("minio", "/data", minioTar);

if (options.includeAppData) {
  await restoreVolumeFromFile("api", "/srv/liner31-crm-data", appDataTar);
}

console.log(`restore completed from: ${backupDir}`);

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
  let backupDir: string | undefined;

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
    if (arg === "--") continue;
    if (!backupDir) {
      backupDir = arg;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }

  return { composeFile, envFile, includeAppData, backupDir };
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

async function restoreVolumeFromFile(service: string, dir: string, file: string) {
  const containerId = await resolveContainerId(service);
  await runFromFile(
    [
      "run",
      "--rm",
      "--volumes-from",
      containerId,
      "-i",
      "-e",
      `CARGORUN_VOLUME_DIR=${dir}`,
      volumeHelperImage,
      "sh",
      "-lc",
      'mkdir -p "$CARGORUN_VOLUME_DIR" && find "$CARGORUN_VOLUME_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf {} + && tar -C "$CARGORUN_VOLUME_DIR" -xf -'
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

async function runFromFile(args: string[], file: string) {
  await new Promise<void>((resolve, reject) => {
    const input = createReadStream(file);
    const child = spawn(docker, args, { cwd: process.cwd(), stdio: ["pipe", "inherit", "inherit"] });
    input.pipe(child.stdin);
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${docker} ${args.join(" ")} exited with code ${code}`));
    });
  });
}
