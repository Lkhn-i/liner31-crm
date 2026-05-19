import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CoreStore } from "../src/core/store.ts";
import { MasterDataStore } from "../src/master-data/store.ts";
import { TmsStore } from "../src/tms/store.ts";
import { DocumentsError, DocumentsStore } from "../src/documents/store.ts";
import { routeRequest } from "../src/routes.ts";

function setup() {
  const core = new CoreStore();
  const master = new MasterDataStore();
  const tms = new TmsStore(master);
  const documents = new DocumentsStore(core, master, tms);
  const adminLogin = core.login("admin@demo.local", "demo-admin-123");
  const logisticianLogin = core.login("logistician@demo.local", "demo-logistician-123");
  assert.ok(adminLogin);
  assert.ok(logisticianLogin);
  const admin = core.getActor(adminLogin.accessToken);
  const logistician = core.getActor(logisticianLogin.accessToken);
  assert.ok(admin);
  assert.ok(logistician);
  return { core, master, tms, documents, admin, logistician };
}

function createOrder(context: ReturnType<typeof setup>) {
  const vehicle = context.master.listVehicles(context.admin)[0];
  const driver = context.master.listDrivers(context.admin)[0];
  assert.ok(vehicle);
  assert.ok(driver);
  const order = context.tms.createOrder(context.admin, {
    plannedStartAt: "2026-05-15T06:00:00Z",
    plannedEndAt: "2026-05-15T18:00:00Z",
    priceAmount: 120000,
    priceCurrency: "RUB",
    cargo: { name: "Документальный груз", weightKg: 9000 },
    points: [
      { type: "loading", addressText: "Москва, склад" },
      { type: "unloading", addressText: "Тверь, склад" }
    ]
  });
  context.tms.createAssignment(context.admin, order.order.id, { vehicleId: vehicle.id, driverId: driver.id });
  return { order, vehicle, driver };
}

test("document is generated from template and keeps immutable order snapshot", () => {
  const context = setup();
  const { order } = createOrder(context);
  const template = context.documents.createTemplate(context.admin, {
    code: "contract-custom",
    name: "Договор-заявка тест",
    type: "contract_request",
    status: "active",
    body: "Заявка {{order.number}} / груз {{order.cargo.name}} / {{route.points}}"
  });

  const first = context.documents.generateDocument(context.admin, order.order.id, { templateId: template.id, type: "contract_request" });
  context.tms.updateOrder(context.admin, order.order.id, { cargo: { name: "Измененный груз" } });
  const second = context.documents.generateDocument(context.admin, order.order.id, { templateId: template.id, type: "contract_request" });

  assert.equal(first.document.version, 1);
  assert.equal(second.document.version, 2);
  assert.match(first.document.content ?? "", /Документальный груз/);
  assert.doesNotMatch(first.document.content ?? "", /Измененный груз/);
  assert.equal(first.file.entityId, order.order.id);
  assert.equal(first.file.entityType, "generated_document");
});

test("manual file attachment is visible as order document file", () => {
  const context = setup();
  const { order } = createOrder(context);

  const attached = context.documents.attachDocument(context.admin, order.order.id, {
    filename: "signed-contract.pdf",
    contentType: "application/pdf",
    byteSize: 300000,
    title: "Подписанный договор"
  });
  const documents = context.documents.listOrderDocuments(context.admin, order.order.id);
  const files = context.documents.listOrderFiles(context.admin, order.order.id);

  assert.equal(attached.document.status, "attached");
  assert.equal(documents.length, 1);
  assert.equal(files.length, 1);
  assert.equal(files[0].file.filename, "signed-contract.pdf");
  assert.equal(files[0].document?.id, attached.document.id);
});

test("document status history and email sending are logged", () => {
  const context = setup();
  const { order } = createOrder(context);
  const generated = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });

  const approved = context.documents.changeStatus(context.admin, generated.document.id, {
    status: "approved",
    comment: "Проверено бухгалтерией"
  });
  const log = context.documents.sendEmail(context.admin, generated.document.id, {
    recipientEmail: "client@example.com",
    subject: "Документы по рейсу"
  });
  const history = context.documents.listStatusHistory(context.admin, generated.document.id);
  const emailLogs = context.documents.listEmailLogs(context.admin, { documentId: generated.document.id });

  assert.equal(approved.status, "approved");
  assert.equal(log.status, "sent_stub");
  assert.equal(emailLogs.length, 1);
  assert.equal(history.map((event) => event.toStatus).join(","), "generated,approved,sent");
});

