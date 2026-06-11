import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { buildPublicApiContract, publicRoutesForClient } from "../src/api-contract.ts";
import { InMemorySessionStore, applyShellSecurityHeaders, contentTypeForPath } from "../src/browser-shell.ts";
import { fixedRoleCodes } from "../src/contracts.ts";
import { resolveClientApiBase, resolveRuntimeProfile } from "../src/runtime-profile.ts";
import { roleCatalog } from "../../../apps/web/public/app-catalogs.js";

test("client API base keeps local-dev fallback but requires explicit shared-server URL", () => {
  assert.equal(resolveRuntimeProfile({}), "local-dev");
  assert.equal(resolveClientApiBase({}, "local-dev"), "http://127.0.0.1:4100");
  assert.equal(resolveClientApiBase({
    CARGORUN_RUNTIME_PROFILE: "local-lan",
    CARGORUN_PUBLIC_BASE_URL: "http://192.168.1.10:4100/"
  }, "local-lan"), "http://192.168.1.10:4100");
  assert.throws(
    () => resolveClientApiBase({ CARGORUN_RUNTIME_PROFILE: "local-lan" }, "local-lan"),
    /CARGORUN_API_BASE or CARGORUN_PUBLIC_BASE_URL/
  );
});

test("public API contract publishes one API boundary for web, desktop and mobile", () => {
  const contract = buildPublicApiContract({
    runtimeProfile: "local-lan",
    publicBaseUrl: "http://192.168.1.10:4100"
  });
  const desktopRoutes = publicRoutesForClient("desktop");
  const mobileRoutes = publicRoutesForClient("mobile");

  assert.equal(contract.basePath, "/api/v1");
  assert.equal(contract.clients.desktop.storageRule.includes("localStorage"), true);
  assert.equal(contract.invariants.some((item) => item.includes("localStorage/sessionStorage")), true);
  assert.equal(contract.invariants.some((item) => item.includes("only through /api/v1")), true);
  assert.equal(desktopRoutes.some((route) => route.id === "auth.login"), true);
  assert.equal(desktopRoutes.some((route) => route.id === "me.devices.logout"), true);
  assert.equal(desktopRoutes.some((route) => route.id === "mobile.driver.login"), false);
  assert.equal(mobileRoutes.some((route) => route.id === "mobile.driver.login"), true);
  assert.equal(mobileRoutes.some((route) => route.id === "me.devices.logout"), true);
});

test("browser client bundles do not persist bearer or refresh tokens in Web Storage", () => {
  const files = [
    resolve("apps/web/public/app.js"),
    resolve("apps/mobile/public/app.js")
  ];
  const forbiddenStorageTokenPattern = /(?:localStorage|sessionStorage)\s*\.\s*(?:setItem|getItem)\s*\(\s*["'`][^"'`]*(?:accessToken|refreshToken|bearer|token)/i;

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, forbiddenStorageTokenPattern, file);
  }
});

test("browser shell sessions expire according to server refresh lifetime", () => {
  const store = new InMemorySessionStore<{ userId: string }>();
  const activeId = store.create({ userId: "usr_active" }, { expiresAt: "2999-01-01T00:00:00.000Z" });
  const expiredId = store.create({ userId: "usr_expired" }, { expiresAt: "2000-01-01T00:00:00.000Z" });

  assert.deepEqual(store.get(activeId), { userId: "usr_active" });
  assert.equal(store.get(expiredId), null);
});

test("browser shell session store prunes old sessions and caps memory growth", () => {
  const store = new InMemorySessionStore<{ userId: string }>({ maxEntries: 2 });
  const firstId = store.create({ userId: "usr_first" });
  const secondId = store.create({ userId: "usr_second" });
  const thirdId = store.create({ userId: "usr_third" });

  assert.equal(store.get(firstId), null);
  assert.deepEqual(store.get(secondId), { userId: "usr_second" });
  assert.deepEqual(store.get(thirdId), { userId: "usr_third" });
  assert.equal(store.size(), 2);
});

