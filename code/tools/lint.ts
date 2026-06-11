import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = process.cwd();
const ignored = new Set(["node_modules", ".git", "var", "dist", "coverage", ".liner31-crm-data"]);
const checkedExtensions = [".ts", ".js", ".mjs", ".cjs", ".json", ".md", ".yml", ".yaml", ".sql", ".css", ".html"];
const requiredFiles = [
  "package.json",
  "docker-compose.yml",
  ".env.example",
  "apps/api/src/index.ts",
  "apps/web/server.ts",
  "apps/mobile/server.ts",
  "packages/shared/src/contracts.ts",
  "db/migrations/0001_core.sql",
  "db/seeds/0001_seed_core.sql"
];

const failures: string[] = [];

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(fullPath));
    else files.push(fullPath);
  }
  return files;
}

function shouldCheck(path: string) {
  return checkedExtensions.some((ext) => path.endsWith(ext));
}

for (const file of requiredFiles) {
  try {
    await readFile(join(root, file), "utf8");
  } catch {
    failures.push(`Missing required file: ${file}`);
  }
}

for (const file of (await walk(root)).filter(shouldCheck)) {
  const text = await readFile(file, "utf8");
  const rel = relative(root, file);
  if (!text.endsWith("\n")) failures.push(`${rel}: missing final newline`);
  text.split("\n").forEach((line, index) => {
    if (/[ \t]+$/.test(line)) failures.push(`${rel}:${index + 1}: trailing whitespace`);
  });
  if (file.endsWith(".json")) {
    try {
      JSON.parse(text);
    } catch (error) {
      failures.push(`${rel}: invalid JSON: ${(error as Error).message}`);
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("lint ok");