test("simple waybill includes driver and vehicle data", () => {
  const context = setup();
  const { order, vehicle, driver } = createOrder(context);

  const waybill = context.documents.generateWaybill(context.admin, order.order.id);

  assert.equal(waybill.document.type, "waybill");
  assert.match(waybill.document.content ?? "", new RegExp(driver.fullName));
  assert.match(waybill.document.content ?? "", new RegExp(vehicle.plateNumber));
});

test("driver document photos stored in Core are visible in order files", () => {
  const context = setup();
  const { order } = createOrder(context);
  const photoFile = context.core.createFile(context.admin, {
    filename: "driver-photo.jpg",
    contentType: "image/jpeg",
    byteSize: 180000,
    entityType: "mobile_document_photo",
    entityId: order.order.id
  });

  const files = context.documents.listOrderFiles(context.admin, order.order.id);

  assert.equal(files.length, 1);
  assert.equal(files[0].file.id, photoFile.id);
  assert.equal(files[0].source, "mobile_driver");
});

test("invalid document status jump is rejected", () => {
  const context = setup();
  const { order } = createOrder(context);
  const generated = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });

  assert.throws(() => context.documents.changeStatus(context.admin, generated.document.id, { status: "signed" }), (error) => {
    assert.equal(error instanceof DocumentsError, true);
    assert.equal((error as DocumentsError).code, "DOCUMENT_STATUS_TRANSITION_INVALID");
    return true;
  });
});

test("diadoc connection sends document and maps provider statuses to internal status", async () => {
  const context = setup();
  const { order } = createOrder(context);
  const generated = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });
  const connection = context.documents.createEdoConnection(context.admin, {
    provider: "diadoc",
    name: "Diadoc sandbox",
    boxId: "box-sender",
    login: "accountant",
    password: "secret"
  });

  const check = await context.documents.testEdoConnection(context.admin, connection.id);
  const send = await context.documents.sendToEdo(context.admin, generated.document.id, {
    connectionId: connection.id,
    recipientInn: "7700000000",
    recipientBoxId: "box-recipient"
  });
  const duplicate = await context.documents.sendToEdo(context.admin, generated.document.id, {
    connectionId: connection.id,
    recipientInn: "7700000000",
    recipientBoxId: "box-recipient"
  });
  const signed = await context.documents.refreshEdoStatus(context.admin, generated.document.id, {
    sendId: send.id,
    providerStatus: "signed"
  });
  const document = context.documents.getDocument(context.admin, generated.document.id);
  const statusHistory = context.documents.listStatusHistory(context.admin, generated.document.id);
  const edoHistory = context.documents.listEdoStatusHistory(context.admin, generated.document.id);

  assert.equal(connection.credentialsRef?.startsWith("cred_"), true);
  assert.equal("password" in connection, false);
  assert.equal(check.ok, true);
  assert.equal(send.status, "sent");
  assert.equal(send.providerStatus, "sent");
  assert.equal(duplicate.id, send.id);
  assert.equal(signed.providerStatus, "signed");
  assert.equal(signed.internalStatus, "signed");
  assert.equal(document.status, "signed");
  assert.deepEqual(statusHistory.map((event) => event.toStatus), ["generated", "sent", "signed"]);
  assert.equal(edoHistory.length, 2);
});

test("diadoc provider failure is visible and does not break TMS order", async () => {
  const context = setup();
  const { order } = createOrder(context);
  const generated = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });
  const connection = context.documents.createEdoConnection(context.admin, {
    provider: "diadoc",
    name: "Diadoc failure sandbox",
    boxId: "box-sender",
    login: "accountant",
    password: "secret"
  });

  const failed = await context.documents.sendToEdo(context.admin, generated.document.id, {
    connectionId: connection.id,
    recipientBoxId: "box-recipient",
    idempotencyKey: "failure-visible",
    simulateError: true
  });
  const document = context.documents.getDocument(context.admin, generated.document.id);
  const orderAfterFailure = context.tms.getOrder(context.admin, order.order.id);
  const history = context.documents.listEdoStatusHistory(context.admin, generated.document.id);

  assert.equal(failed.status, "failed");
  assert.equal(failed.providerStatus, "failed");
  assert.equal(failed.internalStatus, "rejected");
  assert.match(failed.errorMessage ?? "", /Diadoc sandbox send failed/);
  assert.equal(document.status, "rejected");
  assert.ok(orderAfterFailure);
  assert.equal(history.some((event) => /Diadoc sandbox send failed/.test(event.message)), true);
});

