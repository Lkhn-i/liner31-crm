# CR Start Small Business

Stage 17 implements a lightweight `start` runtime contour for small carriers. The contour reduces time-to-first-value: a new company can create a trial workspace, enter only minimum reference data, create the first order, generate a document, review a simple finance panel and inspect return-load suggestions without configuring integrations first.

## Ownership

- `start` owns small-business onboarding orchestration, trial workspace state, usage counters, saved address UX metadata and first-day read models.
- `start` owns only orchestration around first order, one-click document, finance panel and return-load suggestions.
- `master-data` remains the owner of vehicles, drivers, counterparties and canonical addresses.
- `routing` remains the owner of geocoder/routing adapters and final geocoding decisions.
- `documents` remains the owner of templates, generated order documents and delivery logs.
- `finance` remains the owner of invoices, acts, payments, receivables and price history.
- `tms` remains the owner of orders, points and assignments.
- `planning` remains the owner of advanced planning boards, availability and explainable next-trip recommendations.

## Runtime Node

```text
apps/api/src/start
├── types.ts    # public DTOs and plan/read-model types
├── store.ts    # StartStore orchestration and in-memory workspace state
└── routes.ts   # /api/v1/start HTTP boundary
```

Parent wiring:

- `apps/api/src/routes.ts` creates `StartStore` from public neighbor stores and delegates to `routeStart`.
- `packages/shared/src/contracts.ts` exposes `start.read` and `start.manage`.
- `apps/api/src/core/policy.ts` assigns CR Start permissions to admin/logistics roles and read access to accounting/manager/support roles.
- `db/seeds/0001_seed_core.sql` seeds the new permissions.

## First-Day Product Flow

1. User starts onboarding and receives an authenticated trial workspace.
2. User creates minimum master data: one vehicle, one driver, one customer and reusable addresses.
3. User creates the first order through the simplified Start endpoint.
4. User generates a document from the order in one action.
5. User opens a compact finance panel with revenue, expense, margin and receivables.
6. User checks address suggestions and saves common loading/unloading points.
7. User asks for return-load suggestions from the current order context.

## Runtime API

```text
POST   /api/v1/start/onboarding
GET    /api/v1/start/workspace
GET    /api/v1/start/limits
GET    /api/v1/start/features/:feature/check
POST   /api/v1/start/quick-setup
POST   /api/v1/start/first-order
POST   /api/v1/start/orders/:orderId/document
GET    /api/v1/start/finance-dashboard
GET    /api/v1/start/addresses/suggest?query=...
GET    /api/v1/start/addresses
POST   /api/v1/start/addresses
GET    /api/v1/start/orders/:orderId/return-loads
```

## Public DTOs

Core public types live in `apps/api/src/start/types.ts`:

- `StartWorkspace`
- `StartPlanCode`
- `StartPlanLimits`
- `StartOnboardingInput`
- `StartOnboardingResult`
- `StartQuickSetupInput`
- `StartFirstOrderInput`
- `StartOneClickDocumentInput`
- `StartSavedAddress`
- `StartAddressSuggestion`
- `StartFinanceDashboard`
- `StartReturnLoadRecommendation`

## Trial And Tariff Limits

The current runtime model is in-memory and mirrors the SQL target plan shape:

- `trial`: 3 orders, 2 vehicles, 5 documents, 10 saved addresses, integrations disabled, advanced planning disabled.
- `starter`: 50 orders, 10 vehicles, 100 documents, 50 saved addresses, integrations disabled, advanced planning enabled.
- `growth`: 500 orders, 100 vehicles, 1000 documents, 300 saved addresses, integrations enabled, advanced planning enabled.

Limit checks are enforced inside the `/api/v1/start/*` entrypoints before Start creates orders, documents or saved addresses. Stage 22 adds a shared module entitlement guard, but Start-specific usage limits still remain inside the Start entrypoints rather than global quota middleware.

## Quick Start With Minimal Master Data

`StartStore.quickSetup` and `StartStore.createFirstOrder` call public `MasterDataStore` and `TmsStore` methods to create only what a small company needs for the first day:

- vehicle;
- driver;
- customer;
- loading address;
- unloading address;
- first order with optional assignment.

`start` stores only links and usage counters. It does not copy the neighboring domain entities into a parallel data model.

## One-Click Document

`POST /api/v1/start/orders/:orderId/document` generates a common order document through `DocumentsStore`. When the order does not have a finance invoice yet, Start can also create one through `FinanceStore`.

The runtime supports:

- `waybill`;
- `contract_request`;
- `invoice_package`;
- `full_package`.

The result returns the generated document, optional invoice and refreshed workspace usage.

## Simple Finance Panel

`GET /api/v1/start/finance-dashboard` aggregates public TMS and finance data into a compact read model:

- order count;
- revenue;
- expenses;
- margin;
- paid amount;
- outstanding amount;
- overdue amount;
- documents waiting count;
- per-order rows.

This panel is not a ledger and does not replace the finance module.

## Address Suggestions And Saved Addresses

Start adds a daily-work acceleration layer:

- saved addresses are stored as CR Start UX favorites with geocoding snapshots;
- suggestions merge saved addresses and `RoutingStore.suggest` results;
- canonical geocoding decisions still belong to `routing` and `master-data`.

## Simple Return-Load Recommendations

`GET /api/v1/start/orders/:orderId/return-loads` is read-only. It inspects existing order context and candidate TMS orders from the same organization, then returns scored suggestions when loading city matches the current unloading city.

If there is no matching internal candidate, the endpoint returns advisory market/saved-address hints. It never creates an assignment and never mutates planning/TMS state.

## Target Persistence

The target PostgreSQL model lives in `db/migrations/0019_cr_start_small_business.sql` and adds:

- `cr_start_tariff_plans`
- `cr_start_organization_tariffs`
- `cr_start_quick_start_profiles`
- `cr_start_onboarding_sessions`
- `cr_start_onboarding_steps`
- `cr_start_usage_counters`
- `cr_start_saved_addresses`
- `cr_start_address_suggestion_cache`
- `cr_start_one_click_document_jobs`
- `cr_start_finance_panel_snapshots`
- `cr_start_return_load_recommendations`
- `cr_start_return_load_actions`

The SQL model is the persistence target for a future repository-backed StartStore. The current skeleton remains in-memory to match earlier platform stages.

## Invariants

- A new customer can create the first order without configuring integrations.
- Onboarding completion is derived from first-day milestones, not full enterprise setup.
- `start` uses only public store methods from neighboring modules.
- `start` does not become the source of truth for orders, master data, generated documents or accounting records.
- Saved addresses may cache UX metadata, but canonical address ownership still belongs to `master-data`.
- Finance panel rows are derived read models and must be reproducible from `finance` and `tms`.
- Return-load recommendations remain advisory until a user takes a manual action.
- All tenant-scoped Stage 17 SQL tables use `organization_id`.

## Tests

- `apps/api/test/start.test.ts`
  - onboarding returns workspace and auth session;
  - first order creation updates usage and blocks after trial limit;
  - one-click document creates an order document and updates usage;
  - finance dashboard returns order totals;
  - return-load suggestions are read-only and explain matched candidates.

## Current Status

- Runtime API/store/routes are implemented.
- Shared permissions, role policy and seed permissions are updated.
- Web shell has a CR Start demo surface.
- Stage 17 SQL target schema is defined.
- Navigation and stage acceptance files are updated.
