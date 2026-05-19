# Mobile Driver

Stage 8 adds the driver-facing mobile workflow on top of Core, TMS, Tracking, Routing and Execution Control. Stage 23 treats that workflow as the first implemented branch of the wider [Mobile Product Line](MOBILE_PRODUCT_LINE.md).

## Ownership

- `apps/api/src/mobile-driver/types.ts` owns mobile driver contracts: trips, status events, document photos, chat, push subscriptions and navigation links.
- `apps/api/src/mobile-driver/store.ts` owns driver authorization checks, assigned trip selection, mobile status events, document-photo metadata, chat messages and push stubs.
- `apps/api/src/mobile-driver/routes.ts` owns mobile HTTP routes and mobile-specific permission checks.
- `apps/mobile` owns the PWA-like driver shell and proxies `/api/*` calls to the API service.
- `tms` remains the owner of orders, points, assignments, comments and order statuses.
- `tracking` remains the owner of normalized telemetry points.
- `core` remains the owner of users, sessions, files, notifications and Stage 23 mobile client/device/session invariants.

## API

- `POST /api/v1/mobile/auth/login`
- `GET /api/v1/mobile/driver/trips`
- `GET /api/v1/mobile/driver/trips/:orderId`
- `POST /api/v1/mobile/driver/trips/:orderId/status`
- `POST /api/v1/mobile/driver/location`
- `GET /api/v1/mobile/driver/trips/:orderId/documents/photos`
- `POST /api/v1/mobile/driver/trips/:orderId/documents/photos`
- `GET /api/v1/mobile/driver/trips/:orderId/chat`
- `POST /api/v1/mobile/driver/trips/:orderId/chat`
- `POST /api/v1/mobile/driver/push/register`
- `GET /api/v1/mobile/driver/push/notifications`

## Permissions

- `mobile_driver.read`: read assigned trips and related mobile data.
- `mobile_driver.status`: change trip status from the driver app.
- `mobile_driver.location`: send mobile coordinates.
- `mobile_driver.documents`: attach mobile document photos.
- `mobile_driver.chat`: send driver chat messages.
- `mobile_driver.push`: register mobile push token and read queued push records.

## Driver Access Rules

The mobile login accepts only users with the `driver` role and a linked active `Driver.userId`. Every trip read or mutation checks that the order has an assignment for that driver profile.

Stage 23 extends that branch with a shared mobile-access seam in `core`: driver sessions should become explicitly scoped to `clientType = mobile_driver`, carry device context and use the same device-bound session lifetime policy as the rest of the mobile product line.

## Status Mapping

- `start` -> `in_work`
- `arrive_loading` -> `at_loading`
- `loaded` -> `loaded`
- `in_transit` -> `in_transit`
- `arrive_unloading` -> `at_unloading`
- `unloaded` -> `unloaded`
- `complete` -> `completed`

When coordinates are included in a status request, the mobile module sends them to `TrackingStore.ingestMobile` before creating the mobile status event. Loading and unloading actions also update the relevant order point arrival/departure through `TmsStore.updatePoint`.

## Driver App

The mobile shell at `http://localhost:4300` supports:

- driver login with demo credentials `driver@demo.local` / `demo-driver-123` when demo seed is enabled for local/test runtime;
- assigned trip list;
- trip details with next point and navigation links;
- driver status buttons;
- mobile coordinate submission;
- document-photo metadata upload;
- driver chat messages;
- push subscription registration stub.

## Stage 23 Hardening Direction

- Scoped login should move from a generic session to a device-bound mobile session using the shared core mobile-access seam.
- Offline and retry-safe actions should consistently carry replay keys for status changes, locations, chats and document uploads.
- Driver proof media should converge on real object storage and binary upload flow through Core files.
- Driver chat and push should converge on the shared `communications` delivery model instead of remaining branch-local stubs.

## Current Limits

- The mobile shell now keeps browser auth in a server-side shell session and exposes only an HttpOnly cookie to the browser; bearer tokens are no longer stored in `localStorage`.
- The current driver login flow is not yet enforced through a dedicated `mobile_driver` session scope even though Core already exposes that seam for Stage 23.
- The photo upload stores file metadata and a logical `mobile_document_photo` record; binary object upload is still a later storage/API task.
- Push delivery is a stub table and in-memory queue. Real APNs/FCM/web push providers belong to a later integration stage.
- Offline sync is not implemented yet; this stage defines online mobile workflow and stable API boundaries.
