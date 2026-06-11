import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer, request as nodeRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

test("fuel routes require authentication and enforce permissions", { concurrency: false }, async (t) => {
  const base = await startServer(t);
  const unauthenticated = await httpRequest(base, "/api/v1/fuel/stations", { status: 401 });
  const driver = await login(base, "driver@demo.local", "demo-driver-123");
  const forbiddenCards = await httpRequest(base, "/api/v1/fuel/cards", {
    method: "POST",
    token: driver.data.accessToken,
    status: 403,
    body: {
      cardNumber: uniqueValue("forbidden-card"),
      provider: "DemoFuel"
    }
  });
  const forbiddenReport = await httpRequest(base, "/api/v1/fuel/reports/plan-fact", {
    token: driver.data.accessToken,
    status: 403
  });

  assert.equal(unauthenticated.data.error.code, "AUTH_REQUIRED");
  assert.equal(forbiddenCards.data.error.code, "FORBIDDEN");
  assert.equal(forbiddenReport.data.error.code, "FORBIDDEN");
});

test("fuel routes return stable validation and not-found errors", { concurrency: false }, async (t) => {
  const base = await startServer(t);
  const admin = await login(base, "admin@demo.local", "demo-admin-123");
  const token = admin.data.accessToken;
  const vehicleId = await createVehicle(base, token, "validation");
  const invalidJson = await httpRequest(base, "/api/v1/fuel/stations", {
    method: "POST",
    token,
    status: 400,
    rawBody: "{"
  });
  const nullJsonBody = await httpRequest(base, "/api/v1/fuel/stations", {
    method: "POST",
    token,
    status: 400,
    rawBody: "null"
  });
  const invalidCard = await httpRequest(base, "/api/v1/fuel/cards", {
    method: "POST",
    token,
    status: 400,
    body: { provider: "DemoFuel" }
  });
  const invalidPolicy = await httpRequest(base, "/api/v1/fuel/policies", {
    method: "POST",
    token,
    status: 400,
    body: { vehicleId }
  });
  const missingOrderPlan = await httpRequest(base, "/api/v1/fuel/orders/order_missing/plans", {
    method: "POST",
    token,
    status: 404,
    body: { startFuelLiters: 10 }
  });
  const noTelemetryNearby = await httpRequest(base, `/api/v1/fuel/vehicles/${vehicleId}/nearby-stations/check`, {
    method: "POST",
    token,
    status: 400,
    body: {}
  });
  const station = await httpRequest(base, "/api/v1/fuel/stations", {
    method: "POST",
    token,
    status: 201,
    body: {
      name: uniqueValue("Validation station"),
      addressText: "Москва, Тверская улица, 1"
    }
  });
  const invalidPrice = await httpRequest(base, `/api/v1/fuel/stations/${station.data.id}/prices`, {
    method: "POST",
    token,
    status: 400,
    body: {
      fuelType: "diesel",
      pricePerLiter: 0
    }
  });

  assert.equal(invalidJson.data.error.code, "BAD_REQUEST");
  assert.equal(nullJsonBody.data.error.code, "BAD_REQUEST");
  assert.equal(nullJsonBody.data.error.message, "Запрос должен быть передан в корректном формате.");
  assert.equal(invalidCard.data.error.code, "FUEL_CARD_NUMBER_REQUIRED");
  assert.equal(invalidPolicy.data.error.code, "FUEL_POLICY_NAME_REQUIRED");
  assert.equal(missingOrderPlan.data.error.code, "FUEL_ORDER_NOT_FOUND");
  assert.equal(noTelemetryNearby.data.error.code, "FUEL_LOCATION_REQUIRED");
  assert.equal(invalidPrice.data.error.code, "FUEL_PRICE_INVALID");
});

