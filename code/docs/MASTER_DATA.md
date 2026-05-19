# Master Data

Stage 3 implements the first executable master-data slice.

## Implemented entities

- Vehicles.
- Trailers.
- Drivers.
- Vehicle groups.
- Transport columns.
- Couplings.
- Counterparties.
- Addresses.
- Counterparty points.
- Geofences.

## API shape

Base path:

- `/api/v1/master-data`

Generic entity routes:

```http
GET  /api/v1/master-data/{entity}
POST /api/v1/master-data/{entity}
PATCH /api/v1/master-data/{entity}/{id}
POST /api/v1/master-data/{entity}/{id}/archive
```

Supported `{entity}` values:

- `vehicles`
- `trailers`
- `drivers`
- `vehicle-groups`
- `transport-columns`
- `couplings`
- `counterparties`
- `addresses`
- `counterparty-points`
- `geofences`

Import/export draft:

```http
GET  /api/v1/master-data/templates
POST /api/v1/master-data/vehicles/import
GET  /api/v1/master-data/vehicles/export
```

Import supports JSON rows that match the future Excel templates. This keeps validation and row-level errors in place before binary XLSX parsing is selected.

## Permissions

- `master_data.read`
- `master_data.manage`
- `master_data.import`
- `master_data.export`

## Business rules covered

- Master data is organization-scoped.
- Archived records are hidden by default.
- Archived driver cannot be assigned.
- Counterparty can have multiple points.
- Vehicle can receive `trackerId` later without changing the vehicle model.
- Import returns `success`, `partial_success` or `failed` with row-level errors.

## Example

```bash
curl -s http://localhost:4100/api/v1/master-data/vehicles \
  -H "authorization: Bearer $TOKEN"
```

Create vehicle:

```bash
curl -s http://localhost:4100/api/v1/master-data/vehicles \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"plateNumber":"Т100ЕЕ799","brand":"MAN","model":"TGX"}'
```

Import rows:

```bash
curl -s http://localhost:4100/api/v1/master-data/vehicles/import \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"rows":[{"plateNumber":"М111ММ799","brand":"MAN"},{"brand":"No plate"}]}'
```

## Persistence note

Stage 19 adds an optional file-backed snapshot seam for the `master-data` subtree in local runtime. When `CARGORUN_MASTER_DATA_STORE_MODE=file`, the API stores vehicles, trailers, drivers, vehicle groups, transport columns, couplings, counterparties, addresses, counterparty points, geofences and import jobs in `CARGORUN_DATA_DIR/master-data-store.json`.

SQL migration `0005_master_data.sql` remains the target persistence schema for the later PostgreSQL implementation.
