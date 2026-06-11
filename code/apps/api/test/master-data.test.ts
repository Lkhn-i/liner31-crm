import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CoreStore } from "../src/core/store.ts";
import { FileMasterDataStorePersistence } from "../src/master-data/persistence.ts";
import { MasterDataStore } from "../src/master-data/store.ts";

function actorPair() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { core, master, actor };
}

test("vehicles are tenant scoped", () => {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const demoLogin = core.login("admin@demo.local", "demo-admin-123");
  const secondLogin = core.login("admin@second.local", "second-admin-123");
  assert.ok(demoLogin);
  assert.ok(secondLogin);
  const demoActor = core.getActor(demoLogin.accessToken);
  const secondActor = core.getActor(secondLogin.accessToken);
  assert.ok(demoActor);
  assert.ok(secondActor);

  const demoVehicles = master.listVehicles(demoActor);
  const secondVehicles = master.listVehicles(secondActor);

  assert.equal(demoVehicles.some((vehicle) => vehicle.plateNumber === "А123ВС799"), true);
  assert.equal(demoVehicles.some((vehicle) => vehicle.plateNumber === "В222ВВ799"), false);
  assert.equal(secondVehicles.some((vehicle) => vehicle.plateNumber === "В222ВВ799"), true);
});

test("counterparty can have multiple points", () => {
  const { master, actor } = actorPair();
  const counterparty = master.createCounterparty(actor, { name: "ООО Точки", type: "customer" });
  const firstAddress = master.createAddress(actor, { originalText: "Москва, склад 1" });
  const secondAddress = master.createAddress(actor, { originalText: "Москва, склад 2" });

  master.createCounterpartyPoint(actor, { counterpartyId: counterparty.id, addressId: firstAddress.id, name: "Склад 1" });
  master.createCounterpartyPoint(actor, { counterpartyId: counterparty.id, addressId: secondAddress.id, name: "Склад 2" });

  const points = master.listCounterpartyPoints(actor).filter((point) => point.counterpartyId === counterparty.id);
  assert.equal(points.length, 2);
});

test("archived driver cannot be assigned", () => {
  const { master, actor } = actorPair();
  const driver = master.createDriver(actor, { fullName: "Архивный Водитель" });
  master.archiveDriver(actor, driver.id);

  const result = master.assertDriverAssignable(actor, driver.id);

  assert.equal(result.ok, false);
  assert.equal(result.code, "DRIVER_ARCHIVED");
});

test("vehicle can be linked to tracker later", () => {
  const { master, actor } = actorPair();
  const vehicle = master.createVehicle(actor, { plateNumber: "Т100ЕЕ799" });

  const updated = master.updateVehicle(actor, vehicle.id, { trackerId: "tracker_100" });

  assert.equal(updated?.trackerId, "tracker_100");
});

test("row import reports partial success with row errors", () => {
  const { master, actor } = actorPair();

  const job = master.importRows(actor, "vehicles", [
    { plateNumber: "М111ММ799", brand: "MAN", externalSystem: "1c", externalId: "veh-111" },
    { brand: "No plate" }
  ]);

  assert.equal(job.status, "partial_success");
  assert.equal(job.rowsSuccess, 1);
  assert.equal(job.rowsFailed, 1);
  assert.equal(job.errors[0]?.rowNumber, 2);
});

test("counterparty import upserts by external id and natural keys", () => {
  const { master, actor } = actorPair();

  const firstJob = master.importRows(actor, "counterparties", [
    { name: "ООО Контроль Дублей", type: "carrier", inn: "7712345678", kpp: "770101001", externalSystem: "1c", externalId: "carrier-1" },
    { name: "ООО Контроль Дублей обновлено", type: "carrier", inn: "7712345678", kpp: "770101001" },
    { name: "ООО Контроль Дублей обновлено", type: "carrier", externalSystem: "1c", externalId: "carrier-1" }
  ]);

  const matches = master.listCounterparties(actor, true).filter((item) => item.inn === "7712345678");
  const history = master.listCounterpartyHistory(actor, matches[0]!.id);

  assert.equal(firstJob.status, "success");
  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.name, "ООО Контроль Дублей обновлено");
  assert.equal(matches[0]?.externalIds["1c"], "carrier-1");
  assert.equal(history.some((event) => event.action === "dedup_upserted"), true);
  assert.throws(() => master.createCounterparty(actor, {
    name: "ООО Другая карточка того же перевозчика",
    type: "carrier",
    inn: "7712345678",
    kpp: "770101001"
  }), /Duplicate counterparty/);
});