test("fuel routes support cards policies plans rebuild sensors nearby checks and report", { concurrency: false }, async (t) => {
  const base = await startServer(t);
  const startedAt = new Date(Date.now() - 1000).toISOString();
  const runId = uniqueValue("fuel");
  const admin = await login(base, "admin@demo.local", "demo-admin-123");
  const token = admin.data.accessToken;
  const vehicleId = await createVehicle(base, token, runId);
  const station = await httpRequest(base, "/api/v1/fuel/stations", {
    method: "POST",
    token,
    status: 201,
    body: {
      name: `АЗС ${runId}`,
      network: "DemoFuel",
      addressText: "Москва, Тверская улица, 1",
      amenities: ["truck_parking"]
    }
  });
  await httpRequest(base, `/api/v1/fuel/stations/${station.data.id}/prices`, {
    method: "POST",
    token,
    status: 201,
    body: {
      fuelType: "diesel",
      pricePerLiter: 62,
      discountPercent: 5
    }
  });
  const stationPatch = await httpRequest(base, `/api/v1/fuel/stations/${station.data.id}`, {
    method: "PATCH",
    token,
    body: { network: "UpdatedFuel" }
  });
  const card = await httpRequest(base, "/api/v1/fuel/cards", {
    method: "POST",
    token,
    status: 201,
    body: {
      cardNumber: `CARD-${runId}`,
      provider: "DemoFuel",
      vehicleId,
      transactionLimitAmount: 1000,
      dailyLimitLiters: 100
    }
  });
  const cardPatch = await httpRequest(base, `/api/v1/fuel/cards/${card.data.id}`, {
    method: "PATCH",
    token,
    body: {
      transactionLimitAmount: 2000,
      dailyLimitLiters: 120
    }
  });
  const blockedCard = await httpRequest(base, `/api/v1/fuel/cards/${card.data.id}/block`, {
    method: "POST",
    token
  });
  const unblockedCard = await httpRequest(base, `/api/v1/fuel/cards/${card.data.id}/unblock`, {
    method: "POST",
    token
  });
  const cards = await httpRequest(base, "/api/v1/fuel/cards", { token });
  const policy = await httpRequest(base, "/api/v1/fuel/policies", {
    method: "POST",
    token,
    status: 201,
    body: {
      name: `Policy ${runId}`,
      vehicleId,
      consumptionLPer100Km: 30,
      reserveLiters: 80,
      minRefuelLiters: 60,
      maxRefuelLiters: 450,
      maxPricePerLiter: 61,
      preferredStationIds: [station.data.id]
    }
  });
  const policyPatch = await httpRequest(base, `/api/v1/fuel/policies/${policy.data.id}`, {
    method: "PATCH",
    token,
    body: {
      reserveLiters: 90,
      maxRefuelLiters: 400
    }
  });
  const policies = await httpRequest(base, "/api/v1/fuel/policies", { token });
  const order = await httpRequest(base, "/api/v1/orders", {
    method: "POST",
    token,
    status: 201,
    body: {
      plannedStartAt: "2026-09-03T08:00:00Z",
      plannedEndAt: "2026-09-03T20:00:00Z",
      priceAmount: 120000,
      points: [
        { type: "loading", addressText: "Москва, склад" },
        { type: "unloading", addressText: "Казань, терминал" }
      ]
    }
  });
  await httpRequest(base, `/api/v1/orders/${order.data.order.id}/assignments`, {
    method: "POST",
    token,
    status: 201,
    body: { vehicleId }
  });
  const plan = await httpRequest(base, `/api/v1/fuel/orders/${order.data.order.id}/plans`, {
    method: "POST",
    token,
    status: 201,
    body: {
      policyId: policy.data.id,
      startFuelLiters: 30
    }
  });
  const planDetails = await httpRequest(base, `/api/v1/fuel/plans/${plan.data.id}`, { token });
  const rebuilt = await httpRequest(base, `/api/v1/fuel/plans/${plan.data.id}/rebuild`, {
    method: "POST",
    token,
    body: {
      policyId: policy.data.id,
      startFuelLiters: 120
    }
  });
  const actualRefuel = await httpRequest(base, `/api/v1/fuel/plans/${rebuilt.data.id}/actual-refuels`, {
    method: "POST",
    token,
    status: 201,
    body: {
      stationId: station.data.id,
      fuelCardId: card.data.id,
      liters: rebuilt.data.plannedFuelLiters + 40,
      pricePerLiter: 62,
      capturedAt: "2026-09-03T10:00:00Z"
    }
  });
  const sensorRefuel = await httpRequest(base, `/api/v1/fuel/plans/${rebuilt.data.id}/actual-refuels`, {
    method: "POST",
    token,
    status: 201,
    body: {
      source: "sensor",
      liters: 12,
      capturedAt: "2026-09-03T10:30:00Z"
    }
  });
  const planTransactions = await httpRequest(base, `/api/v1/fuel/plans/${rebuilt.data.id}/actual-refuels`, { token });
  const fuelTransactions = await httpRequest(base, `/api/v1/fuel/transactions?planId=${rebuilt.data.id}`, { token });
  const sensorTransactions = await httpRequest(base, `/api/v1/fuel/transactions?source=sensor&vehicleId=${vehicleId}`, { token });
  const telemetry = await httpRequest(base, "/api/v1/tracking/ingest", {
    method: "POST",
    token,
    status: 201,
    body: {
      source: "tracker",
      provider: "demo",
      vehicleId,
      orderId: order.data.order.id,
      lat: station.data.lat,
      lon: station.data.lon,
      sensors: { fuelLevelLiters: 320 },
      capturedAt: "2026-09-03T09:00:00Z",
      dedupeKey: `fuel-sensor-${runId}`
    }
  });
  const sensorSync = await httpRequest(base, `/api/v1/fuel/vehicles/${vehicleId}/sensors/sync`, {
    method: "POST",
    token,
    status: 201,
    body: {
      orderId: order.data.order.id,
      from: "2026-09-03T08:00:00Z",
      to: "2026-09-03T11:00:00Z"
    }
  });
  const nearby = await httpRequest(base, `/api/v1/fuel/vehicles/${vehicleId}/nearby-stations/check`, {
    method: "POST",
    token,
    status: 201,
    body: { radiusKm: 2 }
  });
  const plans = await httpRequest(base, `/api/v1/fuel/plans?orderId=${order.data.order.id}`, { token });
  const events = await httpRequest(base, `/api/v1/fuel/events?vehicleId=${vehicleId}`, { token });
  const report = await httpRequest(base, `/api/v1/fuel/reports/plan-fact?from=${encodeURIComponent(startedAt)}`, {
    token
  });

  assert.equal(cards.data.data.some((item: { id: string }) => item.id === card.data.id), true);
  assert.equal(stationPatch.data.network, "UpdatedFuel");
  assert.equal(cardPatch.data.transactionLimitAmount, 2000);
  assert.equal(blockedCard.data.status, "blocked");
  assert.equal(unblockedCard.data.status, "active");
  assert.equal(policies.data.data.some((item: { id: string }) => item.id === policy.data.id), true);
  assert.equal(policyPatch.data.reserveLiters, 90);
  assert.equal(policyPatch.data.maxRefuelLiters, 400);
  assert.equal(plan.data.routeVersionId.length > 0, true);
  assert.equal(plan.data.policyId, policy.data.id);
  assert.equal(planDetails.data.id, plan.data.id);
  assert.equal(planDetails.data.stops[0].stationId, station.data.id);
  assert.equal(rebuilt.data.status, "replanned");
  assert.equal(rebuilt.data.revision, 2);
  assert.equal(plans.data.data.some((item: { id: string }) => item.id === plan.data.id), true);
  assert.equal(plans.data.data.some((item: { id: string }) => item.id === rebuilt.data.id), true);
  assert.equal(actualRefuel.data.refuel.financeExpenseId.startsWith("fexp_"), true);
  assert.equal(actualRefuel.data.events.some((event: { type: string }) => event.type === "card_limit_exceeded"), true);
  assert.equal(actualRefuel.data.events.some((event: { type: string }) => event.type === "plan_fact_deviation"), true);
  assert.equal(sensorRefuel.data.refuel.source, "sensor");
  assert.equal(sensorRefuel.data.refuel.sourceTrust, 0.75);
  assert.equal(sensorRefuel.data.refuel.financeExpenseId, undefined);
  assert.equal(planTransactions.data.data.some((item: { id: string }) => item.id === actualRefuel.data.refuel.id), true);
  assert.equal(fuelTransactions.data.data.some((item: { id: string }) => item.id === sensorRefuel.data.refuel.id), true);
  assert.equal(sensorTransactions.data.data.every((item: { source: string }) => item.source === "sensor"), true);
  assert.equal(telemetry.data.status, "accepted");
  assert.equal(sensorSync.data.data.length, 1);
  assert.equal(sensorSync.data.data[0].fuelLevelLiters, 320);
  assert.equal(nearby.data.data.some((item: { station: { id: string } }) => item.station.id === station.data.id), true);
  assert.equal(nearby.data.events.some((event: { type: string }) => event.type === "near_station_push"), true);
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "card_limit_exceeded"), true);
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "near_station_push"), true);
  assert.equal(events.data.data.some((event: { type: string }) => event.type === "plan_fact_deviation"), true);
  assert.equal(report.data.totals.plans, 2);
  assert.equal(report.data.totals.trustedActualLiters > 0, true);
  assert.equal(report.data.totals.averageSourceTrust > 0, true);
  assert.equal(report.data.rows.some((row: { planId: string; deviationLiters: number }) => row.planId === rebuilt.data.id && row.deviationLiters > 0), true);

  const archivedCard = await httpRequest(base, `/api/v1/fuel/cards/${card.data.id}/archive`, {
    method: "POST",
    token
  });
  const archivedPolicy = await httpRequest(base, `/api/v1/fuel/policies/${policy.data.id}/archive`, {
    method: "POST",
    token
  });
  const archivedStation = await httpRequest(base, `/api/v1/fuel/stations/${station.data.id}/archive`, {
    method: "POST",
    token
  });
  assert.equal(archivedCard.data.status, "archived");
  assert.equal(archivedPolicy.data.status, "archived");
  assert.equal(archivedStation.data.status, "archived");
});

