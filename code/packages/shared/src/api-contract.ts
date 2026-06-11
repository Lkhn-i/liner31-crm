import type { RuntimeProfile } from "./runtime-profile.ts";

export type ApiClientSurface = "web" | "desktop" | "mobile" | "worker" | "external";
export type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type ApiAuthMode = "public" | "bearer" | "shell-cookie" | "internal";
export type ApiStability = "stable" | "candidate";

export type PublicApiRoute = {
  id: string;
  method: ApiMethod;
  path: string;
  auth: ApiAuthMode;
  clients: ApiClientSurface[];
  stability: ApiStability;
  permission?: string;
  description: string;
};

export type PublicApiContract = {
  contractVersion: string;
  stage: string;
  basePath: "/api/v1";
  runtime: {
    profile: RuntimeProfile;
    publicBaseUrl: string;
  };
  clients: Record<ApiClientSurface, {
    transport: string;
    auth: string;
    storageRule: string;
  }>;
  invariants: string[];
  routes: PublicApiRoute[];
};

export const PUBLIC_API_CONTRACT_VERSION = "2026-06-11.public-api.v9";
export const API_STAGE = "stage_36_fns_registry_desktop_packaging";

export const PUBLIC_API_ROUTES: PublicApiRoute[] = [
  {
    id: "platform.version",
    method: "GET",
    path: "/api/v1/version",
    auth: "public",
    clients: ["web", "desktop", "mobile", "worker", "external"],
    stability: "stable",
    description: "Runtime version, stage marker and public API contract version."
  },
  {
    id: "platform.contract",
    method: "GET",
    path: "/api/v1/client/contract",
    auth: "public",
    clients: ["web", "desktop", "mobile", "external"],
    stability: "stable",
    description: "Machine-readable public API contract for client applications."
  },
  {
    id: "auth.login",
    method: "POST",
    path: "/api/v1/auth/login",
    auth: "public",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Web or desktop login. Desktop must send clientType=desktop and device context."
  },
  {
    id: "auth.refresh",
    method: "POST",
    path: "/api/v1/auth/refresh",
    auth: "public",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "Refresh an API session using a refresh token held by the shell or secure desktop store."
  },
  {
    id: "auth.logout",
    method: "POST",
    path: "/api/v1/auth/logout",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "Revoke the current API session."
  },
  {
    id: "auth.password-reset.request",
    method: "POST",
    path: "/api/v1/auth/password-reset/request",
    auth: "public",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Start password reset flow."
  },
  {
    id: "auth.password-reset.confirm",
    method: "POST",
    path: "/api/v1/auth/password-reset/confirm",
    auth: "public",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Confirm password reset and revoke older active sessions."
  },
  {
    id: "companies.suggest",
    method: "GET",
    path: "/api/v1/company-suggestions",
    auth: "public",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Company suggestions for signup through a server-side provider chain: in-memory cache, optional official FNS EGRUL/EGRIP lookup, DaData when configured, otherwise local catalog fallback. Response may include provider metadata."
  },
  {
    id: "me.read",
    method: "GET",
    path: "/api/v1/me",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "Current user, organization and server-side permissions."
  },
  {
    id: "me.sessions.list",
    method: "GET",
    path: "/api/v1/me/sessions",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "List current user's sessions without token hashes."
  },
  {
    id: "me.sessions.revoke",
    method: "POST",
    path: "/api/v1/me/sessions/{sessionId}/revoke",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "Logout a selected current-user session/device by public session id."
  },
  {
    id: "me.devices.logout",
    method: "POST",
    path: "/api/v1/me/devices/logout",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    description: "Logout all current-user sessions for a selected deviceId and clientType or clientFamily."
  },
  {
    id: "organizations.create",
    method: "POST",
    path: "/api/v1/organizations",
    auth: "public",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Create organization and initial admin account. Legal/company requisites must be present and valid: INN, OGRN or OGRNIP, legal name, legal address, and KPP for legal entities."
  },
  {
    id: "organizations.current",
    method: "GET",
    path: "/api/v1/organizations/current",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "organizations.read",
    description: "Read current organization settings."
  },
  {
    id: "users.list-create",
    method: "GET",
    path: "/api/v1/users",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "users.read",
    description: "List users in actor organization."
  },
  {
    id: "users.create",
    method: "POST",
    path: "/api/v1/users",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "users.create",
    description: "Create user in actor organization."
  },
  {
    id: "users.update",
    method: "PATCH",
    path: "/api/v1/users/{userId}",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "users.update",
    description: "Update user profile fields and role assignments with server-side assignability checks."
  },
  {
    id: "roles.list",
    method: "GET",
    path: "/api/v1/roles",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "users.read",
    description: "List fixed and custom organization positions with persisted permission sets."
  },
  {
    id: "roles.create",
    method: "POST",
    path: "/api/v1/roles",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "roles.manage",
    description: "Create a custom organization position and assign permissions from the server catalog."
  },
  {
    id: "roles.update",
    method: "PATCH",
    path: "/api/v1/roles/{roleCode}",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "roles.manage",
    description: "Update a custom position name, description, status or permissions. Fixed roles are read-only."
  },
  {
    id: "permissions.list",
    method: "GET",
    path: "/api/v1/permissions",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "users.read",
    description: "List core permissions and grouped permission blocks used by role management UI."
  },
  {
    id: "master-data.entity",
    method: "GET",
    path: "/api/v1/master-data/{entity}",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Read vehicles, trailers, drivers, counterparties or addresses."
  },
  {
    id: "master-data.entity-create",
    method: "POST",
    path: "/api/v1/master-data/{entity}",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Create a master-data entity through API validation."
  },
  {
    id: "master-data.counterparty-history",
    method: "GET",
    path: "/api/v1/master-data/counterparties/{counterpartyId}/history",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.read",
    description: "Read immutable counterparty card change history."
  },
  {
    id: "master-data.carrier-block",
    method: "POST",
    path: "/api/v1/master-data/counterparties/{counterpartyId}/carrier-block",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.manage",
    description: "Block a carrier card with an explicit reason."
  },
  {
    id: "master-data.carrier-unblock",
    method: "POST",
    path: "/api/v1/master-data/counterparties/{counterpartyId}/carrier-unblock",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.manage",
    description: "Resolve active carrier block reasons and return the card to active status when no active reasons remain."
  },
  {
    id: "master-data.carrier-correction-rule",
    method: "POST",
    path: "/api/v1/master-data/counterparties/{counterpartyId}/correction-rules",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.manage",
    description: "Record how an incorrectly created carrier card should be corrected."
  },
  {
    id: "carriers.profile",
    method: "GET",
    path: "/api/v1/carriers/{counterpartyId}/profile",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.read",
    description: "Read the carrier card aggregate across loads, TMS orders, documents, payments, incidents and quality."
  },
  {
    id: "carriers.quality-recalculate",
    method: "POST",
    path: "/api/v1/carriers/{counterpartyId}/quality/recalculate",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "master_data.manage",
    description: "Recalculate and persist the carrier quality score snapshot."
  },
  {
    id: "commercial.workspace",
    method: "GET",
    path: "/api/v1/commercial-office/workspace",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.read",
    description: "Read manager commercial workspace: CRM cards, pre-orders, interactions, claims, problem trips and commercial report summaries."
  },
  {
    id: "commercial.cards",
    method: "POST",
    path: "/api/v1/commercial-office/cards",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.manage",
    description: "Create or update a CRM commercial card linked to a canonical counterparty."
  },
  {
    id: "commercial.client-requests",
    method: "POST",
    path: "/api/v1/commercial-office/client-requests",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.manage",
    description: "Create a pre-order client request before a full TMS order exists."
  },
  {
    id: "commercial.client-request-convert",
    method: "POST",
    path: "/api/v1/commercial-office/client-requests/{requestId}/convert",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.manage",
    description: "Convert a qualified client request into a TMS order through a scoped manager workflow."
  },
  {
    id: "commercial.interactions",
    method: "POST",
    path: "/api/v1/commercial-office/interactions",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.manage",
    description: "Record interaction history for client, cargo owner, carrier, partner, pre-order, load order or TMS order."
  },
  {
    id: "commercial.claims",
    method: "POST",
    path: "/api/v1/commercial-office/claims",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.manage",
    description: "Create commercial claims or complaints linked to CRM parties, carriers, loads or trips."
  },
  {
    id: "commercial.reports",
    method: "GET",
    path: "/api/v1/commercial-office/reports/{groupBy}",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "candidate",
    permission: "crm.reports",
    description: "Commercial reports grouped by client, direction, carrier, manager or margin."
  },
  {
    id: "orders.collection",
    method: "GET",
    path: "/api/v1/orders",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "orders.read",
    description: "List TMS orders."
  },
  {
    id: "orders.create",
    method: "POST",
    path: "/api/v1/orders",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "orders.create",
    description: "Create TMS order with server-side lifecycle rules."
  },
  {
    id: "orders.detail",
    method: "GET",
    path: "/api/v1/orders/{orderId}",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "orders.read",
    description: "Read a single TMS order."
  },
  {
    id: "orders.status",
    method: "POST",
    path: "/api/v1/orders/{orderId}/status",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "orders.update",
    description: "Move order through server-owned status lifecycle."
  },
  {
    id: "orders.assignments",
    method: "POST",
    path: "/api/v1/orders/{orderId}/assignments",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "orders.assign",
    description: "Assign vehicle and driver through server validation."
  },
  {
    id: "routing.calculate",
    method: "POST",
    path: "/api/v1/routes/calculate",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    description: "Calculate a route from points."
  },
  {
    id: "planning.board",
    method: "GET",
    path: "/api/v1/planning/board",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "planning.read",
    description: "Read planning board."
  },
  {
    id: "tracking.trackers",
    method: "GET",
    path: "/api/v1/tracking/trackers",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "tracking.read",
    description: "Read tracking devices and bindings."
  },
  {
    id: "tracking.fleet-locations",
    method: "GET",
    path: "/api/v1/tracking/fleet-locations",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "tracking.read",
    description: "Read vehicle map locations, tracking source status, current order, destination, ETA and key sensors."
  },
  {
    id: "tracking.mobile-ingest",
    method: "POST",
    path: "/api/v1/tracking/mobile",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "tracking.write",
    description: "Ingest mobile or simulated coordinates through API."
  },
  {
    id: "execution.summary",
    method: "GET",
    path: "/api/v1/execution/orders/{orderId}/summary",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "execution.read",
    description: "Read order execution summary and risk state."
  },
  {
    id: "documents.order-list",
    method: "GET",
    path: "/api/v1/documents/orders/{orderId}",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "documents.read",
    description: "Read generated and attached documents for an order."
  },
  {
    id: "documents.attachments",
    method: "POST",
    path: "/api/v1/documents/orders/{orderId}/attachments",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "documents.manage",
    description: "Attach document payloads through the server storage layer."
  },
  {
    id: "files.content",
    method: "GET",
    path: "/api/v1/files/{fileId}/content",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "files.read",
    description: "Read file content after server-side organization and permission checks."
  },
  {
    id: "finance.order",
    method: "GET",
    path: "/api/v1/orders/{orderId}/finance",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "finance.read",
    description: "Read order finance view."
  },
  {
    id: "reports.jobs",
    method: "POST",
    path: "/api/v1/reports/jobs",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "reports.export",
    description: "Create a server-side report job. Worker execution stays on the server."
  },
  {
    id: "integrations.systems",
    method: "GET",
    path: "/api/v1/integrations/systems",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "integrations.read",
    description: "List configured integration systems without exposing provider secrets."
  },
  {
    id: "communications.inbox",
    method: "GET",
    path: "/api/v1/communications/inbox",
    auth: "bearer",
    clients: ["web", "desktop", "mobile"],
    stability: "stable",
    permission: "communications.read",
    description: "Read communication inbox."
  },
  {
    id: "mobile.driver.login",
    method: "POST",
    path: "/api/v1/mobile/auth/login",
    auth: "public",
    clients: ["mobile"],
    stability: "stable",
    description: "Driver mobile login with device-bound mobile session."
  },
  {
    id: "mobile.driver.trips",
    method: "GET",
    path: "/api/v1/mobile/driver/trips",
    auth: "bearer",
    clients: ["mobile"],
    stability: "stable",
    permission: "mobile_driver.read",
    description: "Driver-scoped trip list."
  },
  {
    id: "mobile.logist.login",
    method: "POST",
    path: "/api/v1/mobile/logist/auth/login",
    auth: "public",
    clients: ["mobile"],
    stability: "stable",
    description: "Logist mobile login with scoped mobile session."
  },
  {
    id: "mobile.logist.workspace",
    method: "GET",
    path: "/api/v1/mobile/logist/workspace",
    auth: "bearer",
    clients: ["mobile"],
    stability: "stable",
    permission: "mobile_logist.read",
    description: "Logist mobile workspace."
  },
  {
    id: "mobile.manager.login",
    method: "POST",
    path: "/api/v1/mobile/manager/auth/login",
    auth: "public",
    clients: ["mobile"],
    stability: "stable",
    description: "Manager mobile login with scoped mobile session."
  },
  {
    id: "mobile.manager.workspace",
    method: "GET",
    path: "/api/v1/mobile/manager/workspace",
    auth: "bearer",
    clients: ["mobile"],
    stability: "stable",
    permission: "mobile_manager.read",
    description: "Manager mobile workspace."
  },
  {
    id: "support.workspace",
    method: "GET",
    path: "/api/v1/support/workspace",
    auth: "bearer",
    clients: ["web", "desktop"],
    stability: "stable",
    permission: "support.read",
    description: "Support and security workspace."
  },
  {
    id: "ops.ready",
    method: "GET",
    path: "/ready",
    auth: "internal",
    clients: ["worker"],
    stability: "stable",
    description: "Internal readiness endpoint for server operations."
  },
  {
    id: "ops.metrics",
    method: "GET",
    path: "/metrics",
    auth: "internal",
    clients: ["worker"],
    stability: "stable",
    description: "Internal metrics endpoint for server operations."
  }
];

