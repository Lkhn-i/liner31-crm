import { createHash } from "node:crypto";
import type {
  EdoConnection,
  EdoConnectionTestResult,
  EdoDocumentSend,
  EdoProvider,
  EdoProviderStatus,
  EtrnDocument,
  EtrnOperatorSend,
  EtrnTitle,
  LegalCertificate,
  LegalSignature,
  OrderDocument,
  OriginalDeliveryProvider,
  OriginalDeliveryStatus
} from "./types.ts";

export type EdoSendAdapterResult = {
  providerDocumentId: string;
  providerStatus: EdoProviderStatus;
  message: string;
  details: Record<string, unknown>;
};

export type EdoStatusAdapterResult = {
  providerStatus: EdoProviderStatus;
  message: string;
  details: Record<string, unknown>;
};

export interface EdoAdapter {
  provider: EdoProvider;
  testConnection(input: { connection: EdoConnection }): Promise<EdoConnectionTestResult>;
  sendDocument(input: {
    connection: EdoConnection;
    document: OrderDocument;
    recipientInn?: string;
    recipientBoxId?: string;
    idempotencyKey: string;
    simulateError?: boolean;
  }): Promise<EdoSendAdapterResult>;
  fetchStatus(input: {
    connection: EdoConnection;
    send: EdoDocumentSend;
    providerStatus?: EdoProviderStatus;
    simulateError?: boolean;
  }): Promise<EdoStatusAdapterResult>;
}

export type ParcelTrackingEventInput = {
  status: OriginalDeliveryStatus;
  occurredAt: string;
  location?: string;
  message: string;
  details: Record<string, unknown>;
};

export type ParcelTrackingResult = {
  status: OriginalDeliveryStatus;
  events: ParcelTrackingEventInput[];
};

export interface ParcelAdapter {
  provider: OriginalDeliveryProvider;
  track(input: { trackingNumber: string; simulateError?: boolean }): Promise<ParcelTrackingResult>;
}

export type CadesSignatureResult = {
  algorithm: "cades_bes";
  contentHash: string;
  signatureValue: string;
  verificationStatus: "valid" | "invalid";
  message: string;
};

export interface CadesSignatureAdapter {
  sign(input: {
    certificate: LegalCertificate;
    content: Record<string, unknown>;
    simulateInvalid?: boolean;
  }): Promise<CadesSignatureResult>;
  verify(input: {
    certificate: LegalCertificate;
    signature: LegalSignature;
    simulateInvalid?: boolean;
  }): Promise<CadesSignatureResult>;
}

export type EpdSendTitleResult = {
  operatorDocumentId: string;
  operatorTitleId: string;
  providerStatus: "sent";
  message: string;
  details: Record<string, unknown>;
};

export type EpdStatusResult = {
  providerStatus: "queued" | "sent" | "accepted" | "rejected" | "failed";
  message: string;
  details: Record<string, unknown>;
};

export interface EpdOperatorAdapter {
  provider: "astral_epd";
  testConnection(input: { connection: EdoConnection }): Promise<EdoConnectionTestResult>;
  sendTitle(input: {
    connection: EdoConnection;
    etrn: EtrnDocument;
    title: EtrnTitle;
    signature: LegalSignature;
    idempotencyKey: string;
    simulateError?: boolean;
  }): Promise<EpdSendTitleResult>;
  fetchStatus(input: {
    connection: EdoConnection;
    send: EtrnOperatorSend;
    providerStatus?: "queued" | "sent" | "accepted" | "rejected" | "failed";
    simulateError?: boolean;
  }): Promise<EpdStatusResult>;
}

export class DiadocEdoAdapter implements EdoAdapter {
  provider: EdoProvider = "diadoc";

