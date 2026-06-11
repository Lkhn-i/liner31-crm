import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { coreStore } from "../core/store.ts";
import { trackingStore, TrackingError } from "./store.ts";
import type { MonitoringProviderConnectionInput, TelemetryIngestInput } from "./types.ts";

export async function routeTracking(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/tracking/fleet-locations") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, {
        data: trackingStore.listFleetLocations(actor, {
          vehicleId: url.searchParams.get("vehicleId") ?? undefined
        })
      });
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/provider-connections") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "tracking.read");
      if (!actor) return true;
      sendJson(response, 200, { data: trackingStore.listProviderConnections(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "tracking.manage");
      if (!actor) return true;
      const body = await readBodyOr400<MonitoringProviderConnectionInput>(request, response);
      if (!body) return true;
      try {
        const connection = trackingStore.createProviderConnection(actor, body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "tracking.provider_connection_created", "provider_connection", connection.id, {
          provider: connection.provider
        });
        sendJson(response, 201, connection);
      } catch (error) {
        sendTrackingError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const providerTestMatch = url.pathname.match(/^\/api\/v1\/tracking\/provider-connections\/([^/]+)\/test$/);
  if (providerTestMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, await trackingStore.testProviderConnection(actor, providerTestMatch[1]));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const providerSensorsMatch = url.pathname.match(/^\/api\/v1\/tracking\/provider-connections\/([^/]+)\/sensors$/);
  if (providerSensorsMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ trackerId?: string; vehicleId?: string; externalTrackerId?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await trackingStore.syncProviderSensors(actor, providerSensorsMatch[1], body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const providerPullMatch = url.pathname.match(/^\/api\/v1\/tracking\/provider-connections\/([^/]+)\/pull$/);
  if (providerPullMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.ingest");
    if (!actor) return true;
    const body = await readBodyOr400<{ trackerId?: string; vehicleId?: string; externalTrackerId?: string; from?: string; to?: string; empty?: boolean; fail?: boolean }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await trackingStore.pullProviderMonitoring(actor, providerPullMatch[1], body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/trackers") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "tracking.read");
      if (!actor) return true;
      sendJson(response, 200, { data: trackingStore.listTrackers(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "tracking.manage");
      if (!actor) return true;
      const body = await readBodyOr400<{ externalId?: string; provider?: string; label?: string; providerConnectionId?: string }>(request, response);
      if (!body) return true;
      try {
        const tracker = trackingStore.createTracker(actor, body);
        coreStore.addAuditLog(actor.organization.id, actor.user.id, "tracking.tracker_created", "tracker", tracker.id, {});
        sendJson(response, 201, tracker);
      } catch (error) {
        sendTrackingError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const trackerSensorsMatch = url.pathname.match(/^\/api\/v1\/tracking\/trackers\/([^/]+)\/sensors$/);
  if (trackerSensorsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: trackingStore.listTrackerSensors(actor, trackerSensorsMatch[1]) });
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const trackerLogsMatch = url.pathname.match(/^\/api\/v1\/tracking\/trackers\/([^/]+)\/logs$/);
  if (trackerLogsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: trackingStore.listTrackerLogs(actor, trackerLogsMatch[1]) });
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const trackerBindMatch = url.pathname.match(/^\/api\/v1\/tracking\/trackers\/([^/]+)\/bind$/);
  if (trackerBindMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ vehicleId?: string }>(request, response);
    if (!body) return true;
    if (!body.vehicleId) {
      badRequest(response, "vehicleId is required");
      return true;
    }
    try {
      const tracker = trackingStore.bindTracker(actor, trackerBindMatch[1], body.vehicleId);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "tracking.tracker_bound", "tracker", tracker.id, { vehicleId: body.vehicleId });
      sendJson(response, 200, tracker);
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/mobile") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.ingest");
    if (!actor) return true;
    const body = await readBodyOr400<TelemetryIngestInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, trackingStore.ingestMobile(actor, body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/ingest") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.ingest");
    if (!actor) return true;
    const body = await readBodyOr400<TelemetryIngestInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, trackingStore.ingest(actor, body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/monitoring/mock-pull") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.ingest");
    if (!actor) return true;
    const body = await readBodyOr400<{ vehicleId?: string; trackerId?: string; from?: string; to?: string; empty?: boolean }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await trackingStore.pullMockMonitoring(actor, body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/egts/relay") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.ingest");
    if (!actor) return true;
    const body = await readBodyOr400<Record<string, unknown>>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 202, trackingStore.receiveEgtsRelay(actor, body));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/tracking/diagnostics") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    sendJson(response, 200, { data: trackingStore.listDiagnostics(actor) });
    return true;
  }

  const vehicleConnectProviderMatch = url.pathname.match(/^\/api\/v1\/tracking\/vehicles\/([^/]+)\/connect-provider$/);
  if (vehicleConnectProviderMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ providerConnectionId?: string; externalTrackerId?: string; label?: string }>(request, response);
    if (!body) return true;
    try {
      const result = trackingStore.connectVehicleToProvider(actor, vehicleConnectProviderMatch[1], body);
      coreStore.addAuditLog(actor.organization.id, actor.user.id, "tracking.vehicle_provider_connected", "vehicle", vehicleConnectProviderMatch[1], {
        trackerId: result.tracker.id,
        providerConnectionId: result.connection.id
      });
      sendJson(response, 200, result);
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const vehicleConnectionStatusMatch = url.pathname.match(/^\/api\/v1\/tracking\/vehicles\/([^/]+)\/connection-status$/);
  if (vehicleConnectionStatusMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, trackingStore.getVehicleConnectionStatus(actor, vehicleConnectionStatusMatch[1]));
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const vehicleTrackMatch = url.pathname.match(/^\/api\/v1\/tracking\/vehicles\/([^/]+)\/track$/);
  if (vehicleTrackMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, {
        data: trackingStore.listTrackByVehicle(actor, vehicleTrackMatch[1], {
          from: url.searchParams.get("from") ?? undefined,
          to: url.searchParams.get("to") ?? undefined
        })
      });
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  const orderTrackMatch = url.pathname.match(/^\/api\/v1\/tracking\/orders\/([^/]+)\/track$/);
  if (orderTrackMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "tracking.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, {
        data: trackingStore.listTrackByOrder(actor, orderTrackMatch[1], {
          from: url.searchParams.get("from") ?? undefined,
          to: url.searchParams.get("to") ?? undefined
        })
      });
    } catch (error) {
      sendTrackingError(response, error);
    }
    return true;
  }

  return false;
}

function sendTrackingError(response: ServerResponse, error: unknown) {
  if (error instanceof TrackingError) {
    sendJson(response, error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? {}
      }
    });
    return;
  }
  badRequest(response, error instanceof Error ? error.message : String(error));
}
