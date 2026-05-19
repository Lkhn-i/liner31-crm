# TMS Orders

Stage 4 implements the first executable TMS slice.

## Implemented capabilities

- Orders.
- Order points: loading, unloading, intermediate, customs, border.
- Cargo payload.
- Vehicle/trailer/driver assignments.
- Order state machine.
- Copy order.
- Mark ready.
- Start.
- Cancel.
- Complete.
- Return to draft.
- Manual status change by state machine.
- Order history.
- Order comments.

## API

Orders:

```http
GET    /api/v1/orders
POST   /api/v1/orders
GET    /api/v1/orders/{id}
PATCH  /api/v1/orders/{id}
POST   /api/v1/orders/{id}/copy
POST   /api/v1/orders/{id}/ready
POST   /api/v1/orders/{id}/start
POST   /api/v1/orders/{id}/cancel
POST   /api/v1/orders/{id}/complete
POST   /api/v1/orders/{id}/return-to-draft
POST   /api/v1/orders/{id}/status
GET    /api/v1/orders/{id}/history
```

Points:

```http
GET   /api/v1/orders/{id}/points
POST  /api/v1/orders/{id}/points
PATCH /api/v1/orders/{id}/points/{pointId}
POST  /api/v1/orders/{id}/points/reorder
```

Assignments:

```http
GET  /api/v1/orders/{id}/assignments
POST /api/v1/orders/{id}/assignments
```

Comments:

```http
GET  /api/v1/orders/{id}/comments
POST /api/v1/orders/{id}/comments
```

## State machine

Default transition rules come from shared contracts:

- `draft -> ready`
- `ready -> draft`
- `ready -> in_work`
- `in_work -> at_loading`
- `at_loading -> loaded`
- `loaded -> in_transit`
- `in_transit -> at_unloading`
- `at_unloading -> unloaded`
- `unloaded -> completed`
- many active states can move to `cancelled`

The explicit `complete` command additionally enforces the stage-4 acceptance rule:

- draft/ready orders cannot be completed;
- order must have been started before completion.

## Master Data integration

Assignments call Master Data public checks:

- `assertVehicleAssignable`
- `assertTrailerAssignable`
- `assertDriverAssignable`

Rules:

- Archived vehicle/trailer/driver cannot be assigned.
- Assignment to an overlapping non-terminal order is rejected with `VEHICLE_ASSIGNMENT_CONFLICT`.

## Stage 22 dynamic form policy

- `TmsStore` now accepts a narrow `TmsFormPolicy` seam instead of hardcoding required fields in the web form.
- The current implementation is provided by `admin-platform` and validates `order`, `cargo` and `order_point` required fields on create/update.
- When a required field is missing, the API returns `DYNAMIC_FIELD_REQUIRED` with `entityType` and `fieldKey` in the error details.
- This keeps operational TMS ownership intact: TMS still owns orders/points/assignments, while `admin-platform` owns only visibility/required policy.

## Example

Create order:

```bash
curl -s http://localhost:4100/api/v1/orders \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "plannedStartAt":"2026-05-15T06:00:00Z",
    "plannedEndAt":"2026-05-16T06:00:00Z",
    "cargo":{"name":"Паллеты","weightKg":10000},
    "points":[
      {"type":"loading","addressText":"Москва, склад"},
      {"type":"unloading","addressText":"Санкт-Петербург, склад"}
    ]
  }'
```

Mark ready:

```bash
curl -s -X POST http://localhost:4100/api/v1/orders/$ORDER_ID/ready \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{}'
```

## Persistence note

Stage 19 adds an optional file-backed snapshot seam for the `tms` subtree in local runtime. When `CARGORUN_TMS_STORE_MODE=file`, the API stores orders, order points, assignments, comments, history and order numbering state in `CARGORUN_DATA_DIR/tms-store.json`.

The order state machine, tenant scoping and Master Data assignability checks remain unchanged. SQL migration `0006_tms_orders.sql` remains the target persistence schema for orders, order history and comments.