async function startServer(t: TestContext) {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      serviceName: "api-test",
      port: 0,
      webOrigin: "http://localhost:4200",
      metricsEnabled: false
    }, request, response).catch((error) => {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({
        error: {
          code: "TEST_ERROR",
          message: error instanceof Error ? error.message : String(error)
        }
      }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function login(base: string, email: string, password: string) {
  return httpRequest(base, "/api/v1/auth/login", {
    method: "POST",
    body: { email, password }
  });
}

async function createVehicle(base: string, token: string, prefix: string) {
  const vehicle = await httpRequest(base, "/api/v1/master-data/vehicles", {
    method: "POST",
    token,
    status: 201,
    body: {
      plateNumber: uniqueValue(`T-${prefix}`).slice(-17).toUpperCase(),
      brand: "KAMAZ",
      model: "5490"
    }
  });
  assert.ok(vehicle.data.id);
  return vehicle.data.id as string;
}

async function httpRequest(base: string, path: string, input: {
  method?: string;
  token?: string;
  body?: unknown;
  rawBody?: string;
  status?: number;
  headers?: Record<string, string>;
} = {}) {
  const body = input.rawBody ?? (input.body !== undefined ? JSON.stringify(input.body) : undefined);
  const result = await new Promise<{ statusCode: number; bodyText: string }>((resolve, reject) => {
    const request = nodeRequest(new URL(path, base), {
      method: input.method ?? "GET",
      agent: false,
      headers: {
        connection: "close",
        ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...input.headers
      }
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.on("end", () => {
        resolve({
          statusCode: response.statusCode ?? 0,
          bodyText: Buffer.concat(chunks).toString("utf8")
        });
      });
      response.on("error", reject);
    });
    request.on("error", reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
  const data = result.bodyText ? JSON.parse(result.bodyText) : null;
  assert.equal(result.statusCode, input.status ?? 200, `${input.method ?? "GET"} ${path}: ${result.bodyText}`);
  return {
    response: {
      status: result.statusCode
    },
    data
  };
}

function uniqueValue(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}