  async testConnection(input: { connection: EdoConnection }): Promise<EdoConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    if (input.connection.status === "disabled") {
      return {
        ok: false,
        status: "disabled",
        message: "Diadoc connection is disabled",
        checkedAt
      };
    }
    if (!input.connection.boxId || !input.connection.login || !input.connection.credentialsRef) {
      return {
        ok: false,
        status: "error",
        message: "Diadoc sandbox requires boxId, login and password credentials",
        checkedAt
      };
    }
    return {
      ok: true,
      status: "active",
      message: "Diadoc sandbox credentials accepted",
      checkedAt
    };
  }

  async sendDocument(input: {
    connection: EdoConnection;
    document: OrderDocument;
    recipientInn?: string;
    recipientBoxId?: string;
    idempotencyKey: string;
    simulateError?: boolean;
  }): Promise<EdoSendAdapterResult> {
    this.assertReady(input.connection);
    if (input.simulateError) throw new Error("Diadoc sandbox send failed");
    if (!input.recipientBoxId?.trim()) throw new Error("recipientBoxId is required for Diadoc send");
    return {
      providerDocumentId: `diadoc-${input.document.id}-${input.recipientBoxId.trim()}`,
      providerStatus: "sent",
      message: "Document sent to Diadoc sandbox",
      details: {
        boxId: input.connection.boxId,
        recipientInn: input.recipientInn,
        recipientBoxId: input.recipientBoxId,
        idempotencyKey: input.idempotencyKey
      }
    };
  }

  async fetchStatus(input: {
    connection: EdoConnection;
    send: EdoDocumentSend;
    providerStatus?: EdoProviderStatus;
    simulateError?: boolean;
  }): Promise<EdoStatusAdapterResult> {
    this.assertReady(input.connection);
    if (input.simulateError) throw new Error("Diadoc sandbox status request failed");
    const providerStatus = input.providerStatus ?? nextDiadocStatus(input.send.providerStatus);
    return {
      providerStatus,
      message: `Diadoc status: ${providerStatus}`,
      details: {
        providerDocumentId: input.send.providerDocumentId,
        connectionId: input.connection.id
      }
    };
  }

  private assertReady(connection: EdoConnection) {
    if (connection.status === "disabled") throw new Error("Diadoc connection is disabled");
    if (!connection.boxId || !connection.login || !connection.credentialsRef) {
      throw new Error("Diadoc connection has no boxId/login/password credentials");
    }
  }
}

export class RussianPostParcelAdapter implements ParcelAdapter {
  provider: OriginalDeliveryProvider = "russian_post";

  async track(input: { trackingNumber: string; simulateError?: boolean }): Promise<ParcelTrackingResult> {
    if (input.simulateError) throw new Error("Russian Post tracking sandbox is unavailable");
    const events = buildParcelEvents(input.trackingNumber, [
      ["accepted", "Москва АСЦ", "Отправление принято Почтой России"],
      ["in_transit", "Москва-Тверь", "Отправление в пути"],
      ["arrived", "Тверь ОПС", "Отправление прибыло в отделение"]
    ]);
    return { status: events.at(-1)?.status ?? "unknown", events };
  }
}

export class CdekParcelAdapter implements ParcelAdapter {
  provider: OriginalDeliveryProvider = "cdek";

  async track(input: { trackingNumber: string; simulateError?: boolean }): Promise<ParcelTrackingResult> {
    if (input.simulateError) throw new Error("CDEK tracking sandbox is unavailable");
    const finalStatus: OriginalDeliveryStatus = input.trackingNumber.toLowerCase().includes("done") ? "delivered" : "in_transit";
    const events = buildParcelEvents(input.trackingNumber, [
      ["accepted", "СДЭК Москва", "Заказ принят на складе СДЭК"],
      ["in_transit", "Магистраль", "Заказ передан на доставку"],
      ...(finalStatus === "delivered" ? [["delivered", "СДЭК Тверь", "Оригинал вручен получателю"] as const] : [])
    ]);
    return { status: events.at(-1)?.status ?? "unknown", events };
  }
}

export class SandboxCadesSignatureAdapter implements CadesSignatureAdapter {
  async sign(input: {
    certificate: LegalCertificate;
    content: Record<string, unknown>;
    simulateInvalid?: boolean;
  }): Promise<CadesSignatureResult> {
    this.assertCertificateActive(input.certificate);
    const contentHash = stableHash(input.content);
    return {
      algorithm: "cades_bes",
      contentHash,
      signatureValue: stableHash({
        certificate: input.certificate.thumbprint,
        contentHash,
        algorithm: "cades_bes"
      }),
      verificationStatus: input.simulateInvalid ? "invalid" : "valid",
      message: input.simulateInvalid ? "CADES sandbox signature created as invalid" : "CADES sandbox signature created and verified"
    };
  }

