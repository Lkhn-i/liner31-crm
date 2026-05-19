import { readdir } from "node:fs/promises";
import { join } from "node:path";

async function list(dir: string) {
  return (await readdir(join(process.cwd(), dir))).filter((file) => file.endsWith(".sql")).sort();
}

const migrations = await list("db/migrations");
const seeds = await list("db/seeds");

console.log("Migrations:");
for (const migration of migrations) console.log(`- ${migration}`);

console.log("Seeds:");
for (const seed of seeds) console.log(`- ${seed}`);