test("original deliveries track Russian Post and CDEK history with planned date", async () => {
  const context = setup();
  const { order } = createOrder(context);
  const generated = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });
  const secondDocument = context.documents.generateDocument(context.admin, order.order.id, { type: "contract_request" });

  const delivery = await context.documents.createOriginalDelivery(context.admin, generated.document.id, {
    provider: "russian_post",
    trackingNumber: "RP123456789RU",
    plannedDeliveryDate: "2026-05-18"
  });
  const cdek = await context.documents.createOriginalDelivery(context.admin, generated.document.id, {
    provider: "cdek",
    trackingNumber: "CDEK-DONE-001"
  });
  const failedRefresh = await context.documents.refreshOriginalDelivery(context.admin, delivery.id, { simulateError: true });
  const orderDeliveries = context.documents.listOriginalDeliveries(context.admin, { orderId: order.order.id });
  const history = context.documents.listOriginalDeliveryHistory(context.admin, delivery.id);

  assert.equal(delivery.status, "arrived");
  assert.equal(delivery.plannedDeliveryDate, "2026-05-18");
  assert.equal(cdek.status, "delivered");
  assert.equal(failedRefresh.status, "failed");
  assert.match(failedRefresh.errorMessage ?? "", /Russian Post tracking sandbox is unavailable/);
  assert.equal(orderDeliveries.length, 2);
  assert.equal(history.some((event) => event.status === "in_transit"), true);
  assert.equal(history.some((event) => event.status === "failed"), true);
  await assert.rejects(
    () => context.documents.createOriginalDelivery(context.admin, generated.document.id, {
      provider: "russian_post",
      trackingNumber: "RP123456789RU"
    }),
    (error) => {
      assert.equal(error instanceof DocumentsError, true);
      assert.equal((error as DocumentsError).code, "ORIGINAL_TRACKING_DUPLICATE");
      return true;
    }
  );
  await assert.rejects(
    () => context.documents.createOriginalDelivery(context.admin, secondDocument.document.id, {
      provider: "russian_post",
      trackingNumber: "RP123456789RU"
    }),
    (error) => {
      assert.equal(error instanceof DocumentsError, true);
      assert.equal((error as DocumentsError).code, "ORIGINAL_TRACKING_DUPLICATE");
      return true;
    }
  );
});

test("ETRN legal signing sends titles through Astral EPD without duplicate provider sends", async () => {
  const context = setup();
  const { order } = createOrder(context);
  const source = context.documents.generateWaybill(context.admin, order.order.id);
  const connection = context.documents.createEdoConnection(context.admin, {
    provider: "astral_epd",
    name: "Astral EPD sandbox",
    boxId: "astral-box-sender",
    login: "signer",
    password: "secret"
  });
  const certificate = context.documents.createCertificate(context.admin, {
    subjectName: "Liner31 CRM Legal Signer",
    thumbprint: "AABBCC001122",
    pin: "123456"
  });
  const check = await context.documents.testEdoConnection(context.admin, connection.id);
  const certificateCheck = context.documents.checkCertificate(context.admin, certificate.id);
  const created = context.documents.createEtrn(context.admin, order.order.id, {
    sourceDocumentId: source.document.id,
    participants: [
      { role: "shipper", name: "Грузоотправитель", inn: "7700000001", boxId: "shipper-box" },
      { role: "carrier", name: "Liner31 CRM Carrier", inn: "7700000002", boxId: "carrier-box" },
      { role: "consignee", name: "Грузополучатель", inn: "7700000003", boxId: "consignee-box" },
      { role: "driver", name: "Водитель", inn: "7700000004", boxId: "driver-box" }
    ]
  });

  assert.equal(connection.provider, "astral_epd");
  assert.equal(connection.credentialsRef?.startsWith("cred_"), true);
  assert.equal("password" in connection, false);
  assert.equal(certificate.credentialsRef?.startsWith("cred_"), true);
  assert.equal("pin" in certificate, false);
  assert.equal(check.ok, true);
  assert.equal(certificateCheck.ok, true);
  assert.equal(created.etrn.status, "titles_prepared");
  assert.equal(created.titles.length, 4);

  await assert.rejects(
    () => context.documents.signEtrnTitle(context.admin, created.etrn.id, created.titles[0].id, {
      certificateId: certificate.id,
      simulateInvalid: true
    }),
    (error) => {
      assert.equal(error instanceof DocumentsError, true);
      assert.equal((error as DocumentsError).code, "SIGNATURE_INVALID");
      return true;
    }
  );

  const signedTitles = [];
  let initialLockId = "";
  let initialLockHash = "";
  for (const title of created.titles) {
    const signed = await context.documents.signEtrnTitle(context.admin, created.etrn.id, title.id, {
      certificateId: certificate.id
    });
    const verified = await context.documents.verifySignature(context.admin, signed.signature.id);
    signedTitles.push(signed.title);
    assert.equal(signed.title.status, "signed");
    assert.equal(signed.signature.verificationStatus, "valid");
    assert.equal(verified.verificationStatus, "valid");
    assert.equal(signed.lock.documentId, source.document.id);
    assert.equal(signed.lock.fileId, source.document.fileId);
    if (!initialLockId) {
      initialLockId = signed.lock.id;
      initialLockHash = signed.signature.contentHash;
    }
    assert.equal(signed.lock.id, initialLockId);
    assert.equal(signed.lock.contentHash, initialLockHash);
  }

  const signedEtrn = context.documents.getEtrn(context.admin, created.etrn.id);
  const locks = context.documents.listSignedDocumentLocks(context.admin, source.document.id);
  assert.equal(signedEtrn.etrn.status, "signed");
  assert.equal(locks.length, 1);

  for (const [index, title] of signedTitles.entries()) {
    const send = await context.documents.sendEtrnTitle(context.admin, created.etrn.id, title.id, {
      connectionId: connection.id
    });
    const duplicate = await context.documents.sendEtrnTitle(context.admin, created.etrn.id, title.id, {
      connectionId: connection.id
    });
    const accepted = await context.documents.refreshEtrnStatus(context.admin, created.etrn.id, {
      sendId: send.id,
      providerStatus: "accepted"
    });

    assert.equal(send.provider, "astral_epd");
    assert.equal(send.providerStatus, "sent");
    assert.equal(duplicate.id, send.id);
    assert.equal(accepted.providerStatus, "accepted");
    assert.equal(context.documents.listEtrnSends(context.admin, { titleId: title.id }).length, 1);
    assert.equal(context.documents.getEtrn(context.admin, created.etrn.id).etrn.status, index === signedTitles.length - 1 ? "completed" : "accepted");
  }

  const finalState = context.documents.getEtrn(context.admin, created.etrn.id);
  const events = context.documents.listEtrnEvents(context.admin, created.etrn.id);

  assert.equal(finalState.etrn.status, "completed");
  assert.equal(finalState.titles.every((title) => title.status === "accepted"), true);
  assert.equal(finalState.sends.length, 4);
  assert.equal(events.some((event) => event.type === "title_signed"), true);
  assert.equal(events.some((event) => event.type === "title_sent"), true);
  assert.equal(events.some((event) => event.status === "accepted"), true);
});

