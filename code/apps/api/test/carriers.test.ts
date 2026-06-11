import test from "node:test";
import assert from "node:assert/strict";
import { CarriersStore } from "../src/carriers/store.ts";
import { CoreStore } from "../src/core/store.ts";
import { DocumentsStore } from "../src/documents/store.ts";
import { ExecutionControlStore } from "../src/execution-control/store.ts";
import { FinanceStore } from "../src/finance/store.ts";
import { LoadsStore } from "../src/loads/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { RoutingStore } from "../src/routing/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { TrackingStore } from "../src/tracking/store.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const loads = new LoadsStore(master, tms);
  const documents = new DocumentsStore(core, master, tms);
  const finance = new FinanceStore(tms);
  const routing = new RoutingStore(tms);
  const tracking = new TrackingStore(master, tms);
  const execution = new ExecutionControlStore(routing, tracking, tms, core);
  const carriers = new CarriersStore({ masterData: master, loads, tms, documents, finance, execution });
  const login = core.login("admin@demo.local", "demo-admin-123");
  assert.ok(login);
  const actor = core.getActor(login.accessToken);
  assert.ok(actor);
  return { master, tms, loads, documents, finance, execution, carriers, actor };
}

test("carrier profile links card history, loads, orders, documents, payments, incidents and quality", () => {
  const { master, tms, loads, documents, finance, execution, carriers, actor } = setup();
  const carrier = master.createCounterparty(actor, {
    name: "ООО Профиль Перевозчика",
    type: "carrier",
    contactPhone: "+79990009900"
  });
  const customer = master.createCounterparty(actor, { name: "ООО Заказчик Профиля", type: "customer" });
  const partner = loads.createPartnerOrganization(actor, {
    counterpartyId: carrier.id,
    rating: 4.7,
    completedTrips: 12,
    delayedTrips: 1
  });
  const loadOrder = loads.createOrder(actor, {
    title: "Заявка для профиля перевозчика",
    cargoOwnerId: customer.id,
    points: [
      { type: "loading", addressText: "Москва" },
      { type: "unloading", addressText: "Казань" }
    ]
  });
  const response = loads.createResponse(actor, loadOrder.order.id, {
    partnerOrganizationId: partner.id,
    priceAmount: 55000,
    trackingAvailable: true
  });
  loads.selectResponse(actor, loadOrder.order.id, response.id);
  const converted = loads.convertOrder(actor, loadOrder.order.id);
  const orderId = converted.internalOrder.order.id;
  const document = documents.generateDocument(actor, orderId, { type: "contract_request" });
  const invoice = finance.createInvoice(actor, orderId, { amount: 55000 });
  const payment = finance.registerPayment(actor, invoice.id, { amount: 20000 });
  const evaluation = execution.evaluateOrder(actor, orderId, { at: "2026-10-01T10:00:00Z" });

  const profile = carriers.recalculateQuality(actor, carrier.id);
  const persisted = master.getCounterparty(actor, carrier.id);

  assert.equal(profile.counterparty.id, carrier.id);
  assert.equal(profile.partnerOrganizations[0]?.id, partner.id);
  assert.equal(profile.loadOrders[0]?.id, loadOrder.order.id);
  assert.equal(profile.orders[0]?.id, orderId);
  assert.equal(profile.documents[0]?.id, document.document.id);
  assert.equal(profile.payments[0]?.id, payment.payment.id);
  assert.equal(profile.incidents[0]?.id, evaluation.incidents[0]?.id);
  assert.equal(profile.history.some((event) => event.action === "carrier_quality_recalculated"), true);
  assert.equal(profile.quality.metrics.documents, 1);
  assert.equal(profile.quality.metrics.payments, 1);
  assert.equal(profile.quality.metrics.openIncidents, 1);
  assert.equal(persisted?.carrierProfile?.qualityScore?.score, profile.quality.score);
});
