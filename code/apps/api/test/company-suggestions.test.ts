import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { routeRequest } from "../src/routes.ts";

const DADATA_SUGGEST_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/party";
const FNS_EGRUL_BASE_URL = "https://fns-egrul.example.test/";

test("company suggestions are available without authorization for known registry queries", async (t) => {
  withoutDaDataEnv(t);
  const base = await startApiServer(t);

  for (const [query, expected] of [
    ["газпром", { name: "Газпром", inn: "7736050003" }],
    ["сбер", { name: "Сбер", inn: "7707083893" }],
    ["7707083893", { name: "Сбер", inn: "7707083893" }],
    ["яндекс", { name: "Яндекс", inn: "7736207543" }],
    ["деловые линии", { name: "Деловые Линии", inn: "7826156685" }]
  ] as const) {
    const response = await httpJson(base, `/api/v1/company-suggestions?query=${encodeURIComponent(query)}`);
    assert.equal(response.status, 200);
    assert.equal(Array.isArray(response.data.data), true);
    assert.equal(response.data.meta.provider, "local_catalog");
    assert.equal(response.data.meta.cached, false);
    assert.equal(response.data.data[0]?.name, expected.name);
    assert.equal(response.data.data[0]?.inn, expected.inn);
    assert.equal(response.data.data[0]?.legalName.length > 0, true);
    assert.equal(response.data.data[0]?.ogrn.length > 0, true);
    assert.equal(response.data.data[0]?.legalAddress.length > 0, true);
    assert.equal(response.data.data[0]?.status, "active");
  }
});

test("company suggestions return an empty list when there is no company match", async (t) => {
  withoutDaDataEnv(t);
  const base = await startApiServer(t);
  const response = await httpJson(base, "/api/v1/company-suggestions?query=%D0%9E%D0%9E%D0%9E%20%D0%A0%D0%BE%D0%BC%D0%B0%D1%88%D0%BA%D0%B0%2077");

  assert.equal(response.status, 200);
  assert.deepEqual(response.data, {
    data: [],
    meta: {
      provider: "local_catalog",
      cached: false
    }
  });
});

test("company suggestions use backend DaData lookup and cache repeated queries", async (t) => {
  const base = await startApiServer(t);
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.DADATA_API_KEY;
  const originalCargoRunApiKey = process.env.CARGORUN_DADATA_API_KEY;
  const query = `ООО Тестовый перевозчик ${Date.now().toString(36)}`;
  let dadataCalls = 0;

  delete process.env.CARGORUN_DADATA_API_KEY;
  process.env.DADATA_API_KEY = "test-dadata-key";
  globalThis.fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

    if (url === DADATA_SUGGEST_URL) {
      dadataCalls += 1;
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body ?? "{}"));
      assert.equal(init?.method, "POST");
      assert.equal(headers.get("authorization"), "Token test-dadata-key");
      assert.equal(headers.get("accept"), "application/json");
      assert.equal(body.query, query);
      assert.equal(body.count, 5);
      assert.deepEqual(body.status, ["ACTIVE"]);

      return new Response(JSON.stringify({
        suggestions: [
          {
            value: "ООО ТЕСТОВЫЙ ПЕРЕВОЗЧИК",
            unrestricted_value: "ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ \"ТЕСТОВЫЙ ПЕРЕВОЗЧИК\"",
            data: {
              inn: "7701234560",
              kpp: "770101001",
              ogrn: "1237700000009",
              state: {
                status: "ACTIVE"
              },
              name: {
                short_with_opf: "ООО ТЕСТОВЫЙ ПЕРЕВОЗЧИК",
                full_with_opf: "ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ \"ТЕСТОВЫЙ ПЕРЕВОЗЧИК\""
              },
              address: {
                unrestricted_value: "109012, г Москва, ул Ильинка, д 4"
              }
            }
          }
        ]
      }), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8"
        }
      });
    }

    return originalFetch(input, init);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.DADATA_API_KEY;
    else process.env.DADATA_API_KEY = originalApiKey;
    if (originalCargoRunApiKey === undefined) delete process.env.CARGORUN_DADATA_API_KEY;
    else process.env.CARGORUN_DADATA_API_KEY = originalCargoRunApiKey;
  });

  const first = await httpJson(base, `/api/v1/company-suggestions?query=${encodeURIComponent(query)}`);
  const second = await httpJson(base, `/api/v1/company-suggestions?query=${encodeURIComponent(query)}`);

  assert.equal(first.status, 200);
  assert.equal(first.data.meta.provider, "dadata");
  assert.equal(first.data.meta.cached, false);
  assert.deepEqual(first.data.data, [{
    name: "ООО Тестовый Перевозчик",
    legalName: "ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ \"ТЕСТОВЫЙ ПЕРЕВОЗЧИК\"",
    inn: "7701234560",
    kpp: "770101001",
    ogrn: "1237700000009",
    legalAddress: "109012, г Москва, ул Ильинка, д 4",
    status: "active"
  }]);

  assert.equal(second.status, 200);
  assert.equal(second.data.meta.provider, "dadata");
  assert.equal(second.data.meta.cached, true);
  assert.equal(dadataCalls, 1);
});