test("browser shell serves real asset content types", () => {
  assert.equal(contentTypeForPath("brand-logo-full.png"), "image/png");
  assert.equal(contentTypeForPath("favicon.ico"), "image/x-icon");
  assert.equal(contentTypeForPath("sprite.svg"), "image/svg+xml");
  assert.equal(contentTypeForPath("app.js.map"), "application/json; charset=utf-8");
});

test("browser shell CSP stays strict by default and can allow Yandex Maps", () => {
  const defaultHeaders = captureShellSecurityHeaders();
  const defaultCsp = defaultHeaders.get("content-security-policy") ?? "";
  assert.match(defaultCsp, /script-src 'self'/);
  assert.doesNotMatch(defaultCsp, /api-maps\.yandex\.ru/);

  const yandexHeaders = captureShellSecurityHeaders({ allowYandexMaps: true });
  const yandexCsp = yandexHeaders.get("content-security-policy") ?? "";
  assert.match(yandexCsp, /script-src .*https:\/\/api-maps\.yandex\.ru/);
  assert.match(yandexCsp, /img-src .*https:\/\/\*\.maps\.yandex\.net/);
  assert.match(yandexCsp, /connect-src .*https:\/\/suggest-maps\.yandex\.ru/);
  assert.match(yandexCsp, /style-src .*blob:/);
});

