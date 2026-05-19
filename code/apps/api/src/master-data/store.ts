import type { Actor } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import {
  createDefaultMasterDataStorePersistence,
  type MasterDataStorePersistence,
  type MasterDataStoreSnapshot
} from "./persistence.ts";
import type {
  Address,
  Counterparty,
  CounterpartyPoint,
  Coupling,
  Driver,
  Geofence,
  ImportEntityType,
  ImportJob,
  ImportRow,
  ImportRowError,
  MasterEntityName,
  MasterStatus,
  Trailer,
  TransportColumn,
  Vehicle,
  VehicleGroup
} from "./types.ts";

type MasterMap<T extends { id: string }> = Map<string, T>;

export class MasterDataStore {
  vehicles: MasterMap<Vehicle> = new Map();
  trailers: MasterMap<Trailer> = new Map();
  drivers: MasterMap<Driver> = new Map();
  vehicleGroups: MasterMap<VehicleGroup> = new Map();
  transportColumns: MasterMap<TransportColumn> = new Map();
  couplings: MasterMap<Coupling> = new Map();
  counterparties: MasterMap<Counterparty> = new Map();
  addresses: MasterMap<Address> = new Map();
  counterpartyPoints: MasterMap<CounterpartyPoint> = new Map();
  geofences: MasterMap<Geofence> = new Map();
  importJobs: MasterMap<ImportJob> = new Map();
  private persistence: MasterDataStorePersistence;

  constructor(options: { persistence?: MasterDataStorePersistence } = {}) {
    this.persistence = options.persistence ?? createDefaultMasterDataStorePersistence();
    const snapshot = this.persistence.load();
    if (snapshot) {
      this.loadSnapshot(snapshot);
      return;
    }
    this.seed();
    this.persist();
  }

  seed() {
    const actor = { organization: { id: "org_demo" } } as Actor;
    const secondActor = { organization: { id: "org_second" } } as Actor;
    const group = this.createVehicleGroup(actor, { name: "Основная группа" });
    const column = this.createTransportColumn(actor, { name: "Колонна 1" });
    const vehicle = this.createVehicle(actor, {
      plateNumber: "А123ВС799",
      brand: "KAMAZ",
      model: "5490",
      vehicleType: "tractor",
      capacityKg: 20000,
      volumeM3: 82,
      groupId: group.id,
      columnId: column.id,
      externalIds: { "1c": "veh-demo-1" }
    });
    const trailer = this.createTrailer(actor, {
      plateNumber: "Р777РР799",
      trailerType: "semi_trailer",
      capacityKg: 20000,
      volumeM3: 90
    });
    const driver = this.createDriver(actor, {
      fullName: "Иван Петров",
      phone: "+79990000001",
      licenseNumber: "77 77 123456",
      userId: "usr_demo_driver",
      externalIds: { "1c": "drv-demo-1" }
    });
    this.createCoupling(actor, {
      vehicleId: vehicle.id,
      trailerId: trailer.id,
      driverId: driver.id
    });
    const counterparty = this.createCounterparty(actor, {
      name: "ООО Грузоотправитель",
      inn: "7700000000",
      type: "customer"
    });
    const address = this.createAddress(actor, {
      originalText: "Москва, Тверская улица, 1",
      normalizedText: "г Москва, ул Тверская, д 1",
      lat: 55.757,
      lon: 37.615,
      confidence: 0.9,
      source: "manual"
    });
    this.createCounterpartyPoint(actor, {
      counterpartyId: counterparty.id,
      name: "Склад Москва",
      addressId: address.id,
      contactName: "Склад",
      contactPhone: "+79990000002"
    });
    this.createVehicle(secondActor, {
      plateNumber: "В222ВВ799",
      brand: "ГАЗ",
      model: "Next",
      externalIds: { "1c": "veh-second-1" }
    });
  }