test("company suggestions can use official FNS EGRUL/EGRIP lookup when enabled", async (t) => {
  withoutCompanyProviderEnv(t);
  const base = await startApiServer(t);
  const originalFetch = globalThis.fetch;
  const query = `7701234560-${Date.now().toString(36)}`;
  let fnsSearchCalls = 0;
  let fnsResultCalls = 0;

  process.env.CARGORUN_FNS_EGRUL_ENABLED = "true";
  process.env.CARGORUN_FNS_EGRUL_BASE_URL = FNS_EGRUL_BASE_URL;
  globalThis.fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

    if (url === FNS_EGRUL_BASE_URL) {
      fnsSearchCalls += 1;
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init?.headers).get("x-requested-with"), "XMLHttpRequest");
      assert.equal(new URLSearchParams(String(init?.body)).get("query"), query);
      return jsonResponse({ t: "test-fns-token", captchaRequired: false });
    }

    if (url.startsWith(`${FNS_EGRUL_BASE_URL}search-result/test-fns-token`)) {
      fnsResultCalls += 1;
      return jsonResponse({
        rows: [{
          c: "ООО ТЕСТОВЫЙ ПЕРЕВОЗЧИК",
          cnt: "1",
          g: "ГЕНЕРАЛЬНЫЙ ДИРЕКТОР: Иванов Иван Иванович",
          i: "7701234560",
          k: "ul",
          n: "ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ \"ТЕСТОВЫЙ ПЕРЕВОЗЧИК\"",
          o: "1237700000009",
          p: "770101001",
          r: "21.05.2026",
          rn: "Г.Москва"
        }]
      });
    }

    return originalFetch(input, init);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await httpJson(base, `/api/v1/company-suggestions?query=${encodeURIComponent(query)}`);

  assert.equal(response.status, 200);
  assert.equal(response.data.meta.provider, "fns_egrul");
  assert.equal(response.data.meta.cached, false);
  assert.equal(response.data.data[0].inn, "7701234560");
  assert.equal(response.data.data[0].kpp, "770101001");
  assert.equal(response.data.data[0].ogrn, "1237700000009");
  assert.equal(response.data.data[0].registryKind, "legal");
  assert.equal(response.data.data[0].registryStatus, "active");
  assert.equal(response.data.data[0].regionName, "Г.Москва");
  assert.equal(fnsSearchCalls, 1);
  assert.equal(fnsResultCalls, 1);
});

