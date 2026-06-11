import test, { type TestContext } from "node:test";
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
  permissions: string[];
  user: {
    id: string;
    email: string;
    fullName: string;
    roleCodes: string[];
  };
};

test("manager commercial office workflow covers cards, pre-orders, interactions, claims and reports", async (t) => {
  const { base } = await startApi(t);
  const { manager } = await createManagerContext(base, unique("crm-office"));

  assert.equal(manager.permissions.includes("crm.read"), true);
  assert.equal(manager.permissions.includes("crm.manage"), true);
  assert.equal(manager.permissions.includes("crm.reports"), true);
  assert.equal(manager.permissions.includes("admin_platform.read"), false);
  assert.equal(manager.permissions.includes("admin_platform.manage"), false);

  const clientCard = await httpRequest(base, "/api/v1/commercial-office/cards", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      partyKind: "client",
      counterpartyName: `CRM Client ${unique("client")}`,
      counterpartyInn: uniqueInn(),
      managerUserId: manager.user.id,
      tags: ["key-account", "contract"],
      terms: {
        agreementNumber: "CO-2026-001",
        agreementStatus: "active",
        rateBasis: "contract",
        rateAmount: 158000,
        rateCurrency: "RUB",
        paymentTerms: "10 days after signed documents",
        paymentDelayDays: 10,
        specialRequirements: ["temperature_control", "original_documents_in_5_days"]
      }
    }
  });
  const carrierCard = await httpRequest(base, "/api/v1/commercial-office/cards", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      partyKind: "carrier",
      counterpartyName: `CRM Carrier ${unique("carrier")}`,
      counterpartyInn: uniqueInn(),
      terms: {
        agreementStatus: "active",
        rateBasis: "tariff_grid",
        rateAmount: 145000,
        rateCurrency: "RUB",
        specialRequirements: ["own_fleet"]
      }
    }
  });
  await httpRequest(base, "/api/v1/commercial-office/cards", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      partyKind: "partner",
      counterpartyName: `CRM Partner ${unique("partner")}`,
      counterpartyInn: uniqueInn(),
      tags: ["broker"]
    }
  });

  const cards = await httpRequest(base, "/api/v1/commercial-office/cards", { token: manager.accessToken });
  assert.equal(cards.data.data.some((item: { id: string; terms?: { agreementNumber?: string } }) => (
    item.id === clientCard.data.id && item.terms?.agreementNumber === "CO-2026-001"
  )), true);
  assert.equal(cards.data.data.some((item: { id: string; partyKind: string }) => (
    item.id === carrierCard.data.id && item.partyKind === "carrier"
  )), true);

  const request = await httpRequest(base, "/api/v1/commercial-office/client-requests", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      cardId: clientCard.data.id,
      managerUserId: manager.user.id,
      direction: {
        from: "Moscow",
        to: "Kazan"
      },
      cargo: {
        name: "CRM commercial cargo",
        weightKg: 8200
      },
      targetPriceAmount: 158000,
      expectedCarrierCostAmount: 145000,
      specialRequirements: ["temperature_control"],
      plannedStartAt: "2026-06-21T08:00:00Z",
      plannedEndAt: "2026-06-22T18:00:00Z"
    }
  });

  await httpRequest(base, "/api/v1/commercial-office/interactions", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      subjectType: "client",
      cardId: clientCard.data.id,
      clientRequestId: request.data.id,
      channel: "call",
      direction: "inbound",
      summary: "Client confirmed rate and document requirements.",
      outcome: "ready_to_convert",
      nextActionAt: "2026-06-20T16:00:00Z"
    }
  });

  const claim = await httpRequest(base, "/api/v1/commercial-office/claims", {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      subjectType: "client",
      cardId: clientCard.data.id,
      title: "Document package complaint",
      description: "Client expects originals within five days.",
      severity: "medium"
    }
  });
  assert.equal(claim.data.status, "open");

  const converted = await httpRequest(base, `/api/v1/commercial-office/client-requests/${request.data.id}/convert`, {
    method: "POST",
    token: manager.accessToken,
    expectedStatus: 201,
    body: {
      carrierCounterpartyId: carrierCard.data.counterpartyId,
      responsibleUserId: manager.user.id,
      note: "Converted from commercial office pre-order."
    }
  });
  assert.equal(converted.data.request.status, "converted");
  assert.equal(Boolean(converted.data.order.order.id), true);

  const workspace = await httpRequest(base, "/api/v1/commercial-office/workspace", { token: manager.accessToken });
  assert.equal(workspace.data.metrics.cards >= 3, true);
  assert.equal(workspace.data.metrics.convertedRequests >= 1, true);
  assert.equal(workspace.data.metrics.openClaims >= 1, true);
  assert.equal(workspace.data.requests.some((item: { id: string; convertedOrderId?: string }) => (
    item.id === request.data.id && item.convertedOrderId === converted.data.order.order.id
  )), true);
  assert.equal(workspace.data.interactions.some((item: { clientRequestId?: string }) => item.clientRequestId === request.data.id), true);

  for (const groupBy of ["client", "direction", "carrier", "manager", "margin"]) {
    const report = await httpRequest(base, `/api/v1/commercial-office/reports/${groupBy}`, {
      token: manager.accessToken
    });
    assert.equal(report.data.type, "commercial");
    assert.equal(report.data.groupBy, groupBy);
    assert.equal(report.data.rows.length > 0, true);
  }

  const adminPlatformDenied = await httpRequest(base, "/api/v1/admin-platform/workspace", {
    token: manager.accessToken,
    expectedStatus: 403
  });
  assert.equal(adminPlatformDenied.data.error.code, "FORBIDDEN");
});

async function startApi(t: TestContext) {
  const server = createServer((request, response) => {
    routeRequest({
      env: "test",
      runtimeProfile: "local-dev",
      serviceName: "api-test",
      host: "127.0.0.1",
      port: 0,
      publicBaseUrl: "http://127.0.0.1:4100",
      webOrigin: "http://localhost:4200",
      allowedOrigins: ["http://localhost:4200"],
      allowedHosts: ["127.0.0.1", "localhost"],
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
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  };
}

async function createManagerContext(base: string, suffix: string) {
  const admin = await httpRequest<Session>(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: "admin@demo.local",
      password: "demo-admin-123"
    }
  });
  const managerEmail = `manager.${suffix}@demo.local`;
  const managerPassword = `manager-${suffix}-123`;
  await httpRequest(base, "/api/v1/users", {
    method: "POST",
    token: admin.data.accessToken,
    expectedStatus: 201,
    body: {
      email: managerEmail,
      fullName: `Commercial Manager ${suffix}`,
      password: managerPassword,
      roleCodes: ["manager"]
    }
  });
  const manager = await httpRequest<Session>(base, "/api/v1/auth/login", {
    method: "POST",
    body: {
      email: managerEmail,
      password: managerPassword
    }
  });

  return {
    admin: admin.data,
    manager: manager.data
  };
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

function unique(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function uniqueInn() {
  return `${Math.floor(1_000_000_000 + Math.random() * 8_999_999_999)}`;
}
