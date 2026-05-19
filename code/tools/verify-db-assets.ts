import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

type SqlAsset = {
  file: string;
  index: number;
  text: string;
};

const failures: string[] = [];
const migrations = await readSqlAssets("db/migrations", true);
const seeds = await readSqlAssets("db/seeds", false);
const seedText = seeds.map((seed) => seed.text).join("\n");
const requiredSeedPermissions = [
  "users.read",
  "users.create",
  "roles.manage",
  "orders.read",
  "orders.create",
  "orders.update",
  "orders.assign",
  "orders.change_status",
  "master_data.read",
  "master_data.manage",
  "master_data.import",
  "master_data.export",
  "documents.read",
  "documents.manage",
  "finance.read",
  "reports.read",
  "integrations.manage"
];

if (migrations.length === 0) failures.push("db/migrations must contain at least one SQL migration");
if (seeds.length === 0) failures.push("db/seeds must contain at least one SQL seed");

migrations.forEach((migration, index) => {
  const expected = index + 1;
  if (migration.index !== expected) {
    failures.push(`${migration.file}: expected migration prefix ${String(expected).padStart(4, "0")}`);
  }
  if (!/create\s+(schema|table|index|unique\s+index|extension)\s+/i.test(migration.text)) {
    failures.push(`${migration.file}: migration should declare schema objects explicitly`);
  }
});

for (const seed of seeds) {
  if (!/(insert|update|select)\s+/i.test(seed.text)) {
    failures.push(`${seed.file}: seed should contain SQL data statements`);
  }
}

if (!seeds.some((seed) => /on\s+conflict/i.test(seed.text))) {
  failures.push("At least one seed should be idempotent with ON CONFLICT");
}

for (const permission of requiredSeedPermissions) {
  if (!seedText.includes(`'${permission}'`)) {
    failures.push(`db/seeds must include required permission '${permission}'`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(`db assets ok: ${migrations.length} migrations, ${seeds.length} seeds`);

async function readSqlAssets(dir: string, requireNumericPrefix: boolean): Promise<SqlAsset[]> {
  const files = (await readdir(join(process.cwd(), dir)))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const assets: SqlAsset[] = [];
  for (const file of files) {
    const match = file.match(/^(\d{4})_[a-z0-9_]+\.sql$/);
    if (requireNumericPrefix && !match) {
      failures.push(`${dir}/${file}: expected name like 0001_name.sql`);
      continue;
    }
    const text = await readFile(join(process.cwd(), dir, file), "utf8");
    if (!text.trim()) failures.push(`${dir}/${file}: SQL file is empty`);
    assets.push({
      file: `${dir}/${file}`,
      index: match ? Number(match[1]) : assets.length + 1,
      text
    });
  }
  return assets;
}
