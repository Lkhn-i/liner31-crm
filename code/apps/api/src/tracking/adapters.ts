import type {
  IndustrialMonitoringAdapter,
  MonitoringAdapter,
  MonitoringProviderConnection,
  ProviderConnectionTestResult,
  ProviderSensorInput,
  TelemetryIngestInput,
  Tracker
} from "./types.ts";

export class MockMonitoringAdapter implements MonitoringAdapter {
  provider = "mock_monitoring";

  async fetchTrack(input: { tracker: Tracker; vehicleId: string; from?: string; to?: string; empty?: boolean; fail?: boolean }): Promise<TelemetryIngestInput[]> {
    if (input.fail) throw new Error("Mock monitoring adapter failure");
    if (input.empty) return [];
    const from = input.from ? new Date(input.from) : new Date(Date.now() - 30 * 60 * 1000);
    const to = input.to ? new Date(input.to) : new Date(from.getTime() + 20 * 60 * 1000);
    const midpoint = new Date((from.getTime() + to.getTime()) / 2);
    return [
      {
        source: "monitoring_adapter",
        provider: this.provider,
        trackerId: input.tracker.id,
        externalTrackerId: input.tracker.externalId,
        vehicleId: input.vehicleId,
        lat: 55.7558,
        lon: 37.6173,
        speedKmh: 42,
        heading: 310,
        sensors: {
          mock_fuel_percent: 64,
          mock_ignition: true
        },
        capturedAt: from.toISOString(),
        dedupeKey: `${this.provider}:${input.tracker.externalId}:${from.toISOString()}`
      },
      {
        source: "monitoring_adapter",
        provider: this.provider,
        trackerId: input.tracker.id,
        externalTrackerId: input.tracker.externalId,
        vehicleId: input.vehicleId,
        lat: 56.8587,
        lon: 35.9176,
        speedKmh: 68,
        heading: 306,
        sensors: {
          mock_fuel_percent: 63,
          mock_ignition: true
        },
        capturedAt: midpoint.toISOString(),
        dedupeKey: `${this.provider}:${input.tracker.externalId}:${midpoint.toISOString()}`
      }
    ];
  }
}

export class WialonMonitoringAdapter implements IndustrialMonitoringAdapter {
  provider = "wialon";

  async testConnection(input: { connection: MonitoringProviderConnection }): Promise<ProviderConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    if (input.connection.authType === "api_token") {
      if (!input.connection.credentialsRef) {
        return {
          ok: false,
          status: "error",
          message: "Wialon connection requires an API token",
          checkedAt
        };
      }
      return {
        ok: true,
        status: "active",
        message: "Wialon API token accepted by sandbox adapter",
        checkedAt
      };
    }
    if (!input.connection.username || !input.connection.credentialsRef) {
      return {
        ok: false,
        status: "error",
        message: "Wialon connection requires username and password credentials",
        checkedAt
      };
    }
    return {
      ok: true,
      status: "active",
      message: "Wialon login/password credentials accepted by sandbox adapter",
      checkedAt
    };
  }

  async fetchSensors(input: { connection: MonitoringProviderConnection; tracker: Tracker }): Promise<ProviderSensorInput[]> {
    this.assertReady(input.connection);
    const capturedAt = new Date().toISOString();
    return [
      {
        externalId: `${input.tracker.externalId}:fuel_percent`,
        name: "Fuel level",
        type: "fuel",
        unit: "%",
        value: 67,
        capturedAt
      },
      {
        externalId: `${input.tracker.externalId}:ignition`,
        name: "Ignition",
        type: "ignition",
        value: true,
        capturedAt
      },
      {
        externalId: `${input.tracker.externalId}:battery_voltage`,
        name: "Battery voltage",
        type: "battery",
        unit: "V",
        value: 24.2,
        capturedAt
      }
    ];
  }

  async fetchTrack(input: {
    tracker: Tracker;
    vehicleId: string;
    connection?: MonitoringProviderConnection;
    from?: string;
    to?: string;
    empty?: boolean;
    fail?: boolean;
  }): Promise<TelemetryIngestInput[]> {
    if (!input.connection) throw new Error("Provider connection is required");
    this.assertReady(input.connection);
    if (input.fail) throw new Error("Wialon sandbox provider is temporarily unavailable");
    if (input.empty) return [];
    const from = input.from ? new Date(input.from) : new Date(Date.now() - 15 * 60 * 1000);
    const to = input.to ? new Date(input.to) : new Date(from.getTime() + 12 * 60 * 1000);
    const midpoint = new Date((from.getTime() + to.getTime()) / 2);
    return [
      {
        source: "monitoring_adapter",
        provider: this.provider,
        trackerId: input.tracker.id,
        externalTrackerId: input.tracker.externalId,
        vehicleId: input.vehicleId,
        lat: 55.8121,
        lon: 37.4848,
        speedKmh: 36,
        heading: 280,
        sensors: {
          fuel_percent: 67,
          ignition: true,
          battery_voltage: 24.2
        },
        capturedAt: from.toISOString(),
        dedupeKey: `${this.provider}:${input.tracker.externalId}:${from.toISOString()}`
      },
      {
        source: "monitoring_adapter",
        provider: this.provider,
        trackerId: input.tracker.id,
        externalTrackerId: input.tracker.externalId,
        vehicleId: input.vehicleId,
        lat: 55.9024,
        lon: 37.3965,
        speedKmh: 54,
        heading: 304,
        sensors: {
          fuel_percent: 66,
          ignition: true,
          battery_voltage: 24.1
        },
        capturedAt: midpoint.toISOString(),
        dedupeKey: `${this.provider}:${input.tracker.externalId}:${midpoint.toISOString()}`
      }
    ];
  }

  private assertReady(connection: MonitoringProviderConnection) {
    if (connection.status === "disabled") throw new Error("Provider connection is disabled");
    if (connection.authType === "api_token") {
      if (!connection.credentialsRef) throw new Error("Provider connection has no API token credentials");
      return;
    }
    if (!connection.username || !connection.credentialsRef) {
      throw new Error("Provider connection has no login/password credentials");
    }
  }
}