  async verify(input: {
    certificate: LegalCertificate;
    signature: LegalSignature;
    simulateInvalid?: boolean;
  }): Promise<CadesSignatureResult> {
    this.assertCertificateActive(input.certificate);
    return {
      algorithm: input.signature.algorithm,
      contentHash: input.signature.contentHash,
      signatureValue: input.signature.signatureValue,
      verificationStatus: input.simulateInvalid ? "invalid" : "valid",
      message: input.simulateInvalid ? "CADES sandbox verification failed" : "CADES sandbox verification passed"
    };
  }

  private assertCertificateActive(certificate: LegalCertificate) {
    if (certificate.status !== "active") throw new Error("Certificate is not active");
    const now = Date.now();
    if (Date.parse(certificate.validFrom) > now || Date.parse(certificate.validTo) < now) {
      throw new Error("Certificate is outside validity period");
    }
  }
}

export class AstralEpdAdapter implements EpdOperatorAdapter {
  provider: "astral_epd" = "astral_epd";

  async testConnection(input: { connection: EdoConnection }): Promise<EdoConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    if (input.connection.status === "disabled") {
      return {
        ok: false,
        status: "disabled",
        message: "Astral EPD connection is disabled",
        checkedAt
      };
    }
    if (!input.connection.boxId || !input.connection.login || !input.connection.credentialsRef) {
      return {
        ok: false,
        status: "error",
        message: "Astral EPD sandbox requires participant boxId, login and credentials",
        checkedAt
      };
    }
    return {
      ok: true,
      status: "active",
      message: "Astral EPD sandbox credentials accepted",
      checkedAt
    };
  }

  async sendTitle(input: {
    connection: EdoConnection;
    etrn: EtrnDocument;
    title: EtrnTitle;
    signature: LegalSignature;
    idempotencyKey: string;
    simulateError?: boolean;
  }): Promise<EpdSendTitleResult> {
    this.assertReady(input.connection);
    if (input.simulateError) throw new Error("Astral EPD sandbox send failed");
    return {
      operatorDocumentId: `astral-etrn-${input.etrn.id}`,
      operatorTitleId: `astral-title-${input.title.id}`,
      providerStatus: "sent",
      message: "ETRN title sent to Astral EPD sandbox",
      details: {
        connectionId: input.connection.id,
        participantBoxId: input.connection.boxId,
        role: input.title.role,
        signatureId: input.signature.id,
        idempotencyKey: input.idempotencyKey
      }
    };
  }

  async fetchStatus(input: {
    connection: EdoConnection;
    send: EtrnOperatorSend;
    providerStatus?: "queued" | "sent" | "accepted" | "rejected" | "failed";
    simulateError?: boolean;
  }): Promise<EpdStatusResult> {
    this.assertReady(input.connection);
    if (input.simulateError) throw new Error("Astral EPD sandbox status request failed");
    const providerStatus = input.providerStatus ?? nextEpdStatus(input.send.providerStatus);
    return {
      providerStatus,
      message: `Astral EPD status: ${providerStatus}`,
      details: {
        operatorDocumentId: input.send.operatorDocumentId,
        operatorTitleId: input.send.operatorTitleId,
        connectionId: input.connection.id
      }
    };
  }

  private assertReady(connection: EdoConnection) {
    if (connection.provider !== "astral_epd") throw new Error("Astral EPD adapter requires astral_epd provider");
    if (connection.status === "disabled") throw new Error("Astral EPD connection is disabled");
    if (!connection.boxId || !connection.login || !connection.credentialsRef) {
      throw new Error("Astral EPD connection has no boxId/login/password credentials");
    }
  }
}

function nextDiadocStatus(status: EdoProviderStatus): EdoProviderStatus {
  if (status === "queued") return "sent";
  if (status === "sent") return "delivered";
  if (status === "delivered") return "signed";
  return status;
}

function nextEpdStatus(status: EtrnOperatorSend["providerStatus"]) {
  if (status === "queued") return "sent";
  if (status === "sent") return "accepted";
  return status;
}

function stableHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(sortValue(value))).digest("hex");
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, sortValue(item)]));
  }
  return value;
}

function buildParcelEvents(
  trackingNumber: string,
  rows: readonly (readonly [OriginalDeliveryStatus, string, string])[]
): ParcelTrackingEventInput[] {
  const baseTime = new Date();
  return rows.map(([status, location, message], index) => ({
    status,
    occurredAt: new Date(baseTime.getTime() + index * 60 * 60 * 1000).toISOString(),
    location,
    message,
    details: { trackingNumber }
  }));
}