  listVehicles(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.vehicles, actor, includeArchived);
  }

  createVehicle(actor: Actor, input: Partial<Vehicle> & { plateNumber: string }) {
    if (!input.plateNumber) throw new Error("plateNumber is required");
    this.assertUniquePlate(this.vehicles, actor.organization.id, input.plateNumber);
    const vehicle = this.withBase<Vehicle>(actor, {
      plateNumber: input.plateNumber,
      vin: input.vin,
      brand: input.brand,
      model: input.model,
      vehicleType: input.vehicleType,
      capacityKg: input.capacityKg,
      volumeM3: input.volumeM3,
      trackerId: input.trackerId,
      groupId: input.groupId,
      columnId: input.columnId,
      externalIds: input.externalIds ?? {}
    }, "veh");
    this.vehicles.set(vehicle.id, vehicle);
    this.persist();
    return vehicle;
  }

  updateVehicle(actor: Actor, id: string, patch: Partial<Vehicle>) {
    return this.patchEntity(this.vehicles, actor, id, patch);
  }

  archiveVehicle(actor: Actor, id: string) {
    return this.archiveEntity(this.vehicles, actor, id);
  }

  assertVehicleAssignable(actor: Actor, id: string) {
    const vehicle = this.vehicles.get(id);
    if (!vehicle || vehicle.organizationId !== actor.organization.id) {
      return { ok: false, code: "VEHICLE_NOT_FOUND", message: "Vehicle not found" };
    }
    if (vehicle.status === "archived") {
      return { ok: false, code: "VEHICLE_ARCHIVED", message: "Archived vehicle cannot be assigned" };
    }
    if (vehicle.status !== "active") {
      return { ok: false, code: "VEHICLE_NOT_ACTIVE", message: `Vehicle status is ${vehicle.status}` };
    }
    return { ok: true, code: "OK", message: "Vehicle can be assigned" };
  }

  listTrailers(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.trailers, actor, includeArchived);
  }

  createTrailer(actor: Actor, input: Partial<Trailer> & { plateNumber: string }) {
    if (!input.plateNumber) throw new Error("plateNumber is required");
    this.assertUniquePlate(this.trailers, actor.organization.id, input.plateNumber);
    const trailer = this.withBase<Trailer>(actor, {
      plateNumber: input.plateNumber,
      trailerType: input.trailerType,
      capacityKg: input.capacityKg,
      volumeM3: input.volumeM3,
      externalIds: input.externalIds ?? {}
    }, "trl");
    this.trailers.set(trailer.id, trailer);
    this.persist();
    return trailer;
  }

  updateTrailer(actor: Actor, id: string, patch: Partial<Trailer>) {
    return this.patchEntity(this.trailers, actor, id, patch);
  }

  archiveTrailer(actor: Actor, id: string) {
    return this.archiveEntity(this.trailers, actor, id);
  }

  assertTrailerAssignable(actor: Actor, id: string) {
    const trailer = this.trailers.get(id);
    if (!trailer || trailer.organizationId !== actor.organization.id) {
      return { ok: false, code: "TRAILER_NOT_FOUND", message: "Trailer not found" };
    }
    if (trailer.status === "archived") {
      return { ok: false, code: "TRAILER_ARCHIVED", message: "Archived trailer cannot be assigned" };
    }
    if (trailer.status !== "active") {
      return { ok: false, code: "TRAILER_NOT_ACTIVE", message: `Trailer status is ${trailer.status}` };
    }
    return { ok: true, code: "OK", message: "Trailer can be assigned" };
  }

  listDrivers(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.drivers, actor, includeArchived);
  }

  createDriver(actor: Actor, input: Partial<Driver> & { fullName: string }) {
    if (!input.fullName) throw new Error("fullName is required");
    const driver = this.withBase<Driver>(actor, {
      fullName: input.fullName,
      phone: input.phone,
      licenseNumber: input.licenseNumber,
      userId: input.userId,
      externalIds: input.externalIds ?? {}
    }, "drv");
    this.drivers.set(driver.id, driver);
    this.persist();
    return driver;
  }

  updateDriver(actor: Actor, id: string, patch: Partial<Driver>) {
    return this.patchEntity(this.drivers, actor, id, patch);
  }

  archiveDriver(actor: Actor, id: string) {
    return this.archiveEntity(this.drivers, actor, id);
  }

  assertDriverAssignable(actor: Actor, id: string) {
    const driver = this.drivers.get(id);
    if (!driver || driver.organizationId !== actor.organization.id) {
      return { ok: false, code: "DRIVER_NOT_FOUND", message: "Driver not found" };
    }
    if (driver.status === "archived") {
      return { ok: false, code: "DRIVER_ARCHIVED", message: "Archived driver cannot be assigned" };
    }
    if (driver.status !== "active") {
      return { ok: false, code: "DRIVER_NOT_ACTIVE", message: `Driver status is ${driver.status}` };
    }
    return { ok: true, code: "OK", message: "Driver can be assigned" };
  }

  listVehicleGroups(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.vehicleGroups, actor, includeArchived);
  }

  createVehicleGroup(actor: Actor, input: { name: string }) {
    if (!input.name) throw new Error("name is required");
    const group: VehicleGroup = this.withSimple(actor, input.name, "vgrp");
    this.vehicleGroups.set(group.id, group);
    this.persist();
    return group;
  }

  listTransportColumns(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.transportColumns, actor, includeArchived);
  }

  createTransportColumn(actor: Actor, input: { name: string; dispatcherUserId?: string }) {
    if (!input.name) throw new Error("name is required");
    const at = nowIso();
    const column: TransportColumn = {
      id: createId("col"),
      organizationId: actor.organization.id,
      name: input.name,
      dispatcherUserId: input.dispatcherUserId,
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.transportColumns.set(column.id, column);
    this.persist();
    return column;
  }

  listCouplings(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.couplings, actor, includeArchived);
  }

  createCoupling(actor: Actor, input: { vehicleId: string; trailerId?: string; driverId?: string; validFrom?: string; validTo?: string }) {
    this.assertOwned(this.vehicles, actor, input.vehicleId, "Vehicle");
    if (input.trailerId) this.assertOwned(this.trailers, actor, input.trailerId, "Trailer");
    if (input.driverId) this.assertOwned(this.drivers, actor, input.driverId, "Driver");
    const assignability = input.driverId ? this.assertDriverAssignable(actor, input.driverId) : { ok: true };
    if (!assignability.ok) throw new Error(assignability.message);
    const at = nowIso();
    const coupling: Coupling = {
      id: createId("cpl"),
      organizationId: actor.organization.id,
      vehicleId: input.vehicleId,
      trailerId: input.trailerId,
      driverId: input.driverId,
      validFrom: input.validFrom,
      validTo: input.validTo,
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.couplings.set(coupling.id, coupling);
    this.persist();
    return coupling;
  }

  listCounterparties(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.counterparties, actor, includeArchived);
  }

  createCounterparty(actor: Actor, input: Partial<Counterparty> & { name: string; type: Counterparty["type"] }) {
    if (!input.name) throw new Error("name is required");
    const counterparty = this.withBase<Counterparty>(actor, {
      name: input.name,
      inn: input.inn,
      kpp: input.kpp,
      type: input.type,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      externalIds: input.externalIds ?? {}
    }, "cnt");
    this.counterparties.set(counterparty.id, counterparty);
    this.persist();
    return counterparty;
  }

  updateCounterparty(actor: Actor, id: string, patch: Partial<Counterparty>) {
    return this.patchEntity(this.counterparties, actor, id, patch);
  }

  archiveCounterparty(actor: Actor, id: string) {
    return this.archiveEntity(this.counterparties, actor, id);
  }

  listAddresses(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.addresses, actor, includeArchived);
  }

  createAddress(actor: Actor, input: Partial<Address> & { originalText: string; normalizedText?: string; source?: Address["source"] }) {
    if (!input.originalText) throw new Error("originalText is required");
    const at = nowIso();
    const address: Address = {
      id: createId("adr"),
      organizationId: actor.organization.id,
      originalText: input.originalText,
      normalizedText: input.normalizedText ?? input.originalText,
      lat: input.lat,
      lon: input.lon,
      confidence: input.confidence,
      source: input.source ?? "manual",
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.addresses.set(address.id, address);
    this.persist();
    return address;
  }

  listCounterpartyPoints(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.counterpartyPoints, actor, includeArchived);
  }

  createCounterpartyPoint(actor: Actor, input: { counterpartyId: string; name: string; addressId: string; contactName?: string; contactPhone?: string }) {
    this.assertOwned(this.counterparties, actor, input.counterpartyId, "Counterparty");
    this.assertOwned(this.addresses, actor, input.addressId, "Address");
    const at = nowIso();
    const point: CounterpartyPoint = {
      id: createId("cpt"),
      organizationId: actor.organization.id,
      counterpartyId: input.counterpartyId,
      name: input.name,
      addressId: input.addressId,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.counterpartyPoints.set(point.id, point);
    this.persist();
    return point;
  }

  listGeofences(actor: Actor, includeArchived = false) {
    return this.listByOrg(this.geofences, actor, includeArchived);
  }

  createGeofence(actor: Actor, input: Partial<Geofence> & { name: string; type: Geofence["type"]; purpose: Geofence["purpose"] }) {
    if (!input.name) throw new Error("name is required");
    const at = nowIso();
    const geofence: Geofence = {
      id: createId("geo"),
      organizationId: actor.organization.id,
      name: input.name,
      type: input.type,
      purpose: input.purpose,
      centerLat: input.centerLat,
      centerLon: input.centerLon,
      radiusM: input.radiusM,
      geometry: input.geometry,
      status: "active",
      createdAt: at,
      updatedAt: at
    };
    this.geofences.set(geofence.id, geofence);
    this.persist();
    return geofence;
  }

  listEntity(actor: Actor, entity: MasterEntityName, includeArchived = false) {
    return this.listByOrg(this.mapFor(entity), actor, includeArchived);
  }

  archiveEntityByName(actor: Actor, entity: MasterEntityName, id: string) {
    return this.archiveEntity(this.mapFor(entity), actor, id);
  }

  importRows(actor: Actor, entityType: ImportEntityType, rows: ImportRow[]) {
    const errors: ImportRowError[] = [];
    let success = 0;

    rows.forEach((row, index) => {
      const rowNumber = index + 1;
      try {
        this.importOne(actor, entityType, row);
        success += 1;
      } catch (error) {
        errors.push({
          rowNumber,
          code: "ROW_INVALID",
          message: error instanceof Error ? error.message : String(error)
        });
      }
    });

    const job: ImportJob = {
      id: createId("imp"),
      organizationId: actor.organization.id,
      entityType,
      status: errors.length === 0 ? "success" : success > 0 ? "partial_success" : "failed",
      rowsTotal: rows.length,
      rowsSuccess: success,
      rowsFailed: errors.length,
      errors,
      createdAt: nowIso()
    };
    this.importJobs.set(job.id, job);
    this.persist();
    return job;
  }

  exportRows(actor: Actor, entityType: ImportEntityType) {
    const values = this.listEntity(actor, entityType);
    return values.map((value) => ({ ...value }));
  }

  private importOne(actor: Actor, entityType: ImportEntityType, row: ImportRow) {
    if (entityType === "vehicles") {
      const plateNumber = stringField(row, "plateNumber");
      this.createVehicle(actor, {
        plateNumber,
        brand: optionalStringField(row, "brand"),
        model: optionalStringField(row, "model"),
        vin: optionalStringField(row, "vin"),
        externalIds: externalIdFromRow(row)
      });
      return;
    }
    if (entityType === "trailers") {
      const plateNumber = stringField(row, "plateNumber");
      this.createTrailer(actor, {
        plateNumber,
        trailerType: optionalStringField(row, "trailerType"),
        externalIds: externalIdFromRow(row)
      });
      return;
    }
    if (entityType === "drivers") {
      const fullName = stringField(row, "fullName");
      this.createDriver(actor, {
        fullName,
        phone: optionalStringField(row, "phone"),
        licenseNumber: optionalStringField(row, "licenseNumber"),
        externalIds: externalIdFromRow(row)
      });
      return;
    }
    if (entityType === "counterparties") {
      const name = stringField(row, "name");
      this.createCounterparty(actor, {
        name,
        type: (optionalStringField(row, "type") as Counterparty["type"]) || "customer",
        inn: optionalStringField(row, "inn"),
        kpp: optionalStringField(row, "kpp"),
        externalIds: externalIdFromRow(row)
      });
      return;
    }
    if (entityType === "addresses") {
      const originalText = stringField(row, "originalText");
      this.createAddress(actor, {
        originalText,
        normalizedText: optionalStringField(row, "normalizedText"),
        source: "import"
      });
    }
  }

  private listByOrg<T extends { organizationId: string; status?: MasterStatus }>(map: MasterMap<T>, actor: Actor, includeArchived = false) {
    return [...map.values()].filter((entity) => entity.organizationId === actor.organization.id && (includeArchived || entity.status !== "archived"));
  }

  private patchEntity<T extends { organizationId: string; updatedAt: string }>(map: MasterMap<T>, actor: Actor, id: string, patch: Partial<T>): T | null {
    const entity = map.get(id);
    if (!entity || entity.organizationId !== actor.organization.id) return null;
    Object.assign(entity, patch, { id: entity.id, organizationId: entity.organizationId, updatedAt: nowIso() });
    this.persist();
    return entity;
  }

  private archiveEntity<T extends { organizationId: string; status: MasterStatus; updatedAt: string; archivedAt?: string }>(map: MasterMap<T>, actor: Actor, id: string): T | null {
    const entity = map.get(id);
    if (!entity || entity.organizationId !== actor.organization.id) return null;
    entity.status = "archived";
    entity.archivedAt = nowIso();
    entity.updatedAt = nowIso();
    this.persist();
    return entity;
  }

  private withBase<T extends { id: string; organizationId: string; status: MasterStatus; externalIds: Record<string, string>; createdAt: string; updatedAt: string }>(
    actor: Actor,
    input: Omit<T, "id" | "organizationId" | "status" | "createdAt" | "updatedAt"> & { status?: MasterStatus },
    prefix: string
  ): T {
    const at = nowIso();
    return {
      ...input,
      id: createId(prefix),
      organizationId: actor.organization.id,
      status: input.status ?? "active",
      createdAt: at,
      updatedAt: at
    } as T;
  }

  private withSimple<T extends { id: string; organizationId: string; name: string; status: MasterStatus; createdAt: string; updatedAt: string }>(actor: Actor, name: string, prefix: string): T {
    const at = nowIso();
    return {
      id: createId(prefix),
      organizationId: actor.organization.id,
      name,
      status: "active",
      createdAt: at,
      updatedAt: at
    } as T;
  }

  private assertOwned<T extends { organizationId: string }>(map: MasterMap<T>, actor: Actor, id: string, name: string) {
    const entity = map.get(id);
    if (!entity || entity.organizationId !== actor.organization.id) throw new Error(`${name} not found`);
  }

  private assertUniquePlate<T extends { organizationId: string; plateNumber: string; status: MasterStatus }>(map: MasterMap<T>, organizationId: string, plateNumber: string) {
    const duplicate = [...map.values()].find((entity) => entity.organizationId === organizationId && entity.status !== "archived" && entity.plateNumber.toLowerCase() === plateNumber.toLowerCase());
    if (duplicate) throw new Error(`Duplicate plate number: ${plateNumber}`);
  }

  private mapFor(entity: MasterEntityName): MasterMap<any> {
    const maps: Record<MasterEntityName, MasterMap<any>> = {
      vehicles: this.vehicles,
      trailers: this.trailers,
      drivers: this.drivers,
      "vehicle-groups": this.vehicleGroups,
      "transport-columns": this.transportColumns,
      couplings: this.couplings,
      counterparties: this.counterparties,
      addresses: this.addresses,
      "counterparty-points": this.counterpartyPoints,
      geofences: this.geofences
    };
    return maps[entity];
  }

  private loadSnapshot(snapshot: MasterDataStoreSnapshot) {
    this.vehicles = new Map(snapshot.vehicles.map((item) => [item.id, item]));
    this.trailers = new Map(snapshot.trailers.map((item) => [item.id, item]));
    this.drivers = new Map(snapshot.drivers.map((item) => [item.id, item]));
    this.vehicleGroups = new Map(snapshot.vehicleGroups.map((item) => [item.id, item]));
    this.transportColumns = new Map(snapshot.transportColumns.map((item) => [item.id, item]));
    this.couplings = new Map(snapshot.couplings.map((item) => [item.id, item]));
    this.counterparties = new Map(snapshot.counterparties.map((item) => [item.id, item]));
    this.addresses = new Map(snapshot.addresses.map((item) => [item.id, item]));
    this.counterpartyPoints = new Map(snapshot.counterpartyPoints.map((item) => [item.id, item]));
    this.geofences = new Map(snapshot.geofences.map((item) => [item.id, item]));
    this.importJobs = new Map(snapshot.importJobs.map((item) => [item.id, item]));
  }

  private snapshot(): MasterDataStoreSnapshot {
    return {
      vehicles: [...this.vehicles.values()],
      trailers: [...this.trailers.values()],
      drivers: [...this.drivers.values()],
      vehicleGroups: [...this.vehicleGroups.values()],
      transportColumns: [...this.transportColumns.values()],
      couplings: [...this.couplings.values()],
      counterparties: [...this.counterparties.values()],
      addresses: [...this.addresses.values()],
      counterpartyPoints: [...this.counterpartyPoints.values()],
      geofences: [...this.geofences.values()],
      importJobs: [...this.importJobs.values()]
    };
  }

  private persist() {
    this.persistence.save(this.snapshot());
  }
}

function stringField(row: ImportRow, field: string) {
  const value = row[field];
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${field} is required`);
  return value.trim();
}

function optionalStringField(row: ImportRow, field: string) {
  const value = row[field];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function externalIdFromRow(row: ImportRow) {
  const externalSystem = optionalStringField(row, "externalSystem");
  const externalId = optionalStringField(row, "externalId");
  return externalSystem && externalId ? { [externalSystem]: externalId } : {};
}

export const masterDataStore = new MasterDataStore();