test("strict signup rejects requisites that do not match official FNS registry", async (t) => {
  withoutCompanyProviderEnv(t);
  const base = await startApiServer(t);
  const originalFetch = globalThis.fetch;
  const suffix = Date.now().toString(36);

  process.env.CARGORUN_FNS_EGRUL_ENABLED = "true";
  process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP = "true";
  process.env.CARGORUN_FNS_EGRUL_BASE_URL = FNS_EGRUL_BASE_URL;
  globalThis.fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

    if (url === FNS_EGRUL_BASE_URL) {
      return jsonResponse({ t: "strict-fns-token", captchaRequired: false });
    }

    if (url.startsWith(`${FNS_EGRUL_BASE_URL}search-result/strict-fns-token`)) {
      return jsonResponse({
        rows: [{
          c: "ПАО СБЕРБАНК",
          cnt: "1",
          i: "7707083893",
          k: "ul",
          n: "ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО \"СБЕРБАНК РОССИИ\"",
          o: "1027700132195",
          p: "773601001",
          r: "16.08.2002",
          rn: "Г.Москва"
        }]
      });
    }

    return originalFetch(input, init);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const mismatch = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Сбер",
      legalName: "Публичное акционерное общество \"Сбербанк России\"",
      inn: "7707083893",
      kpp: "770101001",
      ogrn: "1027700132195",
      legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
      adminEmail: `signup-fns-mismatch-${suffix}@example.test`,
      adminFullName: "FNS Mismatch",
      adminPassword: "signup-password-123"
    }
  });

  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.data.error.message, "КПП не совпадает с данными ФНС для этого ИНН/ОГРН.");
});

test("organization signup stores validated legal requisites and accepts IP without KPP", async (t) => {
  const base = await startApiServer(t);
  const suffix = Date.now().toString(36);

  const legalSignup = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Сбер",
      legalName: "Публичное акционерное общество \"Сбербанк России\"",
      inn: "7707083893",
      kpp: "773601001",
      ogrn: "1027700132195",
      legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
      ownerPosition: "Генеральный директор",
      adminEmail: `signup-full-${suffix}@example.test`,
      adminFullName: "Full Signup",
      adminPassword: "signup-password-123"
    }
  });

  assert.equal(legalSignup.status, 201);
  assert.equal(legalSignup.data.organization.name, "Сбер");
  assert.equal(legalSignup.data.organization.legalName, "Публичное акционерное общество \"Сбербанк России\"");
  assert.equal(legalSignup.data.organization.inn, "7707083893");
  assert.equal(legalSignup.data.organization.kpp, "773601001");
  assert.equal(legalSignup.data.organization.ogrn, "1027700132195");
  assert.equal(legalSignup.data.organization.legalAddress, "117312, г. Москва, ул. Вавилова, д. 19");
  assert.equal(legalSignup.data.organization.ownerPosition, "Генеральный директор");

  const ipSignup = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "ИП Петров Иван Сергеевич",
      legalName: "Индивидуальный предприниматель ПЕТРОВ ИВАН СЕРГЕЕВИЧ",
      inn: "312300000063",
      ogrn: "323310000000000",
      kpp: "",
      legalAddress: "308009, Белгородская область, г. Белгород, пр-т Славы, д. 12",
      adminEmail: `signup-ip-${suffix}@example.test`,
      adminFullName: "IP Signup",
      adminPassword: "signup-password-123"
    }
  });

  assert.equal(ipSignup.status, 201);
  assert.equal(ipSignup.data.organization.name, "ИП Петров Иван Сергеевич");
  assert.equal(ipSignup.data.organization.legalName, "Индивидуальный предприниматель ПЕТРОВ ИВАН СЕРГЕЕВИЧ");
  assert.equal(ipSignup.data.organization.inn, "312300000063");
  assert.equal(ipSignup.data.organization.ogrn, "323310000000000");
  assert.equal(ipSignup.data.organization.legalAddress, "308009, Белгородская область, г. Белгород, пр-т Славы, д. 12");
  assert.equal("kpp" in ipSignup.data.organization, false);
});

