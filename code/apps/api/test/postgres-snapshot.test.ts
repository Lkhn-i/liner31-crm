import test from "node:test";
import assert from "node:assert/strict";
import {
  PostgresSnapshotPersistence,
  jsonbLiteral,
  sqlString,
  type SyncSqlRunner
} from "../src/runtime/postgres-snapshot.ts";
import { resolveCoreStoreMode } from "../src/core/persistence.ts";
import { resolveMasterDataStoreMode } from "../src/master-data/persistence.ts";
import { resolveTmsStoreMode } from "../src/tms/persistence.ts";
import { resolveReportJobRepositoryMode } from "../src/reports/jobs.ts";

test("PostgreSQL snapshot persistence saves and loads JSON through one runtime table", () => {
  const runner = new FakeRunner();
  const persistence = new PostgresSnapshotPersistence<{ rows: Array<{ id: string; note: string }> }>({
    key: "core",
    runner
  });

  persistence.save({
    rows: [
      {
        id: "row_1",
        note: "quote ' and dollar $cr_json_0$ markers"
      }
    ]
  });

  const loaded = persistence.load();
  assert.equal(loaded?.rows[0].id, "row_1");
  assert.equal(loaded?.rows[0].note.includes("dollar"), true);
  assert.equal(runner.commands.some((sql) => sql.includes("cargorun.runtime_snapshots")), true);
});

test("runtime store mode resolvers accept postgres aliases", () => {
  assert.equal(resolveCoreStoreMode({ CARGORUN_CORE_STORE_MODE: "postgres" } as NodeJS.ProcessEnv), "postgres");
  assert.equal(resolveMasterDataStoreMode({ CARGORUN_MASTER_DATA_STORE_MODE: "postgresql" } as NodeJS.ProcessEnv), "postgres");
  assert.equal(resolveTmsStoreMode({ CARGORUN_TMS_STORE_MODE: "pg" } as NodeJS.ProcessEnv), "postgres");
  assert.equal(resolveReportJobRepositoryMode({ CARGORUN_REPORT_JOBS_STORE: "postgres" } as NodeJS.ProcessEnv), "postgres");
});

test("SQL literal helpers escape strings and choose a safe dollar quote tag", () => {
  assert.equal(sqlString("core's"), "'core''s'");
  const literal = jsonbLiteral(JSON.stringify({ value: "$cr_json_0$" }));
  assert.equal(literal.startsWith("$cr_json_1$"), true);
  assert.equal(literal.endsWith("$cr_json_1$::jsonb"), true);
});

class FakeRunner implements SyncSqlRunner {
  commands: string[] = [];
  rows = new Map<string, string>();

  run(sql: string) {
    this.commands.push(sql);
    if (/select snapshot::text/i.test(sql)) {
      const key = sql.match(/where key = '([^']+)'/i)?.[1];
      return key ? this.rows.get(key) ?? "" : "";
    }
    if (/insert into cargorun\.runtime_snapshots/i.test(sql)) {
      const key = sql.match(/values\s+\('([^']+)'/i)?.[1];
      const json = sql.match(/\$(cr_json_\d+)\$([\s\S]*)\$\1\$::jsonb/)?.[2];
      if (key && json) this.rows.set(key, json);
    }
    return "";
  }
}