test("counterparty export can be imported repeatedly without uncontrolled duplicates", () => {
  const { master, actor } = actorPair();
  master.createCounterparty(actor, {
    name: "ООО Экспортный Перевозчик",
    type: "carrier",
    externalIds: { erp: "carrier-export-1" }
  });

  const rows = master.exportRows(actor, "counterparties");
  const first = master.importRows(actor, "counterparties", rows);
  const second = master.importRows(actor, "counterparties", rows);
  const matches = master.listCounterparties(actor, true).filter((item) => item.name === "ООО Экспортный Перевозчик");

  assert.equal(first.status, "success");
  assert.equal(second.status, "success");
  assert.equal(matches.length, 1);
});

test("carrier card records history, block reasons and correction rules", () => {
  const { master, actor } = actorPair();
  const carrier = master.createCounterparty(actor, { name: "ООО История Перевозчика", type: "carrier" });
  const target = master.createCounterparty(actor, { name: "ООО Целевая Карточка", type: "carrier" });

  master.updateCounterparty(actor, carrier.id, { contactName: "Диспетчер" });
  master.blockCarrier(actor, carrier.id, { code: "documents_expired", comment: "Истекла доверенность" });
  master.addCarrierCorrectionRule(actor, carrier.id, {
    kind: "duplicate_card",
    action: "merge_into_existing",
    targetCounterpartyId: target.id,
    reason: "Ошибочно завели карточку по старому названию"
  });
  master.unblockCarrier(actor, carrier.id, { comment: "Документы обновлены" });

  const updated = master.getCounterparty(actor, carrier.id);
  const history = master.listCounterpartyHistory(actor, carrier.id).map((event) => event.action);

  assert.equal(updated?.status, "active");
  assert.equal(updated?.carrierProfile?.blockReasons[0]?.resolvedAt !== undefined, true);
  assert.equal(updated?.carrierProfile?.correctionRules[0]?.targetCounterpartyId, target.id);
  assert.deepEqual(history, [
    "created",
    "updated",
    "carrier_blocked",
    "carrier_correction_rule_added",
    "carrier_unblocked"
  ]);
});

test("export rows returns organization-scoped records", () => {
  const { master, actor } = actorPair();

  const rows = master.exportRows(actor, "drivers");

  assert.equal(rows.some((row) => row.fullName === "Иван Петров"), true);
  assert.equal(rows.every((row) => row.organizationId === actor.organization.id), true);
});

test("file-backed master-data store survives restart with created entities and import jobs", () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-master-data-"));
  const filePath = join(directory, "master-data-store.json");

  try {
    const core = new CoreStore();
    const first = new MasterDataStore({
      persistence: new FileMasterDataStorePersistence(filePath)
    });
    const login = core.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = core.getActor(login.accessToken);
    assert.ok(actor);

    const vehicle = first.createVehicle(actor, { plateNumber: "С500СС799", brand: "SCANIA" });
    const job = first.importRows(actor, "drivers", [
      { fullName: "Персистентный Водитель", phone: "+79995554433" }
    ]);

    const second = new MasterDataStore({
      persistence: new FileMasterDataStorePersistence(filePath)
    });
    const vehicles = second.listVehicles(actor);
    const importedDrivers = second.listDrivers(actor);
    const reloadedJob = second.importJobs.get(job.id);

    assert.equal(vehicles.some((item) => item.id === vehicle.id), true);
    assert.equal(importedDrivers.some((item) => item.fullName === "Персистентный Водитель"), true);
    assert.equal(reloadedJob?.rowsSuccess, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