test("documents HTTP routes expose EDO and original tracking flow", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const admin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  const secondAdmin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@second.local", password: "second-admin-123" }
  });
  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-05-15T06:00:00Z",
      plannedEndAt: "2026-05-15T18:00:00Z",
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Тверь" }
      ]
    }
  });
  await httpRequest(base, "/api/v1/files", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 400,
    body: {
      filename: "bypass.pdf",
      contentType: "application/pdf",
      entityType: "order_document",
      entityId: order.data.order.id,
      base64: Buffer.from("bypass", "utf8").toString("base64")
    }
  });
  const attached = await httpRequest(base, `/api/v1/documents/orders/${order.data.order.id}/attachments`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      filename: "signed-through-documents-api.pdf",
      contentType: "application/pdf",
      title: "Signed through API",
      base64: Buffer.from("document-api-body", "utf8").toString("base64")
    }
  });
  const attachedContent = await httpRequest(base, `/api/v1/files/${attached.data.file.id}/content`, {
    token: admin.data.accessToken
  });
  await httpRequest(base, `/api/v1/files/${attached.data.file.id}/content`, {
    token: secondAdmin.data.accessToken,
    expectedStatus: 404
  });
  const generated = await httpRequest(base, `/api/v1/documents/orders/${order.data.order.id}/generate`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { type: "contract_request" }
  });
  const connection = await httpRequest(base, "/api/v1/documents/edo/connections", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      provider: "diadoc",
      name: `HTTP Diadoc ${Date.now()}`,
      boxId: "box-sender",
      login: "accountant",
      password: "secret"
    }
  });
  const check = await httpRequest(base, `/api/v1/documents/edo/connections/${connection.data.id}/test`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const send = await httpRequest(base, `/api/v1/documents/${generated.data.document.id}/edo/send`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      connectionId: connection.data.id,
      recipientBoxId: "box-recipient"
    }
  });
  const signed = await httpRequest(base, `/api/v1/documents/${generated.data.document.id}/edo/status`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      sendId: send.data.id,
      providerStatus: "signed"
    }
  });
  const original = await httpRequest(base, `/api/v1/documents/${generated.data.document.id}/originals`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      provider: "cdek",
      trackingNumber: "CDEK-DONE-HTTP",
      plannedDeliveryDate: "2026-05-18"
    }
  });
  const originalHistory = await httpRequest(base, `/api/v1/documents/originals/${original.data.id}/history`, {
    token: admin.data.accessToken
  });

  assert.equal(attached.data.file.entityType, "order_document");
  assert.equal(Buffer.from(attachedContent.data.base64, "base64").toString("utf8"), "document-api-body");
  assert.equal(check.data.ok, true);
  assert.equal(send.data.providerStatus, "sent");
  assert.equal(signed.data.providerStatus, "signed");
  assert.equal(original.data.status, "delivered");
  assert.equal(originalHistory.data.data.some((event: any) => event.status === "delivered"), true);
});