test("web client exposes role-specific workspaces with first-class states", () => {
  const appSource = readFileSync(resolve("apps/web/public/app.js"), "utf8");
  const htmlSource = readFileSync(resolve("apps/web/public/index.html"), "utf8");
  const cssSource = readFileSync(resolve("apps/web/public/styles.css"), "utf8");
  const profiles = loadRoleWorkspaceProfiles(appSource);

  assert.match(htmlSource, /id="roleWorkspace"/);
  assert.match(appSource, /const roleWorkspaceProfiles = \{/);
  for (const roleCode of [
    "organization_admin",
    "executive",
    "director",
    "executive_director",
    "manager",
    "logistician",
    "senior_logistician",
    "accountant",
    "accounting_assistant",
    "finance_assistant",
    "mechanic",
    "fleet_mechanic",
    "support"
  ]) {
    assert.equal(fixedRoleCodes.includes(roleCode), true, `contracts role ${roleCode}`);
    assert.ok(roleCatalog[roleCode], `catalog role ${roleCode}`);
    assert.equal(
      Object.values(profiles).some((profile) => profile.roleCodes.includes(roleCode)),
      true,
      `web profile role ${roleCode}`
    );
  }
  assert.deepEqual(profiles.executive_director.roleCodes, ["executive", "director", "executive_director"]);
  assert.deepEqual(profiles.accounting_assistant.roleCodes, ["accounting_assistant", "finance_assistant"]);
  assert.deepEqual(profiles.mechanic.roleCodes, ["mechanic", "fleet_mechanic"]);
  assert.deepEqual(profiles.support.roleCodes, ["support"]);
  assert.equal(profiles.manager.primarySection, "crm");
  assert.equal(profiles.manager.fallbackPermissions.some((permission) => permission.startsWith("admin_platform.")), false);

  assert.match(appSource, /function renderRoleWorkspace\(/);
  assert.match(appSource, /if \(canAccessSection\("overview"\)\) return "#overview"/);
  assert.match(appSource, /workspaceStatus:\s*\{/);
  assert.match(appSource, /renderWorkspaceState\(\s*"empty"/);
  assert.match(appSource, /renderWorkspaceState\(\s*"error"/);
  assert.match(appSource, /data-action="role-workspace-refresh"/);
  assert.match(cssSource, /\.role-workspace-card/);
  assert.match(cssSource, /\.workspace-state\.is-error/);
});

test("web workspace routing uses server permissions as UX hints only", () => {
  const appSource = readFileSync(resolve("apps/web/public/app.js"), "utf8");
  const profiles = loadRoleWorkspaceProfiles(appSource);
  const buildRoleWorkspaceDashboard = loadBuildRoleWorkspaceDashboard(appSource);
  const navigation = loadRoleWorkspaceNavigation(appSource);
  const dashboards = Object.values(profiles).map((profile) => buildRoleWorkspaceDashboard(profile));
  const managerDashboard = buildRoleWorkspaceDashboard(profiles.manager);
  const organizationAdminDashboard = buildRoleWorkspaceDashboard(profiles.organization_admin);
  const filters = new Set(dashboards.flatMap((dashboard) => [
    ...dashboard.actions.map((item) => item.filter),
    ...dashboard.tasks.map((item) => item.filter)
  ]));

  assert.match(appSource, /start:\s*\["start\.read"\]/);
  assert.doesNotMatch(appSource, /start:\s*\["orders\.read"\]/);
  assert.match(appSource, /hasPermission\(item\.permission\)/);
  assert.match(appSource, /canAccessSection\(item\.section\)/);
  assert.match(appSource, /setBanner\("error", "Раздел недоступен для текущей роли\."\)/);
  assert.match(appSource, /sessionClient\.request\(path,\s*\{\s*method,\s*body\s*\}\)/);
  assert.equal(dashboards.every((dashboard) => (
    dashboard.actions.every((item) => typeof item.permission === "string" && item.permission.length > 0)
  )), true);
  assert.deepEqual(
    managerDashboard.actions.map((item) => ({
      section: item.section,
      filter: item.filter,
      permission: item.permission
    })),
    [
      { section: "crm", filter: "pre-orders", permission: "crm.read" },
      { section: "orders", filter: "active", permission: "orders.read" },
      { section: "crm", filter: "reports", permission: "crm.reports" }
    ]
  );
  assert.equal(
    managerDashboard.actions.some((item) => item.permission.startsWith("admin_platform.")),
    false
  );
  assert.equal(
    organizationAdminDashboard.actions.some((item) => item.permission === "admin_platform.read"),
    true
  );
  assert.equal(filters.has("default"), true);
  assert.equal(filters.has("active"), true);
  assert.equal(filters.has("documents"), true);
  assert.equal(filters.has("pre-orders"), true);

  navigation.openRoleWorkspaceTarget("crm", "pre-orders");
  assert.equal(navigation.window.location.hash, "#crm");
  assert.equal(navigation.elements.crm.attributes["data-role-filter"], "pre-orders");
  assert.equal(navigation.calls.renderCommercialOffice, 1);
  assert.equal(navigation.calls.syncNavigationVisibility, 1);
  assert.equal(navigation.calls.banner.length, 0);

  navigation.openRoleWorkspaceTarget("orders", "active");
  assert.equal(navigation.window.location.hash, "#orders");
  assert.equal(navigation.state.orderFilters.status, "all");
  assert.equal(navigation.state.orderFilters.search, "");
  assert.equal(navigation.ui.ordersStatusFilter.value, "all");
  assert.equal(navigation.ui.ordersSearch.value, "");
  assert.equal(navigation.calls.renderOrdersTable, 1);
  assert.equal(navigation.calls.renderOrderWorkspace, 1);

  navigation.openRoleWorkspaceTarget("orders", "documents");
  assert.equal(navigation.window.location.hash, "#orders");
  assert.equal(navigation.state.activeOrderTab, "documents");
  assert.equal(navigation.state.orderFilters.status, "all");
  assert.equal(navigation.state.orderFilters.search, "");
  assert.equal(navigation.ui.ordersStatusFilter.value, "all");
  assert.equal(navigation.ui.ordersSearch.value, "");
  assert.equal(navigation.calls.renderOrdersTable, 2);
  assert.equal(navigation.calls.renderOrderWorkspace, 2);

  navigation.openRoleWorkspaceTarget("reports", "default");
  assert.equal(navigation.window.location.hash, "#reports");
  assert.equal(navigation.elements.reports.attributes["data-role-filter"], "default");
  assert.equal(navigation.calls.renderReports, 1);
  assert.equal(navigation.calls.syncNavigationVisibility, 4);

  navigation.openRoleWorkspaceTarget("admin", "modules");
  assert.equal(navigation.window.location.hash, "#reports");
  assert.deepEqual(navigation.calls.banner.at(-1), {
    tone: "error",
    message: "Раздел недоступен для текущей роли."
  });
});

function captureShellSecurityHeaders(options = {}) {
  const headers = new Map<string, string>();
  applyShellSecurityHeaders({
    setHeader(name: string, value: number | string | readonly string[]) {
      headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(" ") : String(value));
      return this;
    }
  } as never, options);
  return headers;
}

type RoleWorkspaceProfile = {
  key: string;
  roleCodes: string[];
  fallbackPermissions: string[];
  primarySection: string;
  filters: string[];
};

type RoleWorkspaceAction = {
  filter: string;
  permission: string;
  primary?: boolean;
  section: string;
};

type RoleWorkspaceTask = {
  filter: string;
  section: string;
};

type RoleWorkspaceDashboard = {
  actions: RoleWorkspaceAction[];
  tasks: RoleWorkspaceTask[];
};

function loadRoleWorkspaceProfiles(appSource: string): Record<string, RoleWorkspaceProfile> {
  const profileSource = extractSourceSegment(
    appSource,
    "const roleWorkspaceProfiles = ",
    "\n\nconst roleWorkspaceOrder"
  );
  return normalizeVmValue(
    vm.runInNewContext(`(${trimTrailingSemicolon(profileSource)})`)
  ) as Record<string, RoleWorkspaceProfile>;
}

function loadBuildRoleWorkspaceDashboard(appSource: string) {
  const functionSource = `function buildRoleWorkspaceDashboard(profile) {${extractSourceSegment(
    appSource,
    "function buildRoleWorkspaceDashboard(profile) {",
    "\n\nfunction buildWorkspaceCounts(profile)"
  )}`;
  const context = {
    activeWorkspaceTasks: (tasks: RoleWorkspaceTask[]) => tasks,
    buildWorkspaceCounts: () => new Proxy({}, { get: () => 1 }),
    firstReadablePermissionForSection: (sectionId: string) => `read:${sectionId}`,
    formatMoney: (value: number, currency: string) => `${currency}:${value}`,
    hasPermission: () => false,
    result: null as ((profile: RoleWorkspaceProfile) => RoleWorkspaceDashboard) | null,
    workspaceTask: (
      title: string,
      count: number,
      body: string,
      section: string,
      filter: string,
      meta: string[],
      tone: string
    ) => ({ title, count, body, section, filter, meta, tone, actionLabel: "Открыть" })
  };
  vm.runInNewContext(`${functionSource}\nresult = buildRoleWorkspaceDashboard;`, context);
  assert.ok(context.result, "buildRoleWorkspaceDashboard");
  return (profile: RoleWorkspaceProfile) => normalizeVmValue(context.result?.(profile));
}

function loadRoleWorkspaceNavigation(appSource: string) {
  const openSource = `function openRoleWorkspaceTarget(sectionId, filter = "") {${extractSourceSegment(
    appSource,
    "function openRoleWorkspaceTarget(sectionId, filter = \"\") {",
    "\n\nfunction applyRoleWorkspaceFilter(sectionId, filter)"
  )}`;
  const applySource = `function applyRoleWorkspaceFilter(sectionId, filter) {${extractSourceSegment(
    appSource,
    "function applyRoleWorkspaceFilter(sectionId, filter) {",
    "\n\nfunction renderMonitoring()"
  )}`;
  const context = {
    calls: {
      banner: [] as Array<{ message: string; tone: string }>,
      renderActivity: 0,
      renderCommercialOffice: 0,
      renderFms: 0,
      renderIntegrations: 0,
      renderMonitoring: 0,
      renderOrderWorkspace: 0,
      renderOrdersTable: 0,
      renderReports: 0,
      renderRegistry: 0,
      renderSupport: 0,
      syncNavigationVisibility: 0
    },
    canAccessSection: (sectionId: string) => sectionId !== "admin",
    document: {
      querySelector: (selector: string) => {
        if (selector === "#reportType") return context.elements.reportType;
        if (selector === "#crm") return context.elements.crm;
        if (selector === "#reports") return context.elements.reports;
        if (selector === "#fms") return context.elements.fms;
        if (selector === "#integrations") return context.elements.integrations;
        if (selector === "#support") return context.elements.support;
        if (selector === "#activity") return context.elements.activity;
        return null;
      }
    },
    elements: {
      activity: createVmElement(),
      crm: createVmElement(),
      fms: createVmElement(),
      integrations: createVmElement(),
      reports: createVmElement(),
      reportType: null as InstanceType<typeof MockHtmlSelectElement> | null,
      support: createVmElement()
    },
    HTMLSelectElement: MockHtmlSelectElement,
    renderMonitoring: () => {
      context.calls.renderMonitoring += 1;
    },
    renderActivity: () => {
      context.calls.renderActivity += 1;
    },
    renderCommercialOffice: () => {
      context.calls.renderCommercialOffice += 1;
    },
    renderFms: () => {
      context.calls.renderFms += 1;
    },
    renderIntegrations: () => {
      context.calls.renderIntegrations += 1;
    },
    renderOrderWorkspace: () => {
      context.calls.renderOrderWorkspace += 1;
    },
    renderOrdersTable: () => {
      context.calls.renderOrdersTable += 1;
    },
    renderReports: () => {
      context.calls.renderReports += 1;
    },
    renderRegistry: () => {
      context.calls.renderRegistry += 1;
    },
    renderSupport: () => {
      context.calls.renderSupport += 1;
    },
    result: null as {
      applyRoleWorkspaceFilter: (sectionId: string, filter?: string) => void;
      openRoleWorkspaceTarget: (sectionId: string, filter?: string) => void;
    } | null,
    setBanner: (tone: string, message: string) => {
      context.calls.banner.push({ tone, message });
    },
    state: {
      activeOrderTab: "summary",
      monitoring: {
        filters: {
          onlyMine: false,
          vehicleType: "truck"
        }
      },
      orderFilters: {
        search: "stale",
        status: "ready"
      },
      support: {
        audit: {
          query: {
            action: "stale",
            entityType: "old"
          }
        }
      }
    },
    syncNavigationVisibility: () => {
      context.calls.syncNavigationVisibility += 1;
    },
    ui: {
      monitoringOnlyMine: { checked: false },
      ordersSearch: { value: "stale" },
      ordersStatusFilter: { value: "ready" }
    },
    window: {
      location: {
        hash: ""
      }
    }
  };
  context.elements.reportType = new MockHtmlSelectElement("orders");
  vm.runInNewContext(`${openSource}\n${applySource}\nresult = { openRoleWorkspaceTarget, applyRoleWorkspaceFilter };`, context);
  assert.ok(context.result, "role workspace navigation helpers");
  return {
    ...context,
    applyRoleWorkspaceFilter: context.result.applyRoleWorkspaceFilter,
    openRoleWorkspaceTarget: context.result.openRoleWorkspaceTarget
  };
}

function extractSourceSegment(source: string, startMarker: string, endMarker: string) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  const from = start + startMarker.length;
  const end = source.indexOf(endMarker, from);
  assert.notEqual(end, -1, `Missing source marker: ${endMarker}`);
  return source.slice(from, end).trim();
}

function trimTrailingSemicolon(value: string) {
  return value.endsWith(";") ? value.slice(0, -1) : value;
}

function normalizeVmValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createVmElement() {
  const attributes: Record<string, string> = {};
  return {
    attributes,
    setAttribute(name: string, value: string) {
      attributes[name] = value;
    }
  };
}

class MockHtmlSelectElement {
  value: string;

  constructor(value: string) {
    this.value = value;
  }
}
