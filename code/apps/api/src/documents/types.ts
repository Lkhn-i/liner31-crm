import type { FileRecord, PublicUser } from "../core/types.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import type { Order, OrderAssignment, OrderPoint } from "../tms/types.ts";

export type DocumentTemplateType = "contract_request" | "waybill" | "custom";

export type DocumentTemplateStatus = "draft" | "active" | "archived";

export type DocumentTemplate = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: DocumentTemplateType;
  version: number;
  status: DocumentTemplateStatus;
  body: string;
  variables: string[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type OrderDocumentType = "contract_request" | "waybill" | "attachment" | "driver_photo";

export type OrderDocumentStatus = "draft" | "generated" | "attached" | "approved" | "sent" | "signed" | "rejected" | "archived";

export type OrderDocumentSource = "template" | "manual_attachment" | "mobile_driver";

export type OrderDocument = {
  id: string;
  organizationId: string;
  orderId: string;
  type: OrderDocumentType;
  source: OrderDocumentSource;
  templateId?: string;
  title: string;
  version: number;
  status: OrderDocumentStatus;
  fileId: string;
  content?: string;
  dataSnapshot: Record<string, unknown>;
  generatedByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type DocumentStatusEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  fromStatus?: OrderDocumentStatus;
  toStatus: OrderDocumentStatus;
  actorUserId: string;
  comment?: string;
  createdAt: string;
};

export type DocumentEmailLog = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  recipientEmail: string;
  subject: string;
  body: string;
  status: "queued_stub" | "sent_stub" | "failed_stub";
  provider: "email_stub";
  errorMessage?: string;
  createdByUserId: string;
  createdAt: string;
};

export type EdoProvider = "diadoc" | "astral_epd";

export type EdoConnectionStatus = "draft" | "active" | "error" | "disabled";

export type EdoConnection = {
  id: string;
  organizationId: string;
  provider: EdoProvider;
  name: string;
  boxId?: string;
  baseUrl?: string;
  login?: string;
  credentialsRef?: string;
  status: EdoConnectionStatus;
  lastCheckedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type EdoConnectionInput = {
  provider?: EdoProvider;
  name?: string;
  boxId?: string;
  baseUrl?: string;
  login?: string;
  password?: string;
  status?: EdoConnectionStatus;
};

export type EdoConnectionTestResult = {
  ok: boolean;
  status: EdoConnectionStatus;
  message: string;
  checkedAt: string;
};

export type EdoProviderStatus = "queued" | "sent" | "delivered" | "signed" | "rejected" | "failed";

export type EdoSendStatus = "sent" | "failed";

export type EdoDocumentSend = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  provider: EdoProvider;
  connectionId: string;
  providerDocumentId?: string;
  recipientInn?: string;
  recipientBoxId?: string;
  idempotencyKey: string;
  providerStatus: EdoProviderStatus;
  internalStatus: OrderDocumentStatus;
  status: EdoSendStatus;
  errorMessage?: string;
  sentByUserId: string;
  sentAt: string;
  updatedAt: string;
};

export type EdoStatusEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  edoSendId: string;
  provider: EdoProvider;
  providerStatus: EdoProviderStatus;
  internalStatus: OrderDocumentStatus;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type SendDocumentEdoInput = {
  connectionId?: string;
  recipientInn?: string;
  recipientBoxId?: string;
  idempotencyKey?: string;
  simulateError?: boolean;
};

export type RefreshEdoStatusInput = {
  sendId?: string;
  providerStatus?: EdoProviderStatus;
  simulateError?: boolean;
};

export type OriginalDeliveryProvider = "russian_post" | "cdek";

export type OriginalDeliveryStatus = "created" | "accepted" | "in_transit" | "arrived" | "delivered" | "failed" | "unknown";

export type OriginalDelivery = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  provider: OriginalDeliveryProvider;
  trackingNumber: string;
  plannedDeliveryDate?: string;
  status: OriginalDeliveryStatus;
  lastStatusAt?: string;
  errorMessage?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type OriginalDeliveryEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  originalDeliveryId: string;
  provider: OriginalDeliveryProvider;
  status: OriginalDeliveryStatus;
  occurredAt: string;
  location?: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type DocumentOperatorActivityEntry = {
  id: string;
  organizationId: string;
  provider: string;
  documentId?: string;
  orderId?: string;
  kind: "email" | "edo_connection" | "edo_status" | "original_delivery";
  severity: "info" | "warning" | "error";
  status: string;
  message: string;
  createdAt: string;
  details: Record<string, unknown>;
};

export type CreateOriginalDeliveryInput = {
  provider?: OriginalDeliveryProvider;
  trackingNumber?: string;
  plannedDeliveryDate?: string;
};

export type RefreshOriginalDeliveryInput = {
  simulateError?: boolean;
};

export type CertificateStatus = "active" | "expired" | "revoked";

