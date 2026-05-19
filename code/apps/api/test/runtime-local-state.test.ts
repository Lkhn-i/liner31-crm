import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreStore } from "../src/core/store.ts";
import { financeStore } from "../src/finance/store.ts";
import { fmsStore } from "../src/fms/store.ts";
import { integrationsStore } from "../src/integrations/store.ts";
import { loadsStore } from "../src/loads/store.ts";
import { masterDataStore } from "../src/master-data/store.ts";
import { routingStore } from "../src/routing/store.ts";
import { LocalRuntimeStateStore } from "../src/runtime/local-state.ts";
import { tmsStore } from "../src/tms/store.ts";

test("local runtime snapshot restores dependent domain state", async () => {
  const directory = mkdtempSync(join(tmpdir(), "liner31-crm-runtime-state-"));

  try {
    const login = coreStore.login("admin@demo.local", "demo-admin-123");
    assert.ok(login);
    const actor = coreStore.getActor(login.accessToken);
    assert.ok(actor);

    const order = tmsStore.createOrder(actor, {
      priceAmount: 120000,
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Санкт-Петербург, склад" }
      ]
    });
    const loadOrder = loadsStore.createOrder(actor, {
      title: "Маркетплейс рейс",
      priceMode: "fixed",
      priceAmount: 76000,
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Тверь, склад" }
      ]
    });
    const route = await routingStore.calculateOrderRoute(actor, order.order.id);
    routingStore.approveRoute(actor, order.order.id, route.route.id);
    const invoice = financeStore.createInvoice(actor, order.order.id);
    const vehicle = masterDataStore.listVehicles(actor)[0];
    assert.ok(vehicle);
    const maintenancePlan = fmsStore.createMaintenancePlan(actor, {
      vehicleId: vehicle.id,
      startsAt: "2026-05-18T08:00:00Z",
      endsAt: "2026-05-18T12:00:00Z",
      reason: "Runtime snapshot FMS window"
    });
    const system = integrationsStore.createSystem(actor, {
      code: `runtime-sync-${Date.now()}`,
      name: "Runtime Sync",
      transport: "file"
    });
    const deliveryProvider = integrationsStore.createDeliveryProvider(actor, {
      code: `runtime-delivery-${Date.now()}`,
      name: "Runtime Delivery",
      channel: "email",
      baseUrl: "http://127.0.0.1:1",
      authType: "token",
      secret: "runtime-secret"
    });
    const failedTask = integrationsStore.createImportTask(actor, system.id, "vehicles", {
      rows: [{ externalId: "veh-runtime-1", brand: "Broken" }],
      maxAttempts: 1,
      idempotencyKey: `runtime-task-${Date.now()}`
    });
    integrationsStore.runTask(actor, failedTask.id);
    await integrationsStore.sendDelivery(actor, deliveryProvider.id, {
      recipient: "ops@demo.local",
      body: "Runtime delivery",
      idempotencyKey: `runtime-delivery-${Date.now()}`,
      maxAttempts: 1
    });

    const runtime = new LocalRuntimeStateStore({
      CARGORUN_RUNTIME_SNAPSHOT_MODE: "file",
      CARGORUN_DATA_DIR: directory
    });
    runtime.save();

    routingStore.routeVersions.clear();
    routingStore.pointGeofences.clear();
    financeStore.invoices.clear();
    fmsStore.maintenancePlans.clear();
    fmsStore.serviceWorks.clear();
    fmsStore.driverRequests.clear();
    fmsStore.readinessEvidence.clear();
    fmsStore.releaseReadinessRecords.clear();
    fmsStore.shiftHandovers.clear();
    fmsStore.servicePointEvents.clear();
    integrationsStore.systems.clear();
    integrationsStore.mappings.clear();
    integrationsStore.tasks.clear();
    integrationsStore.logs.clear();
    integrationsStore.deliveryProviders.clear();
    integrationsStore.deliveryAttempts.clear();
    integrationsStore.deadLetters.clear();
    loadsStore.orders.clear();
    loadsStore.points.clear();
    (loadsStore as unknown as { orderSequence: number }).orderSequence = 1;
    (financeStore as unknown as { invoiceSequence: number }).invoiceSequence = 1;

    runtime.load();

    const reloadedRoutes = routingStore.listOrderRoutes(actor, order.order.id);
    const reloadedGeofences = routingStore.listOrderGeofences(actor, order.order.id);
    const reloadedInvoices = financeStore.listInvoices(actor, { orderId: order.order.id });
    const reloadedMaintenancePlans = fmsStore.listMaintenancePlans(actor, { vehicleId: vehicle.id });
    const reloadedIntegrations = integrationsStore.listSystems(actor);
    const reloadedDeliveryProviders = integrationsStore.listDeliveryProviders(actor);
    const reloadedDeadLetters = integrationsStore.listDeadLetters(actor, { status: "open" });
    const reloadedDeliveryAttempts = integrationsStore.listDeliveryAttempts(actor, { providerId: deliveryProvider.id });
    const reloadedLoads = loadsStore.listOrders(actor);
    const nextInvoice = financeStore.createInvoice(actor, order.order.id);
    const nextLoadOrder = loadsStore.createOrder(actor, {
      title: "Второй маркетплейс рейс",
      points: [
        { type: "loading", addressText: "Тула" },
        { type: "unloading", addressText: "Рязань" }
      ]
    });

    assert.equal(reloadedRoutes.some((item) => item.id === route.route.id && item.status === "approved"), true);
    assert.equal(reloadedGeofences.length, 2);
    assert.equal(reloadedInvoices.some((item) => item.id === invoice.id), true);
    assert.equal(reloadedMaintenancePlans.some((item) => item.id === maintenancePlan.id), true);
    assert.equal(reloadedIntegrations.some((item) => item.id === system.id), true);
    assert.equal(reloadedDeliveryProviders.some((item) => item.id === deliveryProvider.id), true);
    assert.equal(reloadedDeadLetters.some((item) => item.sourceType === "sync_task"), true);
    assert.equal(reloadedDeliveryAttempts.some((item) => item.providerId === deliveryProvider.id), true);
    assert.equal(reloadedLoads.some((item) => item.id === loadOrder.order.id), true);
    assert.equal(nextInvoice.number, "INV-000002");
    assert.equal(nextLoadOrder.order.number, "LOAD-000002");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