export function buildPublicApiContract(input: {
  runtimeProfile: RuntimeProfile;
  publicBaseUrl: string;
  stage?: string;
}): PublicApiContract {
  return {
    contractVersion: PUBLIC_API_CONTRACT_VERSION,
    stage: input.stage ?? API_STAGE,
    basePath: "/api/v1",
    runtime: {
      profile: input.runtimeProfile,
      publicBaseUrl: input.publicBaseUrl
    },
    clients: {
      web: {
        transport: "same-origin shell proxy or direct API origin from allowed origins",
        auth: "HttpOnly shell cookie in browser; shell keeps bearer tokens server-side",
        storageRule: "browser localStorage/sessionStorage must not contain bearer or refresh tokens"
      },
      desktop: {
        transport: "direct HTTPS/HTTP LAN API calls to configured server URL",
        auth: "Bearer access token plus refresh token kept in OS secure storage or main-process vault",
        storageRule: "renderer localStorage/sessionStorage and plain files must not contain tokens"
      },
      mobile: {
        transport: "same-origin mobile shell proxy with role-specific mobile endpoints",
        auth: "HttpOnly shell cookie in browser; shell keeps bearer tokens server-side",
        storageRule: "offline queue may store domain mutations, not bearer or refresh tokens"
      },
      worker: {
        transport: "server-side internal HTTP only",
        auth: "internal token or loopback-only ops endpoints",
        storageRule: "worker credentials stay on the server"
      },
      external: {
        transport: "documented public API endpoints only",
        auth: "public discovery routes or bearer token when explicitly issued",
        storageRule: "no direct database, Redis or object-storage access"
      }
    },
    invariants: [
      "PostgreSQL, Redis, MinIO/S3 and local document folders are server-only resources.",
      "Web, mobile and desktop clients mutate domain data only through /api/v1 routes.",
      "Role and permission enforcement is authoritative only in API handlers.",
      "Client-side permission checks are UX hints and must not replace API authorization.",
      "Browser, mobile and desktop renderer localStorage/sessionStorage must not store bearer or refresh tokens.",
      "External registry tokens and company lookup providers are server-side only; clients never call DaData directly.",
      "Document bytes are attached and read through API storage adapters.",
      "Background jobs run in apps/worker or API-side queues, never inside desktop clients."
    ],
    routes: PUBLIC_API_ROUTES
  };
}

export function publicRoutesForClient(client: ApiClientSurface) {
  return PUBLIC_API_ROUTES.filter((route) => route.clients.includes(client));
}