test("documents HTTP routes expose ETRN legal signature flow", async (t) => {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const admin = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email: "admin@demo.local", password: "demo-admin-123" }
  });
  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      plannedStartAt: "2026-05-16T06:00:00Z",
      plannedEndAt: "2026-05-16T18:00:00Z",
      points: [
        { type: "loading", addressText: "Москва" },
        { type: "unloading", addressText: "Тула" }
      ]
    }
  });
  const source = await httpRequest(base, `/api/v1/documents/orders/${order.data.order.id}/waybill`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {}
  });
  const certificate = await httpRequest(base, "/api/v1/documents/certificates", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      subjectName: "HTTP Legal Signer",
      thumbprint: `HTTP-${Date.now()}`,
      pin: "123456"
    }
  });
  const certificateCheck = await httpRequest(base, `/api/v1/documents/certificates/${certificate.data.id}/check`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const connection = await httpRequest(base, "/api/v1/documents/edo/connections", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      provider: "astral_epd",
      name: `HTTP Astral ${Date.now()}`,
      boxId: "astral-box",
      login: "signer",
      password: "secret"
    }
  });
  const connectionCheck = await httpRequest(base, `/api/v1/documents/edo/connections/${connection.data.id}/test`, {
    method: "POST",
    token: admin.data.accessToken
  });
  const etrn = await httpRequest(base, `/api/v1/documents/orders/${order.data.order.id}/etrn`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { sourceDocumentId: source.data.document.id }
  });
  const titles = await httpRequest(base, `/api/v1/documents/etrn/${etrn.data.etrn.id}/titles`, {
    token: admin.data.accessToken
  });
  const signed = await httpRequest(base, `/api/v1/documents/etrn/${etrn.data.etrn.id}/titles/${titles.data.data[0].id}/sign`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { certificateId: certificate.data.id }
  });
  const verified = await httpRequest(base, `/api/v1/documents/signatures/${signed.data.signature.id}/verify`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {}
  });
  const sent = await httpRequest(base, `/api/v1/documents/etrn/${etrn.data.etrn.id}/titles/${titles.data.data[0].id}/send`, {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: { connectionId: connection.data.id }
  });
  const accepted = await httpRequest(base, `/api/v1/documents/etrn/${etrn.data.etrn.id}/status`, {
    method: "POST",
    token: admin.data.accessToken,
    body: {
      sendId: sent.data.id,
      providerStatus: "accepted"
    }
  });
  const locks = await httpRequest(base, `/api/v1/documents/${source.data.document.id}/signed-locks`, {
    token: admin.data.accessToken
  });
  const events = await httpRequest(base, `/api/v1/documents/etrn/${etrn.data.etrn.id}/events`, {
    token: admin.data.accessToken
  });

  assert.equal(certificateCheck.data.ok, true);
  assert.equal(connectionCheck.data.ok, true);
  assert.equal(titles.data.data.length, 4);
  assert.equal(signed.data.title.status, "signed");
  assert.equal(verified.data.verificationStatus, "valid");
  assert.equal(sent.data.provider, "astral_epd");
  assert.equal(accepted.data.providerStatus, "accepted");
  assert.equal(locks.data.data.length, 1);
  assert.equal(events.data.data.some((event: any) => event.type === "title_sent"), true);
});

async function httpRequest(base: string, path: string, input: {
  method?: string;
  token?: string;
  body?: Record<string, unknown>;
  expectedStatus?: number;
} = {}) {
  const response = await fetch(`${base}${path}`, {
    method: input.method ?? "GET",
    headers: {
      ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
      ...(input.body ? { "content-type": "application/json" } : {})
    },
    body: input.body ? JSON.stringify(input.body) : undefined
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, input.expectedStatus ?? 200, `${input.method ?? "GET"} ${path}: ${text}`);
  return { response, data };
}