test("organization signup rejects missing or invalid company requisites", async (t) => {
  const base = await startApiServer(t);
  const suffix = Date.now().toString(36);

  const missingRequisites = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Legacy Minimal Org",
      adminEmail: `signup-legacy-${suffix}@example.test`,
      adminFullName: "Legacy Signup",
      adminPassword: "legacy-password-123"
    }
  });

  assert.equal(missingRequisites.status, 400);
  assert.equal(
    missingRequisites.data.error.message,
    "Заполните название компании, ИНН, ОГРН, юридический адрес, почту, ФИО и пароль руководителя."
  );

  const invalidLegalKpp = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Broken Legal",
      legalName: "Общество с ограниченной ответственностью \"BROKEN LEGAL\"",
      inn: "7707083893",
      kpp: "123",
      ogrn: "1027700132195",
      legalAddress: "г. Москва, ул. Тестовая, д. 1",
      adminEmail: `signup-invalid-kpp-${suffix}@example.test`,
      adminFullName: "Invalid Legal",
      adminPassword: "invalid-password-123"
    }
  });

  assert.equal(invalidLegalKpp.status, 400);
  assert.equal(invalidLegalKpp.data.error.message, "КПП юрлица должен содержать 9 цифр и быть похожим на реальный КПП.");

  const mismatchedKinds = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "Broken Mixed",
      legalName: "Общество с ограниченной ответственностью \"BROKEN MIXED\"",
      inn: "7707083893",
      kpp: "773601001",
      ogrn: "323310000000000",
      legalAddress: "г. Москва, ул. Тестовая, д. 2",
      adminEmail: `signup-invalid-kind-${suffix}@example.test`,
      adminFullName: "Invalid Mixed",
      adminPassword: "invalid-password-123"
    }
  });

  assert.equal(mismatchedKinds.status, 400);
  assert.equal(mismatchedKinds.data.error.message, "ИНН и ОГРН должны относиться к одному типу компании: юрлицо или ИП.");

  const invalidIpKpp = await httpJson(base, "/api/v1/organizations", {
    method: "POST",
    body: {
      organizationName: "ИП С Ошибкой",
      legalName: "Индивидуальный предприниматель С ОШИБКОЙ",
      inn: "312300000063",
      kpp: "770101001",
      ogrn: "323310000000000",
      legalAddress: "г. Белгород, пр-т Славы, д. 1",
      adminEmail: `signup-invalid-ip-kpp-${suffix}@example.test`,
      adminFullName: "Invalid IP",
      adminPassword: "invalid-password-123"
    }
  });

  assert.equal(invalidIpKpp.status, 400);
  assert.equal(invalidIpKpp.data.error.message, "Для ИП поле КПП должно быть пустым.");
});

function withoutDaDataEnv(t: { after: (callback: () => void) => void }) {
  withoutCompanyProviderEnv(t);
}

function withoutCompanyProviderEnv(t: { after: (callback: () => void) => void }) {
  const originalApiKey = process.env.DADATA_API_KEY;
  const originalCargoRunApiKey = process.env.CARGORUN_DADATA_API_KEY;
  const originalFnsEnabled = process.env.CARGORUN_FNS_EGRUL_ENABLED;
  const originalFnsStrict = process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP;
  const originalFnsBaseUrl = process.env.CARGORUN_FNS_EGRUL_BASE_URL;
  delete process.env.DADATA_API_KEY;
  delete process.env.CARGORUN_DADATA_API_KEY;
  delete process.env.CARGORUN_FNS_EGRUL_ENABLED;
  delete process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP;
  delete process.env.CARGORUN_FNS_EGRUL_BASE_URL;
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.DADATA_API_KEY;
    else process.env.DADATA_API_KEY = originalApiKey;
    if (originalCargoRunApiKey === undefined) delete process.env.CARGORUN_DADATA_API_KEY;
    else process.env.CARGORUN_DADATA_API_KEY = originalCargoRunApiKey;
    if (originalFnsEnabled === undefined) delete process.env.CARGORUN_FNS_EGRUL_ENABLED;
    else process.env.CARGORUN_FNS_EGRUL_ENABLED = originalFnsEnabled;
    if (originalFnsStrict === undefined) delete process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP;
    else process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP = originalFnsStrict;
    if (originalFnsBaseUrl === undefined) delete process.env.CARGORUN_FNS_EGRUL_BASE_URL;
    else process.env.CARGORUN_FNS_EGRUL_BASE_URL = originalFnsBaseUrl;
  });
}

async function startApiServer(t: { after: (callback: () => Promise<void> | void) => void }) {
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
      response.end(JSON.stringify({ error: { code: "TEST_ERROR", message: error instanceof Error ? error.message : String(error) } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function httpJson(
  base: string,
  path: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
  } = {}
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: options.body ? { "content-type": "application/json; charset=utf-8" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  return {
    status: response.status,
    data: text ? JSON.parse(text) : null
  };
}

function jsonResponse(payload: unknown, init: { status?: number } = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
  });
}
