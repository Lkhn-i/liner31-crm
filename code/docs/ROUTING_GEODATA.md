# Routing And Geodata

Stage 5 adds the first routing/geocoding layer for order planning.

## Ownership

- `apps/api/src/routing/types.ts` owns public routing contracts.
- `apps/api/src/routing/adapters.ts` owns adapter interfaces implementation for the local MVP provider.
- `apps/api/src/routing/store.ts` owns in-memory route versions, route templates and order point geofences.
- `apps/api/src/routing/routes.ts` owns HTTP endpoints and permissions.
- `apps/api/src/tms` remains the owner of orders and order points; routing updates point coordinates through `TmsStore.updatePoint`.

## Interfaces

### GeocoderAdapter

`GeocoderAdapter` provides:

- `suggest(query)` for address suggestions.
- `geocode(query)` for final address resolution.

The MVP implementation is `LocalGeocoderAdapter`. It recognizes key Russian logistics cities with high confidence and returns deterministic low-confidence fallback coordinates for unknown addresses. Low-confidence results set `requiresConfirmation = true`.

### RoutingAdapter

`RoutingAdapter` provides:

- `calculate(points, profile)` for route geometry, distance and planned duration.

The MVP implementation is `LocalRoutingAdapter`. It uses haversine distance with a road factor and truck-oriented average speed. This is intentionally replaceable by Yandex/2GIS/OSRM later.

## API

- `GET /api/v1/geocode/suggest?q=...`
- `POST /api/v1/geocode`
- `POST /api/v1/routes/calculate`
- `GET /api/v1/orders/:orderId/routes`
- `POST /api/v1/orders/:orderId/routes/calculate`
- `POST /api/v1/orders/:orderId/routes/:routeVersionId/approve`
- `POST /api/v1/orders/:orderId/routes/:routeVersionId/manual-edit`
- `GET /api/v1/orders/:orderId/geofences`
- `GET /api/v1/route-templates`
- `POST /api/v1/route-templates`
- `POST /api/v1/route-templates/:templateId/calculate`

## Permissions

- `routes.read`: read suggestions, route versions, templates and geofences.
- `routes.calculate`: geocode and calculate routes.
- `routes.manage`: create templates, approve routes and save manual edits.

## Route Versioning

Every calculation creates a `RouteVersion`. Manual route edits never overwrite the calculated version; they create a new version with `source = manual` and `basedOnRouteVersionId`.

Approval marks a route as `approved`. Older approved versions for the same order become `obsolete`.

## Geofence Rules

Order route calculation creates a 250-meter geofence around every order point coordinate. These geofences are route-derived and can later be consumed by telematics and event detection.

## Current Limits

- The local geocoder is deterministic and suitable for MVP/testing only.
- Geometry is simplified and contains densified line points, not road-polyline provider data.
- Route profiles model only basic truck factors. Detailed restrictions, toll roads and provider-specific options belong to the external adapter stage.