export type LegalCertificate = {
  id: string;
  organizationId: string;
  ownerUserId: string;
  subjectName: string;
  thumbprint: string;
  issuerName: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  status: CertificateStatus;
  credentialsRef?: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateCertificateInput = {
  subjectName?: string;
  thumbprint?: string;
  issuerName?: string;
  serialNumber?: string;
  validFrom?: string;
  validTo?: string;
  pin?: string;
  status?: CertificateStatus;
};

export type CertificateCheckResult = {
  ok: boolean;
  status: CertificateStatus;
  message: string;
  checkedAt: string;
};

export type EtrnStatus = "draft" | "titles_prepared" | "signed" | "sent" | "accepted" | "rejected" | "completed";

export type EtrnTitleRole = "shipper" | "carrier" | "consignee" | "driver";

export type EtrnTitleStatus = "draft" | "signed" | "sent" | "accepted" | "rejected";

export type EtrnParticipantInput = {
  role?: EtrnTitleRole;
  name?: string;
  inn?: string;
  boxId?: string;
};

export type EtrnParticipant = Required<EtrnParticipantInput>;

export type EtrnDocument = {
  id: string;
  organizationId: string;
  orderId: string;
  sourceDocumentId: string;
  number: string;
  status: EtrnStatus;
  operatorProvider?: "astral_epd";
  operatorDocumentId?: string;
  snapshot: Record<string, unknown>;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type EtrnTitle = {
  id: string;
  organizationId: string;
  etrnId: string;
  orderId: string;
  role: EtrnTitleRole;
  participant: EtrnParticipant;
  status: EtrnTitleStatus;
  payload: Record<string, unknown>;
  signatureId?: string;
  certificateId?: string;
  signedByUserId?: string;
  signedAt?: string;
  operatorTitleId?: string;
  operatorStatus?: "queued" | "sent" | "accepted" | "rejected" | "failed";
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
};

export type LegalSignature = {
  id: string;
  organizationId: string;
  orderId: string;
  documentId: string;
  etrnId: string;
  titleId: string;
  certificateId: string;
  algorithm: "cades_bes";
  contentHash: string;
  signatureValue: string;
  verificationStatus: "valid" | "invalid";
  signedFileId: string;
  signedByUserId: string;
  signedAt: string;
  verifiedAt?: string;
};

export type SignedDocumentLock = {
  id: string;
  organizationId: string;
  documentId: string;
  fileId: string;
  signatureId: string;
  contentHash: string;
  lockedByUserId: string;
  lockedAt: string;
};

export type EtrnSendStatus = "sent" | "failed";

export type EtrnOperatorSend = {
  id: string;
  organizationId: string;
  orderId: string;
  etrnId: string;
  titleId: string;
  connectionId: string;
  provider: "astral_epd";
  operatorDocumentId: string;
  operatorTitleId: string;
  idempotencyKey: string;
  providerStatus: "queued" | "sent" | "accepted" | "rejected" | "failed";
  status: EtrnSendStatus;
  errorMessage?: string;
  sentByUserId: string;
  sentAt: string;
  updatedAt: string;
};

export type EtrnEvent = {
  id: string;
  organizationId: string;
  orderId: string;
  etrnId: string;
  titleId?: string;
  type: "created" | "title_signed" | "title_sent" | "status" | "error";
  status: EtrnStatus | EtrnTitleStatus | "failed";
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type CreateEtrnInput = {
  sourceDocumentId?: string;
  number?: string;
  participants?: EtrnParticipantInput[];
};

export type SignEtrnTitleInput = {
  certificateId?: string;
  simulateInvalid?: boolean;
};

export type SendEtrnTitleInput = {
  connectionId?: string;
  idempotencyKey?: string;
  simulateError?: boolean;
};

export type RefreshEtrnStatusInput = {
  sendId?: string;
  providerStatus?: "queued" | "sent" | "accepted" | "rejected" | "failed";
  simulateError?: boolean;
};

export type VerifySignatureInput = {
  simulateInvalid?: boolean;
};

export type DocumentOrderSnapshot = {
  order: Order;
  points: OrderPoint[];
  assignments: OrderAssignment[];
  vehicle?: Vehicle;
  driver?: Driver;
  generatedBy: PublicUser;
  generatedAt: string;
  route: {
    points: string;
    loadingAddress?: string;
    unloadingAddress?: string;
  };
};

export type CreateDocumentTemplateInput = {
  code?: string;
  name?: string;
  type?: DocumentTemplateType;
  body?: string;
  status?: DocumentTemplateStatus;
};

export type GenerateDocumentInput = {
  templateId?: string;
  type?: Exclude<OrderDocumentType, "attachment" | "driver_photo">;
  title?: string;
};

export type AttachOrderDocumentInput = {
  fileId?: string;
  filename?: string;
  contentType?: string;
  byteSize?: number;
  base64?: string;
  title?: string;
  type?: "attachment" | "driver_photo";
};

export type ChangeDocumentStatusInput = {
  status?: OrderDocumentStatus;
  comment?: string;
};

export type SendDocumentEmailInput = {
  recipientEmail?: string;
  subject?: string;
  body?: string;
};

export type OrderDocumentFile = {
  file: FileRecord;
  source: "document" | "mobile_driver";
  document?: OrderDocument;
};
