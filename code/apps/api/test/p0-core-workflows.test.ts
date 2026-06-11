import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

type HttpResult<T = any> = {
  status: number;
  data: T;
  headers: Headers;
};

type Session = {
  accessToken: string;
};

test("P0 regression pack: core workflows and access boundaries", async (t) => {
  const { base } = await startApi(t);
  const unique = `p0-${Date.now()}`;
  const window = {
    from: "2026-10-01T08:00:00Z",
    to: "2026-10-01T20:00:00Z"
  };
  const state: Record<string, any> = {};

  const admin = await login(base, {
    email: "admin@demo.local",
    password: "demo-admin-123",
    clientType: "web",
    deviceId: `${unique}-admin-web`
  });
  const desktopAdmin = await login(base, {
    email: "admin@demo.local",
    password: "demo-admin-123",
    clientType: "desktop",
    deviceId: `${unique}-admin-desktop`
  });
  const driverWeb = await login(base, {
    email: "driver@demo.local",
    password: "demo-driver-123",
    clientType: "web",
    deviceId: `${unique}-driver-web`
  });
  const secondAdmin = await login(base, {
    email: "admin@second.local",
    password: "second-admin-123",
    clientType: "web",
    deviceId: `${unique}-second-admin`
  });
  const driverMobile = await mobileLogin(base, `${unique}-driver-phone`);

  await t.test("Request to Order", async () => {
    const customer = await httpRequest(base, "/api/v1/master-data/counterparties", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        name: `P0 Customer ${unique}`,
        type: "customer",
        inn: String(7700000000 + Math.floor(Math.random() * 1000000))
      }
    });
    const carrier = await httpRequest(base, "/api/v1/master-data/counterparties", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        name: `P0 Carrier ${unique}`,
        type: "carrier",
        inn: String(7800000000 + Math.floor(Math.random() * 1000000)),
        carrierProfile: {
          qualityScore: 91,
          block: { status: "active" }
        }
      }
    });
    const partner = await httpRequest(base, "/api/v1/loads/partners", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        counterpartyId: carrier.data.id,
        contour: "private_network",
        rating: 4.8,
        completedTrips: 42,
        delayedTrips: 1
      }
    });
    const loadOrder = await httpRequest(base, "/api/v1/loads/orders", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        title: `P0 load request ${unique}`,
        cargoOwnerId: customer.data.id,
        priceMode: "price_offer",
        priceAmount: 125000,
        availableFrom: window.from,
        availableTo: window.to,
        cargo: { name: "P0 regression cargo", weightKg: 9000 },
        points: [
          {
            type: "loading",
            addressText: "Москва, склад P0",
            plannedArrivalFrom: "2026-10-01T08:00:00Z",
            plannedArrivalTo: "2026-10-01T10:00:00Z"
          },
          {
            type: "unloading",
            addressText: "Тверь, склад P0",
            plannedArrivalFrom: "2026-10-01T17:00:00Z",
            plannedArrivalTo: "2026-10-01T20:00:00Z"
          }
        ]
      }
    });
    const response = await httpRequest(base, `/api/v1/loads/orders/${loadOrder.data.order.id}/responses`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        partnerOrganizationId: partner.data.id,
        priceAmount: 119000,
        currency: "RUB",
        trackingAvailable: true,
        message: "P0 carrier response"
      }
    });
    await httpRequest(base, `/api/v1/loads/orders/${loadOrder.data.order.id}/select-response/${response.data.id}`, {
      method: "POST",
      token: admin.accessToken,
      body: { note: "P0 selected carrier response" }
    });
    const converted = await httpRequest(base, `/api/v1/loads/orders/${loadOrder.data.order.id}/convert`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        number: `P0-${unique}`,
        note: "P0 Request to Order conversion"
      }
    });

    state.customerId = customer.data.id;
    state.carrierId = carrier.data.id;
    state.partnerId = partner.data.id;
    state.loadOrderId = loadOrder.data.order.id;
    state.orderId = converted.data.internalOrder.order.id;

    assert.equal(partner.data.counterpartyId, carrier.data.id);
    assert.equal(converted.data.order.order.convertedOrderId, state.orderId);
    assert.equal(converted.data.internalOrder.order.customerId, customer.data.id);
    assert.equal(converted.data.internalOrder.order.carrierCounterpartyId, carrier.data.id);
    assert.equal(converted.data.internalOrder.points.length, 2);

    const order = await httpRequest(base, `/api/v1/orders/${state.orderId}`, {
      token: admin.accessToken
    });
    assert.equal(order.data.order.status, "draft");
    assert.equal(order.data.history.some((event: any) => event.type === "created"), true);
  });

  await t.test("Plan to Dispatch", async () => {
    const board = await httpRequest(base, `/api/v1/planning/board?from=${encodeURIComponent(window.from)}&to=${encodeURIComponent(window.to)}`, {
      token: admin.accessToken
    });
    assert.equal(board.data.rows.some((row: any) => row.availabilityStatus === "free"), true);

    const generated = await httpRequest(base, "/api/v1/planning/recommendations/generate", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        from: window.from,
        to: window.to,
        limit: 10
      }
    });
    const recommendation = generated.data.data.find((item: any) => item.orderId === state.orderId);
    assert.ok(recommendation);

    const accepted = await httpRequest(base, `/api/v1/planning/recommendations/${recommendation.id}/accept`, {
      method: "POST",
      token: admin.accessToken,
      body: { reason: "P0 Plan to Dispatch" }
    });
    const drivers = await httpRequest(base, "/api/v1/master-data/drivers?includeArchived=true", {
      token: admin.accessToken
    });
    const demoDriver = drivers.data.data.find((item: any) => item.userId === "usr_demo_driver");
    assert.ok(demoDriver);
    await httpRequest(base, `/api/v1/orders/${state.orderId}/assignments`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        vehicleId: accepted.data.vehicleId,
        driverId: demoDriver.id
      }
    });

    const calculated = await httpRequest(base, `/api/v1/orders/${state.orderId}/routes/calculate`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {}
    });
    const approved = await httpRequest(base, `/api/v1/orders/${state.orderId}/routes/${calculated.data.route.id}/approve`, {
      method: "POST",
      token: admin.accessToken,
      body: {}
    });
    await httpRequest(base, `/api/v1/orders/${state.orderId}/ready`, {
      method: "POST",
      token: admin.accessToken,
      body: {}
    });
    const started = await httpRequest(base, `/api/v1/orders/${state.orderId}/start`, {
      method: "POST",
      token: admin.accessToken,
      body: {}
    });

    state.vehicleId = accepted.data.vehicleId;
    state.driverId = demoDriver.id;
    state.routeId = approved.data.id;

    assert.equal(accepted.data.status, "accepted");
    assert.equal(approved.data.status, "approved");
    assert.equal(started.data.order.status, "in_work");
  });

  await t.test("Dispatch to Execute", async () => {
    const trips = await httpRequest(base, "/api/v1/mobile/driver/trips", {
      token: driverMobile.accessToken
    });
    assert.equal(trips.data.data.some((item: any) => item.order.id === state.orderId), true);

    const arrived = await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/status`, {
      method: "POST",
      token: driverMobile.accessToken,
      body: {
        action: "arrive_loading",
        deviceId: `${unique}-driver-phone`,
        lat: 55.7558,
        lon: 37.6173,
        capturedAt: "2026-10-01T09:00:00Z",
        idempotencyKey: `${unique}-status-arrive-loading`
      }
    });
    await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/status`, {
      method: "POST",
      token: driverMobile.accessToken,
      body: {
        action: "loaded",
        deviceId: `${unique}-driver-phone`,
        capturedAt: "2026-10-01T09:30:00Z",
        idempotencyKey: `${unique}-status-loaded`
      }
    });
    const inTransit = await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/status`, {
      method: "POST",
      token: driverMobile.accessToken,
      body: {
        action: "in_transit",
        deviceId: `${unique}-driver-phone`,
        capturedAt: "2026-10-01T10:00:00Z",
        idempotencyKey: `${unique}-status-in-transit`
      }
    });
    const firstLocation = await httpRequest(base, "/api/v1/mobile/driver/location", {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        orderId: state.orderId,
        deviceId: `${unique}-driver-phone`,
        lat: 55.7961,
        lon: 49.1064,
        capturedAt: "2026-10-01T11:00:00Z",
        idempotencyKey: `${unique}-location-deviation`
      }
    });
    const replayedLocation = await httpRequest(base, "/api/v1/mobile/driver/location", {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        orderId: state.orderId,
        deviceId: `${unique}-driver-phone`,
        lat: 55.7961,
        lon: 49.1064,
        capturedAt: "2026-10-01T11:00:00Z",
        idempotencyKey: `${unique}-location-deviation`
      }
    });
    const evaluated = await httpRequest(base, `/api/v1/execution/orders/${state.orderId}/evaluate`, {
      method: "POST",
      token: admin.accessToken,
      body: {
        to: "2026-10-01T11:10:00Z",
        thresholds: { routeDeviationMeters: 5000 }
      }
    });

    state.incidentId = evaluated.data.incidents.find((item: any) => item.type === "route_deviation")?.id;

    assert.equal(arrived.data.statusEvent.toStatus, "at_loading");
    assert.equal(inTransit.data.statusEvent.toStatus, "in_transit");
    assert.equal(replayedLocation.data.id, firstLocation.data.id);
    assert.ok(state.incidentId);
    assert.equal(evaluated.data.events.some((event: any) => event.type === "incident_created"), true);
  });

  await t.test("Issue to Resolution", async () => {
    const openIncidents = await httpRequest(base, `/api/v1/execution/incidents?orderId=${state.orderId}&status=open`, {
      token: admin.accessToken
    });
    assert.equal(openIncidents.data.data.some((item: any) => item.id === state.incidentId), true);

    const closed = await httpRequest(base, `/api/v1/execution/incidents/${state.incidentId}/close`, {
      method: "POST",
      token: admin.accessToken,
      body: { reason: "P0 route deviation resolved" }
    });
    const summary = await httpRequest(base, `/api/v1/execution/orders/${state.orderId}/summary`, {
      token: admin.accessToken
    });

    assert.equal(closed.data.status, "closed");
    assert.equal(summary.data.openIncidents.some((item: any) => item.id === state.incidentId), false);
  });

  await t.test("Execute to Documents", async () => {
    const photo = await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/documents/photos`, {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        filename: `${unique}-pod.txt`,
        contentType: "text/plain",
        base64: Buffer.from("P0 mobile proof of delivery", "utf8").toString("base64"),
        documentType: "proof_of_delivery",
        capturedAt: "2026-10-01T18:30:00Z",
        idempotencyKey: `${unique}-photo-pod`
      }
    });
    const replayedPhoto = await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/documents/photos`, {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        filename: `${unique}-pod.txt`,
        contentType: "text/plain",
        base64: Buffer.from("P0 mobile proof of delivery", "utf8").toString("base64"),
        documentType: "proof_of_delivery",
        capturedAt: "2026-10-01T18:30:00Z",
        idempotencyKey: `${unique}-photo-pod`
      }
    });
    const completed = await httpRequest(base, `/api/v1/mobile/driver/trips/${state.orderId}/status`, {
      method: "POST",
      token: driverMobile.accessToken,
      body: {
        action: "complete",
        deviceId: `${unique}-driver-phone`,
        capturedAt: "2026-10-01T19:00:00Z",
        idempotencyKey: `${unique}-status-complete`
      }
    });
    const waybill = await httpRequest(base, `/api/v1/documents/orders/${state.orderId}/waybill`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: { title: "P0 regression waybill" }
    });
    const attachment = await httpRequest(base, `/api/v1/documents/orders/${state.orderId}/attachments`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        filename: `${unique}-signed.pdf`,
        contentType: "application/pdf",
        title: "P0 signed documents",
        base64: Buffer.from("P0 signed document body", "utf8").toString("base64")
      }
    });
    const documents = await httpRequest(base, `/api/v1/documents/orders/${state.orderId}`, {
      token: admin.accessToken
    });
    const files = await httpRequest(base, `/api/v1/documents/orders/${state.orderId}/files`, {
      token: admin.accessToken
    });

    state.attachmentFileId = attachment.data.file.id;

    assert.equal(replayedPhoto.data.photo.id, photo.data.photo.id);
    assert.equal(completed.data.statusEvent.toStatus, "completed");
    assert.equal(waybill.data.document.type, "waybill");
    assert.equal(documents.data.data.some((item: any) => item.fileId === attachment.data.file.id), true);
    assert.equal(files.data.data.some((item: any) => item.file.id === photo.data.file.id && item.source === "mobile_driver"), true);
  });

  await t.test("Documents to Cash", async () => {
    await httpRequest(base, `/api/v1/finance/orders/${state.orderId}/price`, {
      method: "PATCH",
      token: admin.accessToken,
      body: {
        priceAmount: 130000,
        priceCurrency: "RUB",
        reason: "correction",
        comment: "P0 documents approved for billing"
      }
    });
    const invoice = await httpRequest(base, `/api/v1/finance/orders/${state.orderId}/invoices`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        dueAt: "2026-10-10T00:00:00Z"
      }
    });
    const act = await httpRequest(base, `/api/v1/finance/orders/${state.orderId}/acts`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        sourceInvoiceId: invoice.data.id,
        issuedAt: "2026-10-02T00:00:00Z"
      }
    });
    const payment = await httpRequest(base, `/api/v1/finance/invoices/${invoice.data.id}/payments`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        amount: 130000,
        paidAt: "2026-10-03T00:00:00Z",
        source: "manual",
        externalReference: `${unique}-payment`
      }
    });
    const finance = await httpRequest(base, `/api/v1/finance/orders/${state.orderId}`, {
      token: admin.accessToken
    });
    const receivables = await httpRequest(base, "/api/v1/finance/receivables?at=2026-10-11T00:00:00Z", {
      token: admin.accessToken
    });

    assert.equal(act.data.sourceInvoiceId, invoice.data.id);
    assert.equal(payment.data.invoice.status, "paid");
    assert.equal(finance.data.paidAmount, 130000);
    assert.equal(finance.data.receivableAmount, 0);
    assert.equal(receivables.data.data.some((item: any) => item.invoiceId === invoice.data.id), false);
  });

  await t.test("Fleet to Availability", async () => {
    const fleetOrder = await httpRequest(base, "/api/v1/orders", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        plannedStartAt: "2026-10-03T08:00:00Z",
        plannedEndAt: "2026-10-03T18:00:00Z",
        cargo: { name: "P0 fleet cargo", weightKg: 4000 },
        points: [
          { type: "loading", addressText: "Москва, fleet loading" },
          { type: "unloading", addressText: "Калуга, fleet unloading" }
        ]
      }
    });
    const driverRequest = await httpRequest(base, "/api/v1/fms/driver-requests", {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        vehicleId: state.vehicleId,
        driverId: state.driverId,
        requestType: "repair",
        severity: "critical",
        description: "P0 fleet readiness repair"
      }
    });
    const serviceWork = await httpRequest(base, "/api/v1/fms/service-works", {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        driverRequestId: driverRequest.data.id,
        startsAt: "2026-10-03T07:00:00Z",
        endsAt: "2026-10-03T14:00:00Z",
        servicePoint: "P0 service point",
        notes: "P0 blocks assignment before release"
      }
    });
    const blockedAssignment = await httpRequest(base, `/api/v1/orders/${fleetOrder.data.order.id}/assignments`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 409,
      body: {
        vehicleId: state.vehicleId,
        driverId: state.driverId
      }
    });
    const evidence = await httpRequest(base, "/api/v1/fms/readiness-evidence", {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 201,
      body: {
        vehicleId: state.vehicleId,
        sourceType: "driver_request",
        sourceId: driverRequest.data.id,
        evidenceType: "note",
        summary: "P0 driver confirms repair"
      }
    });
    await httpRequest(base, `/api/v1/fms/vehicles/${state.vehicleId}/release-readiness`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        status: "ready",
        source: "service_work",
        serviceWorkId: serviceWork.data.id,
        evidenceIds: [evidence.data.id],
        reason: "P0 vehicle released",
        validUntil: "2026-10-10T00:00:00Z"
      }
    });
    await httpRequest(base, `/api/v1/fms/service-works/${serviceWork.data.id}`, {
      method: "PATCH",
      token: admin.accessToken,
      body: { status: "completed" }
    });
    const readiness = await httpRequest(base, `/api/v1/fms/vehicles/${state.vehicleId}/readiness?from=2026-10-03T08:00:00Z&to=2026-10-03T18:00:00Z`, {
      token: admin.accessToken
    });
    const assigned = await httpRequest(base, `/api/v1/orders/${fleetOrder.data.order.id}/assignments`, {
      method: "POST",
      token: admin.accessToken,
      expectedStatus: 201,
      body: {
        vehicleId: state.vehicleId,
        driverId: state.driverId
      }
    });

    assert.equal(blockedAssignment.data.error.code, "FMS_VEHICLE_NOT_READY");
    assert.equal(readiness.data.readyForAssignment, true);
    assert.equal(assigned.data.vehicleId, state.vehicleId);
  });

  await t.test("roles, forbidden actions, document storage and multi-client consistency", async () => {
    const forbiddenUserCreate = await httpRequest(base, "/api/v1/users", {
      method: "POST",
      token: driverWeb.accessToken,
      expectedStatus: 403,
      body: {
        email: `${unique}-forbidden@example.test`,
        fullName: "Forbidden User",
        password: "blocked-123",
        roleCodes: ["driver"]
      }
    });
    const mobileForbiddenOrder = await httpRequest(base, "/api/v1/orders", {
      method: "POST",
      token: driverMobile.accessToken,
      expectedStatus: 403,
      body: {
        points: [
          { type: "loading", addressText: "mobile forbidden loading" },
          { type: "unloading", addressText: "mobile forbidden unloading" }
        ]
      }
    });
    const fileContent = await httpRequest(base, `/api/v1/files/${state.attachmentFileId}/content`, {
      token: admin.accessToken
    });
    const crossOrgFile = await httpRequest(base, `/api/v1/files/${state.attachmentFileId}/content`, {
      token: secondAdmin.accessToken,
      expectedStatus: 404
    });
    const desktopOrder = await httpRequest(base, `/api/v1/orders/${state.orderId}`, {
      token: desktopAdmin.accessToken
    });
    const webOrder = await httpRequest(base, `/api/v1/orders/${state.orderId}`, {
      token: admin.accessToken
    });
    const desktopDocuments = await httpRequest(base, `/api/v1/documents/orders/${state.orderId}`, {
      token: desktopAdmin.accessToken
    });

    assert.equal(forbiddenUserCreate.data.error.code, "FORBIDDEN");
    assert.equal(mobileForbiddenOrder.data.error.code, "FORBIDDEN");
    assert.equal(Buffer.from(fileContent.data.base64, "base64").toString("utf8"), "P0 signed document body");
    assert.equal(crossOrgFile.data.error.code, "NOT_FOUND");
    assert.equal(desktopOrder.data.order.status, webOrder.data.order.status);
    assert.equal(desktopDocuments.data.data.some((item: any) => item.fileId === state.attachmentFileId), true);
  });
});

async function startApi(t: any) {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: true
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  };
}

async function login(base: string, body: {
  email: string;
  password: string;
  clientType: "web" | "desktop" | "mobile";
  deviceId: string;
  deviceLabel?: string;
}): Promise<Session> {
  const result = await httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: body.email,
      password: body.password,
      clientType: body.clientType,
      deviceId: body.deviceId,
      deviceLabel: body.deviceLabel ?? body.deviceId
    }
  });
  return result.data;
}

async function mobileLogin(base: string, deviceId: string): Promise<Session> {
  const result = await httpRequest(base, "/api/v1/mobile/auth/login", {
    method: "POST",
    body: {
      email: "driver@demo.local",
      password: "demo-driver-123",
      deviceId,
      deviceLabel: "P0 driver phone"
    }
  });
  return result.data;
}

async function httpRequest<T = any>(base: string, path: string, options: {
  method?: string;
  token?: string;
  body?: Record<string, unknown>;
  expectedStatus?: number;
} = {}): Promise<HttpResult<T>> {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, options.expectedStatus ?? 200, `${options.method ?? "GET"} ${path}: ${text}`);
  return { status: response.status, data, headers: response.headers };
}
