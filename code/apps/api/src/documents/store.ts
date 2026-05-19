import { createId, nowIso } from "../core/security.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import type { Actor, FileRecord } from "../core/types.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Driver, Vehicle } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import {
  AstralEpdAdapter,
  CdekParcelAdapter,
  DiadocEdoAdapter,
  RussianPostParcelAdapter,
  SandboxCadesSignatureAdapter,
  type CadesSignatureAdapter,
  type EdoAdapter,
  type EpdOperatorAdapter,
  type ParcelAdapter
} from "./adapters.ts";
import type {
  AttachOrderDocumentInput,
  CertificateCheckResult,
  ChangeDocumentStatusInput,
  CreateCertificateInput,
  CreateEtrnInput,
  CreateOriginalDeliveryInput,
  CreateDocumentTemplateInput,
  DocumentOperatorActivityEntry,
  DocumentEmailLog,
  DocumentOrderSnapshot,
  DocumentStatusEvent,
  DocumentTemplate,
  DocumentTemplateType,
  EtrnDocument,
  EtrnEvent,
  EtrnOperatorSend,
  EtrnParticipant,
  EtrnParticipantInput,
  EtrnStatus,
  EtrnTitle,
  EtrnTitleRole,
  EtrnTitleStatus,
  EdoConnection,
  EdoConnectionInput,
  EdoConnectionTestResult,
  EdoDocumentSend,
  EdoProvider,
  EdoProviderStatus,
  EdoStatusEvent,
  GenerateDocumentInput,
  LegalCertificate,
  LegalSignature,
  OrderDocument,
  OrderDocumentFile,
  OrderDocumentStatus,
  OrderDocumentType,
  OriginalDelivery,
  OriginalDeliveryEvent,
  OriginalDeliveryProvider,
  OriginalDeliveryStatus,
  RefreshEdoStatusInput,
  RefreshEtrnStatusInput,
  RefreshOriginalDeliveryInput,
  SendEtrnTitleInput,
  SendDocumentEdoInput,
  SendDocumentEmailInput,
  SignedDocumentLock,
  SignEtrnTitleInput,
  VerifySignatureInput
} from "./types.ts";

export class DocumentsError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class DocumentsStore {
  templates = new Map<string, DocumentTemplate>();
  documents = new Map<string, OrderDocument>();
  statusEvents = new Map<string, DocumentStatusEvent>();
  emailLogs = new Map<string, DocumentEmailLog>();
  edoConnections = new Map<string, EdoConnection>();
  edoSends = new Map<string, EdoDocumentSend>();
  edoStatusEvents = new Map<string, EdoStatusEvent>();
  originalDeliveries = new Map<string, OriginalDelivery>();
  originalDeliveryEvents = new Map<string, OriginalDeliveryEvent>();
  certificates = new Map<string, LegalCertificate>();
  etrns = new Map<string, EtrnDocument>();
  etrnTitles = new Map<string, EtrnTitle>();
  legalSignatures = new Map<string, LegalSignature>();
  signedLocks = new Map<string, SignedDocumentLock>();
  etrnOperatorSends = new Map<string, EtrnOperatorSend>();
  etrnEvents = new Map<string, EtrnEvent>();
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private edoAdapters: Map<EdoProvider, EdoAdapter>;
  private epdAdapters: Map<"astral_epd", EpdOperatorAdapter>;
  private parcelAdapters: Map<OriginalDeliveryProvider, ParcelAdapter>;
  private cadesAdapter: CadesSignatureAdapter;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    edoAdapters: EdoAdapter[] = [new DiadocEdoAdapter()],
    parcelAdapters: ParcelAdapter[] = [new RussianPostParcelAdapter(), new CdekParcelAdapter()],
    epdAdapters: EpdOperatorAdapter[] = [new AstralEpdAdapter()],
    cadesAdapter: CadesSignatureAdapter = new SandboxCadesSignatureAdapter()
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.edoAdapters = new Map(edoAdapters.map((adapter) => [adapter.provider, adapter]));
    this.epdAdapters = new Map(epdAdapters.map((adapter) => [adapter.provider, adapter]));
    this.parcelAdapters = new Map(parcelAdapters.map((adapter) => [adapter.provider, adapter]));
    this.cadesAdapter = cadesAdapter;
  }

  listTemplates(actor: Actor) {
    this.ensureDefaultTemplates(actor);
    return [...this.templates.values()]
      .filter((template) => template.organizationId === actor.organization.id && template.status !== "archived")
      .sort((a, b) => a.code.localeCompare(b.code) || b.version - a.version)
      .map(clone);
  }

  createTemplate(actor: Actor, input: CreateDocumentTemplateInput) {
    if (!input.name?.trim()) throw new DocumentsError("DOCUMENT_TEMPLATE_NAME_REQUIRED", "name is required");
    if (!input.type) throw new DocumentsError("DOCUMENT_TEMPLATE_TYPE_REQUIRED", "type is required");
    if (!input.body?.trim()) throw new DocumentsError("DOCUMENT_TEMPLATE_BODY_REQUIRED", "body is required");
    const code = input.code?.trim() || input.type;
    const previousVersions = [...this.templates.values()].filter((template) =>
      template.organizationId === actor.organization.id && template.code === code
    );
    const at = nowIso();
    const template: DocumentTemplate = {
      id: createId("dtp"),
      organizationId: actor.organization.id,
      code,
      name: input.name.trim(),
      type: input.type,
      version: Math.max(0, ...previousVersions.map((item) => item.version)) + 1,
      status: input.status ?? "draft",
      body: input.body,
      variables: extractVariables(input.body),
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    if (template.status === "active") this.deactivatePreviousTemplates(actor, template.code);
    this.templates.set(template.id, template);
    return clone(template);
  }

  updateTemplate(actor: Actor, templateId: string, patch: Partial<CreateDocumentTemplateInput>) {
    const template = this.requireTemplate(actor, templateId);
    if (patch.name !== undefined) template.name = patch.name;
    if (patch.body !== undefined) {
      if (!patch.body.trim()) throw new DocumentsError("DOCUMENT_TEMPLATE_BODY_REQUIRED", "body is required");
      template.body = patch.body;
      template.variables = extractVariables(patch.body);
    }
    if (patch.status !== undefined) {
      if (!["draft", "active", "archived"].includes(patch.status)) {
        throw new DocumentsError("DOCUMENT_TEMPLATE_STATUS_INVALID", "Template status is invalid");
      }
      if (patch.status === "active") this.deactivatePreviousTemplates(actor, template.code);
      template.status = patch.status;
    }
    template.updatedAt = nowIso();
    return clone(template);
  }

  generateDocument(actor: Actor, orderId: string, input: GenerateDocumentInput) {
    const type = input.type ?? "contract_request";
    const template = input.templateId ? this.requireTemplate(actor, input.templateId) : this.pickActiveTemplate(actor, type);
    if (template.type !== type) {
      throw new DocumentsError("DOCUMENT_TEMPLATE_TYPE_MISMATCH", `Template type ${template.type} cannot generate ${type}`);
    }
    const snapshot = this.buildSnapshot(actor, orderId);
    const content = renderTemplate(template.body, snapshot);
    const version = this.nextDocumentVersion(actor, orderId, type);
    const title = input.title?.trim() || defaultDocumentTitle(type, snapshot.order.number);
    const file = this.core.createFile(actor, {
      filename: safeFilename(`${snapshot.order.number}_${type}_v${version}.html`),
      contentType: "text/html",
      byteSize: Buffer.byteLength(content, "utf8"),
      entityType: "generated_document",
      entityId: orderId
    });
    const document = this.createDocument(actor, {
      orderId,
      type,
      source: "template",
      templateId: template.id,
      title,
      version,
      status: "generated",
      fileId: file.id,
      content,
      dataSnapshot: snapshot as unknown as Record<string, unknown>
    });
    return { document, file };
  }

  generateWaybill(actor: Actor, orderId: string, input: Omit<GenerateDocumentInput, "type"> = {}) {
    return this.generateDocument(actor, orderId, { ...input, type: "waybill" });
  }

  attachDocument(actor: Actor, orderId: string, input: AttachOrderDocumentInput) {
    this.requireOrder(actor, orderId);
    const file = input.fileId ? this.requireFile(actor, input.fileId) : this.createAttachedFile(actor, orderId, input);
    const type = input.type ?? (file.entityType === "mobile_document_photo" ? "driver_photo" : "attachment");
    const document = this.createDocument(actor, {
      orderId,
      type,
      source: type === "driver_photo" ? "mobile_driver" : "manual_attachment",
      title: input.title?.trim() || file.filename,
      version: this.nextDocumentVersion(actor, orderId, type),
      status: "attached",
      fileId: file.id,
      dataSnapshot: {
        file: clone(file),
        attachedAt: nowIso()
      }
    });
    return { document, file };
  }

  listOrderDocuments(actor: Actor, orderId: string) {
    this.requireOrder(actor, orderId);
    return [...this.documents.values()]
      .filter((document) => document.organizationId === actor.organization.id && document.orderId === orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  getDocument(actor: Actor, documentId: string) {
    return clone(this.requireDocument(actor, documentId));
  }

  changeStatus(actor: Actor, documentId: string, input: ChangeDocumentStatusInput) {
    if (!input.status) throw new DocumentsError("DOCUMENT_STATUS_REQUIRED", "status is required");
    const document = this.requireDocument(actor, documentId);
    this.assertStatusTransition(document.status, input.status);
    const fromStatus = document.status;
    document.status = input.status;
    document.updatedAt = nowIso();
    this.addStatusEvent(actor, document, input.status, fromStatus, input.comment);
    return clone(document);
  }

  sendEmail(actor: Actor, documentId: string, input: SendDocumentEmailInput) {
    const document = this.requireDocument(actor, documentId);
    if (!input.recipientEmail?.includes("@")) {
      throw new DocumentsError("DOCUMENT_EMAIL_RECIPIENT_INVALID", "recipientEmail must be a valid email");
    }
    const subject = input.subject?.trim() || `Документ ${document.title}`;
    const body = input.body?.trim() || `Документ ${document.title} по заявке ${document.orderId} сформирован и отправлен.`;
    const log: DocumentEmailLog = {
      id: createId("del"),
      organizationId: actor.organization.id,
      orderId: document.orderId,
      documentId: document.id,
      recipientEmail: input.recipientEmail.trim().toLowerCase(),
      subject,
      body,
      status: "sent_stub",
      provider: "email_stub",
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.emailLogs.set(log.id, log);
    if (document.status !== "sent") {
      const fromStatus = document.status;
      document.status = "sent";
      document.updatedAt = nowIso();
      this.addStatusEvent(actor, document, "sent", fromStatus, "Email sent by stub provider");
    }
    return clone(log);
  }

  listEmailLogs(actor: Actor, filter: { documentId?: string; orderId?: string } = {}) {
    return [...this.emailLogs.values()]
      .filter((log) => log.organizationId === actor.organization.id)
      .filter((log) => !filter.documentId || log.documentId === filter.documentId)
      .filter((log) => !filter.orderId || log.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listStatusHistory(actor: Actor, documentId: string) {
    const document = this.requireDocument(actor, documentId);
    return [...this.statusEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.documentId === document.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  listOrderFiles(actor: Actor, orderId: string): OrderDocumentFile[] {
    this.requireOrder(actor, orderId);
    const documents = this.listOrderDocuments(actor, orderId);
    const documentsByFile = new Map(documents.map((document) => [document.fileId, document]));
    return this.core.listFiles(actor)
      .filter((file) => file.entityId === orderId && ["generated_document", "order_document", "mobile_document_photo"].includes(file.entityType ?? ""))
      .map((file) => ({
        file: clone(file),
        source: file.entityType === "mobile_document_photo" ? "mobile_driver" : "document",
        document: documentsByFile.get(file.id)
      }))
      .sort((a, b) => b.file.createdAt.localeCompare(a.file.createdAt));
  }

  listEdoConnections(actor: Actor) {
    return [...this.edoConnections.values()]
      .filter((connection) => connection.organizationId === actor.organization.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  createEdoConnection(actor: Actor, input: EdoConnectionInput) {
    const provider = input.provider ?? "diadoc";
    const name = input.name?.trim();
    if (!this.edoAdapters.has(provider) && !this.epdAdapters.has(provider as "astral_epd")) {
      throw new DocumentsError("EDO_PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`);
    }
    if (!name) throw new DocumentsError("EDO_CONNECTION_NAME_REQUIRED", "name is required");
    const duplicate = [...this.edoConnections.values()].find((connection) =>
      connection.organizationId === actor.organization.id &&
      connection.provider === provider &&
      connection.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) throw new DocumentsError("EDO_CONNECTION_DUPLICATE", "EDO connection with this name already exists", 409);

    const at = nowIso();
    const connection: EdoConnection = {
      id: createId("edc"),
      organizationId: actor.organization.id,
      provider,
      name,
      boxId: input.boxId?.trim() || undefined,
      baseUrl: input.baseUrl?.trim() || undefined,
      login: input.login?.trim() || undefined,
      credentialsRef: input.password ? createId("cred") : undefined,
      status: input.status ?? "draft",
      createdAt: at,
      updatedAt: at
    };
    this.edoConnections.set(connection.id, connection);
    return clone(connection);
  }

  async testEdoConnection(actor: Actor, connectionId: string): Promise<EdoConnectionTestResult> {
    const connection = this.requireEdoConnection(actor, connectionId);
    const adapter = connection.provider === "astral_epd" ? this.requireEpdAdapter(connection.provider) : this.requireEdoAdapter(connection.provider);
    try {
      const result = await adapter.testConnection({ connection });
      connection.status = result.status;
      connection.lastCheckedAt = result.checkedAt;
      connection.lastError = result.ok ? undefined : result.message;
      connection.updatedAt = nowIso();
      return clone(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const checkedAt = nowIso();
      connection.status = "error";
      connection.lastCheckedAt = checkedAt;
      connection.lastError = message;
      connection.updatedAt = checkedAt;
      return {
        ok: false,
        status: "error",
        message,
        checkedAt
      };
    }
  }

  listEdoSends(actor: Actor, filter: { documentId?: string; orderId?: string } = {}) {
    if (filter.documentId) this.requireDocument(actor, filter.documentId);
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    return [...this.edoSends.values()]
      .filter((send) => send.organizationId === actor.organization.id)
      .filter((send) => !filter.documentId || send.documentId === filter.documentId)
      .filter((send) => !filter.orderId || send.orderId === filter.orderId)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
      .map(clone);
  }

  async sendToEdo(actor: Actor, documentId: string, input: SendDocumentEdoInput) {
    const document = this.requireDocument(actor, documentId);
    const connection = this.requireEdoConnection(actor, input.connectionId ?? "");
    const adapter = this.requireEdoAdapter(connection.provider);
    const idempotencyKey = input.idempotencyKey?.trim() || `${document.id}:${connection.id}:${input.recipientBoxId ?? "no-recipient-box"}`;
    const existing = [...this.edoSends.values()].find((send) =>
      send.organizationId === actor.organization.id &&
      send.documentId === document.id &&
      send.connectionId === connection.id &&
      send.idempotencyKey === idempotencyKey
    );
    if (existing) return clone(existing);

    try {
      const providerResult = await adapter.sendDocument({
        connection,
        document,
        recipientInn: input.recipientInn,
        recipientBoxId: input.recipientBoxId,
        idempotencyKey,
        simulateError: input.simulateError
      });
      const internalStatus = mapEdoStatus(providerResult.providerStatus);
      const send = this.createEdoSend(actor, document, connection, {
        providerDocumentId: providerResult.providerDocumentId,
        recipientInn: input.recipientInn,
        recipientBoxId: input.recipientBoxId,
        idempotencyKey,
        providerStatus: providerResult.providerStatus,
        internalStatus,
        status: "sent"
      });
      connection.status = "active";
      connection.lastError = undefined;
      connection.updatedAt = nowIso();
      this.addEdoStatusEvent(actor, send, providerResult.message, providerResult.details);
      this.applyEdoInternalStatus(actor, document, internalStatus, providerResult.message);
      return clone(send);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const send = this.createEdoSend(actor, document, connection, {
        recipientInn: input.recipientInn,
        recipientBoxId: input.recipientBoxId,
        idempotencyKey,
        providerStatus: "failed",
        internalStatus: "rejected",
        status: "failed",
        errorMessage: message
      });
      connection.status = "error";
      connection.lastError = message;
      connection.updatedAt = nowIso();
      this.addEdoStatusEvent(actor, send, message, {
        connectionId: connection.id,
        provider: connection.provider,
        error: message
      });
      this.applyEdoInternalStatus(actor, document, "rejected", message);
      return clone(send);
    }
  }

  async refreshEdoStatus(actor: Actor, documentId: string, input: RefreshEdoStatusInput = {}) {
    const document = this.requireDocument(actor, documentId);
    const send = input.sendId ? this.requireEdoSend(actor, input.sendId) : this.requireLatestEdoSend(actor, document.id);
    if (send.documentId !== document.id) throw new DocumentsError("EDO_SEND_DOCUMENT_MISMATCH", "EDO send does not belong to document", 409);
    const connection = this.requireEdoConnection(actor, send.connectionId);
    const adapter = this.requireEdoAdapter(connection.provider);
    try {
      const providerResult = await adapter.fetchStatus({
        connection,
        send,
        providerStatus: input.providerStatus,
        simulateError: input.simulateError
      });
      const internalStatus = mapEdoStatus(providerResult.providerStatus);
      send.providerStatus = providerResult.providerStatus;
      send.internalStatus = internalStatus;
      send.status = providerResult.providerStatus === "failed" ? "failed" : "sent";
      send.errorMessage = providerResult.providerStatus === "failed" ? providerResult.message : undefined;
      send.updatedAt = nowIso();
      connection.status = providerResult.providerStatus === "failed" ? "error" : "active";
      connection.lastError = providerResult.providerStatus === "failed" ? providerResult.message : undefined;
      connection.updatedAt = nowIso();
      this.addEdoStatusEvent(actor, send, providerResult.message, providerResult.details);
      this.applyEdoInternalStatus(actor, document, internalStatus, providerResult.message);
      return clone(send);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      send.providerStatus = "failed";
      send.internalStatus = "rejected";
      send.status = "failed";
      send.errorMessage = message;
      send.updatedAt = nowIso();
      connection.status = "error";
      connection.lastError = message;
      connection.updatedAt = nowIso();
      this.addEdoStatusEvent(actor, send, message, {
        connectionId: connection.id,
        provider: connection.provider,
        error: message
      });
      this.applyEdoInternalStatus(actor, document, "rejected", message);
      return clone(send);
    }
  }

  listEdoStatusHistory(actor: Actor, documentId: string) {
    const document = this.requireDocument(actor, documentId);
    return [...this.edoStatusEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.documentId === document.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  listOriginalDeliveries(actor: Actor, filter: { documentId?: string; orderId?: string } = {}) {
    if (filter.documentId) this.requireDocument(actor, filter.documentId);
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    return [...this.originalDeliveries.values()]
      .filter((delivery) => delivery.organizationId === actor.organization.id)
      .filter((delivery) => !filter.documentId || delivery.documentId === filter.documentId)
      .filter((delivery) => !filter.orderId || delivery.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async createOriginalDelivery(actor: Actor, documentId: string, input: CreateOriginalDeliveryInput) {
    const document = this.requireDocument(actor, documentId);
    const provider = input.provider;
    const trackingNumber = input.trackingNumber?.trim();
    if (!provider) throw new DocumentsError("ORIGINAL_PROVIDER_REQUIRED", "provider is required");
    if (!this.parcelAdapters.has(provider)) throw new DocumentsError("ORIGINAL_PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`);
    if (!trackingNumber) throw new DocumentsError("ORIGINAL_TRACKING_NUMBER_REQUIRED", "trackingNumber is required");
    const duplicate = [...this.originalDeliveries.values()].find((delivery) =>
      delivery.organizationId === actor.organization.id &&
      delivery.provider === provider &&
      delivery.trackingNumber.toLowerCase() === trackingNumber.toLowerCase()
    );
    if (duplicate) throw new DocumentsError("ORIGINAL_TRACKING_DUPLICATE", "Tracking number is already linked to a document", 409);

    const at = nowIso();
    const delivery: OriginalDelivery = {
      id: createId("odl"),
      organizationId: actor.organization.id,
      orderId: document.orderId,
      documentId: document.id,
      provider,
      trackingNumber,
      plannedDeliveryDate: input.plannedDeliveryDate?.trim() || undefined,
      status: "created",
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.originalDeliveries.set(delivery.id, delivery);
    this.addOriginalDeliveryEvent(actor, delivery, "created", at, "Original delivery tracking created");
    return this.refreshOriginalDelivery(actor, delivery.id);
  }

  async refreshOriginalDelivery(actor: Actor, deliveryId: string, input: RefreshOriginalDeliveryInput = {}) {
    const delivery = this.requireOriginalDelivery(actor, deliveryId);
    const adapter = this.requireParcelAdapter(delivery.provider);
    try {
      const result = await adapter.track({
        trackingNumber: delivery.trackingNumber,
        simulateError: input.simulateError
      });
      for (const event of result.events) {
        this.addOriginalDeliveryEvent(actor, delivery, event.status, event.occurredAt, event.message, event.location, event.details);
      }
      const latest = result.events[result.events.length - 1];
      delivery.status = result.status;
      delivery.lastStatusAt = latest?.occurredAt ?? nowIso();
      delivery.errorMessage = undefined;
      delivery.updatedAt = nowIso();
      return clone(delivery);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const at = nowIso();
      delivery.status = "failed";
      delivery.lastStatusAt = at;
      delivery.errorMessage = message;
      delivery.updatedAt = at;
      this.addOriginalDeliveryEvent(actor, delivery, "failed", at, message, undefined, {
        provider: delivery.provider,
        error: message
      });
      return clone(delivery);
    }
  }

  listOriginalDeliveryHistory(actor: Actor, deliveryId: string) {
    const delivery = this.requireOriginalDelivery(actor, deliveryId);
    return [...this.originalDeliveryEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.originalDeliveryId === delivery.id)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  listOperatorActivity(actor: Actor): DocumentOperatorActivityEntry[] {
    const emailEntries = [...this.emailLogs.values()]
      .filter((log) => log.organizationId === actor.organization.id)
      .map((log) => ({
        id: `email:${log.id}`,
        organizationId: log.organizationId,
        provider: log.provider,
        documentId: log.documentId,
        orderId: log.orderId,
        kind: "email" as const,
        severity: log.status === "failed_stub" ? "error" : "info",
        status: log.status,
        message: `Email delivery ${log.status} to ${log.recipientEmail}`,
        createdAt: log.createdAt,
        details: {
          recipientEmail: log.recipientEmail,
          subject: log.subject,
          errorMessage: log.errorMessage
        }
      }));

    const connectionEntries = [...this.edoConnections.values()]
      .filter((connection) => connection.organizationId === actor.organization.id)
      .map((connection) => ({
        id: `edo-connection:${connection.id}`,
        organizationId: connection.organizationId,
        provider: connection.provider,
        kind: "edo_connection" as const,
        severity: connection.status === "error" ? "error" : connection.status === "disabled" ? "warning" : "info",
        status: connection.status,
        message: connection.lastError ?? `EDO connection ${connection.name} is ${connection.status}`,
        createdAt: connection.updatedAt,
        details: {
          name: connection.name,
          lastCheckedAt: connection.lastCheckedAt
        }
      }));

    const edoEntries = [...this.edoStatusEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id)
      .map((event) => ({
        id: `edo-status:${event.id}`,
        organizationId: event.organizationId,
        provider: event.provider,
        documentId: event.documentId,
        orderId: event.orderId,
        kind: "edo_status" as const,
        severity: event.providerStatus === "failed" ? "error" : event.providerStatus === "rejected" ? "warning" : "info",
        status: event.providerStatus,
        message: event.message,
        createdAt: event.createdAt,
        details: clone(event.details)
      }));

    const deliveryEntries = [...this.originalDeliveryEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id)
      .map((event) => ({
        id: `original:${event.id}`,
        organizationId: event.organizationId,
        provider: event.provider,
        documentId: event.documentId,
        orderId: event.orderId,
        kind: "original_delivery" as const,
        severity: event.status === "failed" ? "error" : event.status === "unknown" ? "warning" : "info",
        status: event.status,
        message: event.message,
        createdAt: event.createdAt,
        details: {
          occurredAt: event.occurredAt,
          location: event.location,
          ...clone(event.details)
        }
      }));

    return [...emailEntries, ...connectionEntries, ...edoEntries, ...deliveryEntries]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listCertificates(actor: Actor) {
    return [...this.certificates.values()]
      .filter((certificate) => certificate.organizationId === actor.organization.id)
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
      .map(clone);
  }

  createCertificate(actor: Actor, input: CreateCertificateInput) {
    const subjectName = input.subjectName?.trim() || actor.user.fullName;
    const thumbprint = input.thumbprint?.trim() || createId("thumb").replace("thumb_", "").toUpperCase();
    const duplicate = [...this.certificates.values()].find((certificate) =>
      certificate.organizationId === actor.organization.id &&
      certificate.thumbprint.toLowerCase() === thumbprint.toLowerCase()
    );
    if (duplicate) throw new DocumentsError("CERTIFICATE_DUPLICATE", "Certificate with this thumbprint already exists", 409);
    const now = nowIso();
    const validFrom = input.validFrom?.trim() || new Date(Date.now() - 86_400_000).toISOString();
    const validTo = input.validTo?.trim() || new Date(Date.now() + 365 * 86_400_000).toISOString();
    const certificate: LegalCertificate = {
      id: createId("crt"),
      organizationId: actor.organization.id,
      ownerUserId: actor.user.id,
      subjectName,
      thumbprint,
      issuerName: input.issuerName?.trim() || "Sandbox CA",
      serialNumber: input.serialNumber?.trim() || createId("serial"),
      validFrom,
      validTo,
      status: input.status ?? certificateStatusByDates(validFrom, validTo),
      credentialsRef: input.pin ? createId("cred") : undefined,
      createdAt: now,
      updatedAt: now
    };
    this.certificates.set(certificate.id, certificate);
    return clone(certificate);
  }

  checkCertificate(actor: Actor, certificateId: string): CertificateCheckResult {
    const certificate = this.requireCertificate(actor, certificateId);
    const status = certificate.status === "revoked" ? "revoked" : certificateStatusByDates(certificate.validFrom, certificate.validTo);
    certificate.status = status;
    certificate.updatedAt = nowIso();
    return {
      ok: status === "active",
      status,
      message: status === "active" ? "Certificate is active in sandbox" : `Certificate is ${status}`,
      checkedAt: certificate.updatedAt
    };
  }

  createEtrn(actor: Actor, orderId: string, input: CreateEtrnInput = {}) {
    const orderDetails = this.requireOrder(actor, orderId);
    const sourceDocument = input.sourceDocumentId
      ? this.requireDocument(actor, input.sourceDocumentId)
      : this.generateDocument(actor, orderId, { type: "waybill", title: `ЭТрН источник ${orderDetails.order.number}` }).document;
    if (sourceDocument.orderId !== orderId) throw new DocumentsError("ETRN_SOURCE_DOCUMENT_MISMATCH", "Source document does not belong to order", 409);
    const at = nowIso();
    const etrn: EtrnDocument = {
      id: createId("etrn"),
      organizationId: actor.organization.id,
      orderId,
      sourceDocumentId: sourceDocument.id,
      number: input.number?.trim() || `ETRN-${orderDetails.order.number}`,
      status: "titles_prepared",
      snapshot: {
        sourceDocument: clone(sourceDocument),
        order: clone(orderDetails.order),
        points: orderDetails.points.map(clone),
        assignments: orderDetails.assignments.map(clone)
      },
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.etrns.set(etrn.id, etrn);
    for (const participant of normalizeEtrnParticipants(actor, input.participants)) {
      this.createEtrnTitle(actor, etrn, participant);
    }
    this.addEtrnEvent(actor, etrn, "created", "titles_prepared", "ETRN created with participant titles", {
      sourceDocumentId: sourceDocument.id
    });
    return {
      etrn: clone(etrn),
      titles: this.listEtrnTitles(actor, etrn.id)
    };
  }

  listEtrns(actor: Actor, filter: { orderId?: string } = {}) {
    if (filter.orderId) this.requireOrder(actor, filter.orderId);
    return [...this.etrns.values()]
      .filter((etrn) => etrn.organizationId === actor.organization.id)
      .filter((etrn) => !filter.orderId || etrn.orderId === filter.orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  getEtrn(actor: Actor, etrnId: string) {
    const etrn = this.requireEtrn(actor, etrnId);
    return {
      etrn: clone(etrn),
      titles: this.listEtrnTitles(actor, etrn.id),
      sends: this.listEtrnSends(actor, { etrnId: etrn.id }),
      events: this.listEtrnEvents(actor, etrn.id)
    };
  }

  listEtrnTitles(actor: Actor, etrnId: string) {
    const etrn = this.requireEtrn(actor, etrnId);
    return [...this.etrnTitles.values()]
      .filter((title) => title.organizationId === actor.organization.id && title.etrnId === etrn.id)
      .sort((a, b) => titleRoleOrder(a.role) - titleRoleOrder(b.role))
      .map(clone);
  }

  async signEtrnTitle(actor: Actor, etrnId: string, titleId: string, input: SignEtrnTitleInput) {
    const etrn = this.requireEtrn(actor, etrnId);
    const title = this.requireEtrnTitle(actor, titleId);
    if (title.etrnId !== etrn.id) throw new DocumentsError("ETRN_TITLE_MISMATCH", "Title does not belong to ETRN", 409);
    if (title.signatureId) {
      return {
        title: clone(title),
        signature: clone(this.requireLegalSignature(actor, title.signatureId)),
        lock: this.getSignedDocumentLock(actor, etrn.sourceDocumentId)
      };
    }
    const certificate = this.requireCertificate(actor, input.certificateId ?? "");
    const check = this.checkCertificate(actor, certificate.id);
    if (!check.ok) throw new DocumentsError("CERTIFICATE_NOT_ACTIVE", check.message, 409);
    const signatureResult = await this.cadesAdapter.sign({
      certificate,
      content: {
        etrn: clone(etrn),
        title: clone(title)
      },
      simulateInvalid: input.simulateInvalid
    });
    if (signatureResult.verificationStatus !== "valid") {
      throw new DocumentsError("SIGNATURE_INVALID", signatureResult.message, 409);
    }
    const signedAt = nowIso();
    const signedFile = this.core.createFile(actor, {
      filename: `${etrn.number}_${title.role}_signed.cades`,
      contentType: "application/pkcs7-signature",
      byteSize: Buffer.byteLength(signatureResult.signatureValue, "utf8"),
      entityType: "signed_etrn_title",
      entityId: title.id
    });
    const signature: LegalSignature = {
      id: createId("sig"),
      organizationId: actor.organization.id,
      orderId: etrn.orderId,
      documentId: etrn.sourceDocumentId,
      etrnId: etrn.id,
      titleId: title.id,
      certificateId: certificate.id,
      algorithm: signatureResult.algorithm,
      contentHash: signatureResult.contentHash,
      signatureValue: signatureResult.signatureValue,
      verificationStatus: signatureResult.verificationStatus,
      signedFileId: signedFile.id,
      signedByUserId: actor.user.id,
      signedAt,
      verifiedAt: signedAt
    };
    this.legalSignatures.set(signature.id, signature);
    title.status = "signed";
    title.signatureId = signature.id;
    title.certificateId = certificate.id;
    title.signedByUserId = actor.user.id;
    title.signedAt = signedAt;
    title.updatedAt = signedAt;
    const lock = this.lockSignedDocument(actor, etrn.sourceDocumentId, signature);
    this.updateEtrnAggregateStatus(etrn);
    this.addEtrnEvent(actor, etrn, "title_signed", "signed", `ETRN title ${title.role} signed`, {
      titleId: title.id,
      certificateId: certificate.id,
      signatureId: signature.id,
      lockId: lock.id
    }, title.id);
    return {
      title: clone(title),
      signature: clone(signature),
      lock: clone(lock)
    };
  }

  async sendEtrnTitle(actor: Actor, etrnId: string, titleId: string, input: SendEtrnTitleInput) {
    const etrn = this.requireEtrn(actor, etrnId);
    const title = this.requireEtrnTitle(actor, titleId);
    if (title.etrnId !== etrn.id) throw new DocumentsError("ETRN_TITLE_MISMATCH", "Title does not belong to ETRN", 409);
    if (title.status !== "signed" && title.status !== "sent" && title.status !== "accepted") {
      throw new DocumentsError("ETRN_TITLE_NOT_SIGNED", "ETRN title must be signed before sending", 409);
    }
    const signature = this.requireLegalSignature(actor, title.signatureId ?? "");
    const connection = this.requireEdoConnection(actor, input.connectionId ?? "");
    if (connection.provider !== "astral_epd") throw new DocumentsError("ETRN_OPERATOR_PROVIDER_INVALID", "ETRN requires astral_epd provider connection", 409);
    const adapter = this.requireEpdAdapter(connection.provider);
    const idempotencyKey = input.idempotencyKey?.trim() || `${etrn.id}:${title.id}:${connection.id}`;
    const existing = [...this.etrnOperatorSends.values()].find((send) =>
      send.organizationId === actor.organization.id &&
      send.etrnId === etrn.id &&
      send.titleId === title.id &&
      send.connectionId === connection.id &&
      send.idempotencyKey === idempotencyKey
    );
    if (existing) return clone(existing);
    try {
      const result = await adapter.sendTitle({
        connection,
        etrn,
        title,
        signature,
        idempotencyKey,
        simulateError: input.simulateError
      });
      const send = this.createEtrnSend(actor, etrn, title, connection, {
        operatorDocumentId: result.operatorDocumentId,
        operatorTitleId: result.operatorTitleId,
        idempotencyKey,
        providerStatus: result.providerStatus,
        status: "sent"
      });
      etrn.operatorProvider = "astral_epd";
      etrn.operatorDocumentId = result.operatorDocumentId;
      etrn.status = "sent";
      etrn.updatedAt = nowIso();
      title.status = "sent";
      title.operatorTitleId = result.operatorTitleId;
      title.operatorStatus = result.providerStatus;
      title.errorMessage = undefined;
      title.updatedAt = etrn.updatedAt;
      connection.status = "active";
      connection.lastError = undefined;
      connection.updatedAt = etrn.updatedAt;
      this.addEtrnEvent(actor, etrn, "title_sent", "sent", result.message, result.details, title.id);
      return clone(send);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const send = this.createEtrnSend(actor, etrn, title, connection, {
        operatorDocumentId: etrn.operatorDocumentId ?? `failed-${etrn.id}`,
        operatorTitleId: title.operatorTitleId ?? `failed-${title.id}`,
        idempotencyKey,
        providerStatus: "failed",
        status: "failed",
        errorMessage: message
      });
      title.operatorStatus = "failed";
      title.errorMessage = message;
      title.updatedAt = nowIso();
      connection.status = "error";
      connection.lastError = message;
      connection.updatedAt = title.updatedAt;
      this.addEtrnEvent(actor, etrn, "error", "failed", message, {
        connectionId: connection.id,
        titleId: title.id
      }, title.id);
      return clone(send);
    }
  }

  async refreshEtrnStatus(actor: Actor, etrnId: string, input: RefreshEtrnStatusInput = {}) {
    const etrn = this.requireEtrn(actor, etrnId);
    const send = input.sendId ? this.requireEtrnSend(actor, input.sendId) : this.requireLatestEtrnSend(actor, etrn.id);
    if (send.etrnId !== etrn.id) throw new DocumentsError("ETRN_SEND_MISMATCH", "Send does not belong to ETRN", 409);
    const title = this.requireEtrnTitle(actor, send.titleId);
    const connection = this.requireEdoConnection(actor, send.connectionId);
    const adapter = this.requireEpdAdapter(connection.provider as "astral_epd");
    try {
      const result = await adapter.fetchStatus({
        connection,
        send,
        providerStatus: input.providerStatus,
        simulateError: input.simulateError
      });
      send.providerStatus = result.providerStatus;
      send.status = result.providerStatus === "failed" ? "failed" : "sent";
      send.errorMessage = result.providerStatus === "failed" ? result.message : undefined;
      send.updatedAt = nowIso();
      title.operatorStatus = result.providerStatus;
      title.status = mapEpdTitleStatus(result.providerStatus);
      title.errorMessage = result.providerStatus === "failed" ? result.message : undefined;
      title.updatedAt = send.updatedAt;
      connection.status = result.providerStatus === "failed" ? "error" : "active";
      connection.lastError = result.providerStatus === "failed" ? result.message : undefined;
      connection.updatedAt = send.updatedAt;
      this.updateEtrnAggregateStatus(etrn);
      this.addEtrnEvent(actor, etrn, "status", title.status, result.message, result.details, title.id);
      return clone(send);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      send.providerStatus = "failed";
      send.status = "failed";
      send.errorMessage = message;
      send.updatedAt = nowIso();
      title.operatorStatus = "failed";
      title.status = "rejected";
      title.errorMessage = message;
      title.updatedAt = send.updatedAt;
      etrn.status = "rejected";
      etrn.updatedAt = send.updatedAt;
      connection.status = "error";
      connection.lastError = message;
      connection.updatedAt = send.updatedAt;
      this.addEtrnEvent(actor, etrn, "error", "failed", message, {
        connectionId: connection.id,
        sendId: send.id
      }, title.id);
      return clone(send);
    }
  }

  listEtrnSends(actor: Actor, filter: { etrnId?: string; titleId?: string } = {}) {
    if (filter.etrnId) this.requireEtrn(actor, filter.etrnId);
    if (filter.titleId) this.requireEtrnTitle(actor, filter.titleId);
    return [...this.etrnOperatorSends.values()]
      .filter((send) => send.organizationId === actor.organization.id)
      .filter((send) => !filter.etrnId || send.etrnId === filter.etrnId)
      .filter((send) => !filter.titleId || send.titleId === filter.titleId)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
      .map(clone);
  }

  listEtrnEvents(actor: Actor, etrnId: string) {
    const etrn = this.requireEtrn(actor, etrnId);
    return [...this.etrnEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id && event.etrnId === etrn.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  async verifySignature(actor: Actor, signatureId: string, input: VerifySignatureInput = {}) {
    const signature = this.requireLegalSignature(actor, signatureId);
    const certificate = this.requireCertificate(actor, signature.certificateId);
    const result = await this.cadesAdapter.verify({
      certificate,
      signature,
      simulateInvalid: input.simulateInvalid
    });
    signature.verificationStatus = result.verificationStatus;
    signature.verifiedAt = nowIso();
    return clone(signature);
  }

  listSignedDocumentLocks(actor: Actor, documentId?: string) {
    if (documentId) this.requireDocument(actor, documentId);
    return [...this.signedLocks.values()]
      .filter((lock) => lock.organizationId === actor.organization.id)
      .filter((lock) => !documentId || lock.documentId === documentId)
      .sort((a, b) => b.lockedAt.localeCompare(a.lockedAt))
      .map(clone);
  }

  private createEtrnTitle(actor: Actor, etrn: EtrnDocument, participant: EtrnParticipant) {
    const at = nowIso();
    const title: EtrnTitle = {
      id: createId("ttl"),
      organizationId: actor.organization.id,
      etrnId: etrn.id,
      orderId: etrn.orderId,
      role: participant.role,
      participant,
      status: "draft",
      payload: {
        etrnNumber: etrn.number,
        role: participant.role,
        participant,
        sourceDocumentId: etrn.sourceDocumentId,
        snapshot: etrn.snapshot
      },
      createdAt: at,
      updatedAt: at
    };
    this.etrnTitles.set(title.id, title);
    return title;
  }

  private createEtrnSend(actor: Actor, etrn: EtrnDocument, title: EtrnTitle, connection: EdoConnection, input: {
    operatorDocumentId: string;
    operatorTitleId: string;
    idempotencyKey: string;
    providerStatus: EtrnOperatorSend["providerStatus"];
    status: EtrnOperatorSend["status"];
    errorMessage?: string;
  }) {
    const at = nowIso();
    const send: EtrnOperatorSend = {
      id: createId("eps"),
      organizationId: actor.organization.id,
      orderId: etrn.orderId,
      etrnId: etrn.id,
      titleId: title.id,
      connectionId: connection.id,
      provider: "astral_epd",
      operatorDocumentId: input.operatorDocumentId,
      operatorTitleId: input.operatorTitleId,
      idempotencyKey: input.idempotencyKey,
      providerStatus: input.providerStatus,
      status: input.status,
      errorMessage: input.errorMessage,
      sentByUserId: actor.user.id,
      sentAt: at,
      updatedAt: at
    };
    this.etrnOperatorSends.set(send.id, send);
    return send;
  }

  private addEtrnEvent(
    actor: Actor,
    etrn: EtrnDocument,
    type: EtrnEvent["type"],
    status: EtrnEvent["status"],
    message: string,
    details: Record<string, unknown> = {},
    titleId?: string
  ) {
    const event: EtrnEvent = {
      id: createId("eve"),
      organizationId: actor.organization.id,
      orderId: etrn.orderId,
      etrnId: etrn.id,
      titleId,
      type,
      status,
      message,
      details,
      createdAt: nowIso()
    };
    this.etrnEvents.set(event.id, event);
    return event;
  }

  private updateEtrnAggregateStatus(etrn: EtrnDocument) {
    const titles = [...this.etrnTitles.values()].filter((title) => title.organizationId === etrn.organizationId && title.etrnId === etrn.id);
    if (titles.some((title) => title.status === "rejected")) etrn.status = "rejected";
    else if (titles.length > 0 && titles.every((title) => title.status === "accepted")) etrn.status = "completed";
    else if (titles.some((title) => title.status === "accepted")) etrn.status = "accepted";
    else if (titles.some((title) => title.status === "sent")) etrn.status = "sent";
    else if (titles.length > 0 && titles.every((title) => title.status === "signed")) etrn.status = "signed";
    else if (titles.length > 0) etrn.status = "titles_prepared";
    else etrn.status = "draft";
    etrn.updatedAt = nowIso();
  }

  private lockSignedDocument(actor: Actor, documentId: string, signature: LegalSignature) {
    const existing = this.getSignedDocumentLock(actor, documentId);
    if (existing) return existing;
    const document = this.requireDocument(actor, documentId);
    const lock: SignedDocumentLock = {
      id: createId("lock"),
      organizationId: actor.organization.id,
      documentId: document.id,
      fileId: document.fileId,
      signatureId: signature.id,
      contentHash: signature.contentHash,
      lockedByUserId: actor.user.id,
      lockedAt: signature.signedAt
    };
    this.signedLocks.set(lock.id, lock);
    return lock;
  }

  private getSignedDocumentLock(actor: Actor, documentId: string) {
    return [...this.signedLocks.values()].find((lock) =>
      lock.organizationId === actor.organization.id &&
      lock.documentId === documentId
    );
  }

  private createEdoSend(actor: Actor, document: OrderDocument, connection: EdoConnection, input: {
    providerDocumentId?: string;
    recipientInn?: string;
    recipientBoxId?: string;
    idempotencyKey: string;
    providerStatus: EdoProviderStatus;
    internalStatus: OrderDocumentStatus;
    status: "sent" | "failed";
    errorMessage?: string;
  }) {
    const at = nowIso();
    const send: EdoDocumentSend = {
      id: createId("eds"),
      organizationId: actor.organization.id,
      orderId: document.orderId,
      documentId: document.id,
      provider: connection.provider,
      connectionId: connection.id,
      providerDocumentId: input.providerDocumentId,
      recipientInn: input.recipientInn?.trim() || undefined,
      recipientBoxId: input.recipientBoxId?.trim() || undefined,
      idempotencyKey: input.idempotencyKey,
      providerStatus: input.providerStatus,
      internalStatus: input.internalStatus,
      status: input.status,
      errorMessage: input.errorMessage,
      sentByUserId: actor.user.id,
      sentAt: at,
      updatedAt: at
    };
    this.edoSends.set(send.id, send);
    return send;
  }

  private addEdoStatusEvent(actor: Actor, send: EdoDocumentSend, message: string, details: Record<string, unknown>) {
    const event: EdoStatusEvent = {
      id: createId("ese"),
      organizationId: actor.organization.id,
      orderId: send.orderId,
      documentId: send.documentId,
      edoSendId: send.id,
      provider: send.provider,
      providerStatus: send.providerStatus,
      internalStatus: send.internalStatus,
      message,
      details,
      createdAt: nowIso()
    };
    this.edoStatusEvents.set(event.id, event);
    return event;
  }

  private applyEdoInternalStatus(actor: Actor, document: OrderDocument, internalStatus: OrderDocumentStatus, comment: string) {
    if (document.status === internalStatus) return;
    if (document.status === "signed" && internalStatus !== "archived") return;
    this.assertStatusTransition(document.status, internalStatus);
    const fromStatus = document.status;
    document.status = internalStatus;
    document.updatedAt = nowIso();
    this.addStatusEvent(actor, document, internalStatus, fromStatus, comment);
  }

  private addOriginalDeliveryEvent(
    actor: Actor,
    delivery: OriginalDelivery,
    status: OriginalDeliveryStatus,
    occurredAt: string,
    message: string,
    location?: string,
    details: Record<string, unknown> = {}
  ) {
    const exists = [...this.originalDeliveryEvents.values()].some((event) =>
      event.organizationId === actor.organization.id &&
      event.originalDeliveryId === delivery.id &&
      event.status === status &&
      event.occurredAt === occurredAt &&
      event.message === message
    );
    if (exists) return undefined;
    const event: OriginalDeliveryEvent = {
      id: createId("ode"),
      organizationId: actor.organization.id,
      orderId: delivery.orderId,
      documentId: delivery.documentId,
      originalDeliveryId: delivery.id,
      provider: delivery.provider,
      status,
      occurredAt,
      location,
      message,
      details,
      createdAt: nowIso()
    };
    this.originalDeliveryEvents.set(event.id, event);
    return event;
  }

  private ensureDefaultTemplates(actor: Actor) {
    const hasContract = this.hasActiveDefault(actor, "contract_request_default");
    const hasWaybill = this.hasActiveDefault(actor, "waybill_default");
    if (!hasContract) {
      this.createTemplate(actor, {
        code: "contract_request_default",
        name: "Договор-заявка",
        type: "contract_request",
        status: "active",
        body: [
          "Договор-заявка № {{order.number}}",
          "Груз: {{order.cargo.name}}",
          "Маршрут: {{route.points}}",
          "Стоимость: {{order.priceAmount}} {{order.priceCurrency}}",
          "Дата формирования: {{generatedAt}}"
        ].join("\n")
      });
    }
    if (!hasWaybill) {
      this.createTemplate(actor, {
        code: "waybill_default",
        name: "Путевой лист",
        type: "waybill",
        status: "active",
        body: [
          "Путевой лист по заявке № {{order.number}}",
          "Водитель: {{driver.fullName}}",
          "Автомобиль: {{vehicle.plateNumber}}",
          "Маршрут: {{route.points}}",
          "Плановый период: {{order.plannedStartAt}} - {{order.plannedEndAt}}"
        ].join("\n")
      });
    }
  }

  private hasActiveDefault(actor: Actor, code: string) {
    return [...this.templates.values()].some((template) =>
      template.organizationId === actor.organization.id &&
      template.code === code &&
      template.status === "active"
    );
  }

  private deactivatePreviousTemplates(actor: Actor, code: string) {
    for (const template of this.templates.values()) {
      if (template.organizationId === actor.organization.id && template.code === code && template.status === "active") {
        template.status = "draft";
        template.updatedAt = nowIso();
      }
    }
  }

  private pickActiveTemplate(actor: Actor, type: DocumentTemplateType) {
    this.ensureDefaultTemplates(actor);
    const template = [...this.templates.values()]
      .filter((item) => item.organizationId === actor.organization.id && item.type === type && item.status === "active")
      .sort((a, b) => b.version - a.version)[0];
    if (!template) throw new DocumentsError("DOCUMENT_TEMPLATE_NOT_FOUND", `Active template for ${type} not found`, 404);
    return template;
  }

  private buildSnapshot(actor: Actor, orderId: string): DocumentOrderSnapshot {
    const details = this.requireOrder(actor, orderId);
    const assignment = details.assignments.find((candidate) => candidate.vehicleId || candidate.driverId);
    const vehicle = assignment?.vehicleId ? this.masterData.listVehicles(actor, true).find((item) => item.id === assignment.vehicleId) : undefined;
    const driver = assignment?.driverId ? this.masterData.listDrivers(actor, true).find((item) => item.id === assignment.driverId) : undefined;
    const loading = details.points.find((point) => point.type === "loading");
    const unloading = details.points.find((point) => point.type === "unloading");
    return {
      order: clone(details.order),
      points: details.points.map(clone),
      assignments: details.assignments.map(clone),
      vehicle: vehicle ? clone(vehicle) : undefined,
      driver: driver ? clone(driver) : undefined,
      generatedBy: clone(actor.user),
      generatedAt: nowIso(),
      route: {
        points: details.points.map((point) => point.addressText).join(" -> "),
        loadingAddress: loading?.addressText,
        unloadingAddress: unloading?.addressText
      }
    };
  }

  private createDocument(actor: Actor, input: {
    orderId: string;
    type: OrderDocumentType;
    source: OrderDocument["source"];
    templateId?: string;
    title: string;
    version: number;
    status: OrderDocumentStatus;
    fileId: string;
    content?: string;
    dataSnapshot: Record<string, unknown>;
  }) {
    const at = nowIso();
    const document: OrderDocument = {
      id: createId("doc"),
      organizationId: actor.organization.id,
      orderId: input.orderId,
      type: input.type,
      source: input.source,
      templateId: input.templateId,
      title: input.title,
      version: input.version,
      status: input.status,
      fileId: input.fileId,
      content: input.content,
      dataSnapshot: clone(input.dataSnapshot),
      generatedByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.documents.set(document.id, document);
    this.addStatusEvent(actor, document, input.status);
    return clone(document);
  }

  private createAttachedFile(actor: Actor, orderId: string, input: AttachOrderDocumentInput) {
    if (!input.filename?.trim()) throw new DocumentsError("DOCUMENT_FILE_FILENAME_REQUIRED", "filename is required");
    if (!input.contentType?.trim()) throw new DocumentsError("DOCUMENT_FILE_CONTENT_TYPE_REQUIRED", "contentType is required");
    if (typeof input.byteSize !== "number" && typeof input.base64 !== "string") {
      throw new DocumentsError("DOCUMENT_FILE_SIZE_REQUIRED", "byteSize or base64 is required");
    }
    if (typeof input.byteSize === "number" && input.byteSize <= 0 && typeof input.base64 !== "string") {
      throw new DocumentsError("DOCUMENT_FILE_SIZE_REQUIRED", "byteSize must be positive");
    }
    return this.core.createFile(actor, {
      filename: input.filename.trim(),
      contentType: input.contentType.trim(),
      byteSize: input.byteSize ?? 0,
      entityType: "order_document",
      entityId: orderId,
      base64: input.base64
    });
  }

  private requireTemplate(actor: Actor, templateId: string) {
    const template = this.templates.get(templateId);
    if (!template || template.organizationId !== actor.organization.id) {
      throw new DocumentsError("DOCUMENT_TEMPLATE_NOT_FOUND", "Document template not found", 404);
    }
    if (template.status === "archived") throw new DocumentsError("DOCUMENT_TEMPLATE_ARCHIVED", "Document template is archived", 409);
    return template;
  }

  private requireOrder(actor: Actor, orderId: string) {
    const order = this.tms.getOrder(actor, orderId);
    if (!order) throw new DocumentsError("ORDER_NOT_FOUND", "Order not found", 404);
    return order;
  }

  private requireFile(actor: Actor, fileId: string): FileRecord {
    const file = this.core.listFiles(actor).find((candidate) => candidate.id === fileId);
    if (!file) throw new DocumentsError("DOCUMENT_FILE_NOT_FOUND", "File not found", 404);
    return file;
  }

  private requireDocument(actor: Actor, documentId: string) {
    const document = this.documents.get(documentId);
    if (!document || document.organizationId !== actor.organization.id) {
      throw new DocumentsError("DOCUMENT_NOT_FOUND", "Document not found", 404);
    }
    return document;
  }

  private requireEdoConnection(actor: Actor, connectionId: string) {
    const connection = this.edoConnections.get(connectionId);
    if (!connection || connection.organizationId !== actor.organization.id) {
      throw new DocumentsError("EDO_CONNECTION_NOT_FOUND", "EDO connection not found", 404);
    }
    return connection;
  }

  private requireEdoAdapter(provider: EdoProvider) {
    const adapter = this.edoAdapters.get(provider);
    if (!adapter) throw new DocumentsError("EDO_PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`);
    return adapter;
  }

  private requireEpdAdapter(provider: "astral_epd") {
    const adapter = this.epdAdapters.get(provider);
    if (!adapter) throw new DocumentsError("EPD_PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`);
    return adapter;
  }

  private requireEdoSend(actor: Actor, sendId: string) {
    const send = this.edoSends.get(sendId);
    if (!send || send.organizationId !== actor.organization.id) {
      throw new DocumentsError("EDO_SEND_NOT_FOUND", "EDO send not found", 404);
    }
    return send;
  }

  private requireLatestEdoSend(actor: Actor, documentId: string) {
    const send = [...this.edoSends.values()]
      .filter((candidate) => candidate.organizationId === actor.organization.id && candidate.documentId === documentId)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (!send) throw new DocumentsError("EDO_SEND_NOT_FOUND", "EDO send not found", 404);
    return send;
  }

  private requireParcelAdapter(provider: OriginalDeliveryProvider) {
    const adapter = this.parcelAdapters.get(provider);
    if (!adapter) throw new DocumentsError("ORIGINAL_PROVIDER_UNSUPPORTED", `Provider ${provider} is not supported`);
    return adapter;
  }

  private requireOriginalDelivery(actor: Actor, deliveryId: string) {
    const delivery = this.originalDeliveries.get(deliveryId);
    if (!delivery || delivery.organizationId !== actor.organization.id) {
      throw new DocumentsError("ORIGINAL_DELIVERY_NOT_FOUND", "Original delivery not found", 404);
    }
    return delivery;
  }

  private requireCertificate(actor: Actor, certificateId: string) {
    const certificate = this.certificates.get(certificateId);
    if (!certificate || certificate.organizationId !== actor.organization.id) {
      throw new DocumentsError("CERTIFICATE_NOT_FOUND", "Certificate not found", 404);
    }
    return certificate;
  }

  private requireEtrn(actor: Actor, etrnId: string) {
    const etrn = this.etrns.get(etrnId);
    if (!etrn || etrn.organizationId !== actor.organization.id) {
      throw new DocumentsError("ETRN_NOT_FOUND", "ETRN not found", 404);
    }
    return etrn;
  }

  private requireEtrnTitle(actor: Actor, titleId: string) {
    const title = this.etrnTitles.get(titleId);
    if (!title || title.organizationId !== actor.organization.id) {
      throw new DocumentsError("ETRN_TITLE_NOT_FOUND", "ETRN title not found", 404);
    }
    return title;
  }

  private requireLegalSignature(actor: Actor, signatureId: string) {
    const signature = this.legalSignatures.get(signatureId);
    if (!signature || signature.organizationId !== actor.organization.id) {
      throw new DocumentsError("SIGNATURE_NOT_FOUND", "Signature not found", 404);
    }
    return signature;
  }

  private requireEtrnSend(actor: Actor, sendId: string) {
    const send = this.etrnOperatorSends.get(sendId);
    if (!send || send.organizationId !== actor.organization.id) {
      throw new DocumentsError("ETRN_SEND_NOT_FOUND", "ETRN send not found", 404);
    }
    return send;
  }

  private requireLatestEtrnSend(actor: Actor, etrnId: string) {
    const send = [...this.etrnOperatorSends.values()]
      .filter((candidate) => candidate.organizationId === actor.organization.id && candidate.etrnId === etrnId)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (!send) throw new DocumentsError("ETRN_SEND_NOT_FOUND", "ETRN send not found", 404);
    return send;
  }

  private nextDocumentVersion(actor: Actor, orderId: string, type: OrderDocumentType) {
    const versions = [...this.documents.values()]
      .filter((document) => document.organizationId === actor.organization.id && document.orderId === orderId && document.type === type)
      .map((document) => document.version);
    return Math.max(0, ...versions) + 1;
  }

  private addStatusEvent(actor: Actor, document: OrderDocument, toStatus: OrderDocumentStatus, fromStatus?: OrderDocumentStatus, comment?: string) {
    const event: DocumentStatusEvent = {
      id: createId("dse"),
      organizationId: actor.organization.id,
      orderId: document.orderId,
      documentId: document.id,
      fromStatus,
      toStatus,
      actorUserId: actor.user.id,
      comment: comment?.trim() || undefined,
      createdAt: nowIso()
    };
    this.statusEvents.set(event.id, event);
    return event;
  }

  private assertStatusTransition(from: OrderDocumentStatus, to: OrderDocumentStatus) {
    const allowed: Record<OrderDocumentStatus, OrderDocumentStatus[]> = {
      draft: ["generated", "archived"],
      generated: ["approved", "sent", "rejected", "archived"],
      attached: ["approved", "sent", "rejected", "archived"],
      approved: ["sent", "signed", "rejected", "archived"],
      sent: ["signed", "rejected", "archived"],
      signed: ["archived"],
      rejected: ["sent", "archived"],
      archived: []
    };
    if (!allowed[from].includes(to)) {
      throw new DocumentsError("DOCUMENT_STATUS_TRANSITION_INVALID", `Cannot transition document from ${from} to ${to}`);
    }
  }
}

function renderTemplate(body: string, data: Record<string, unknown>) {
  return body.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, path: string) => String(resolvePath(data, path) ?? ""));
}

function resolvePath(data: Record<string, unknown>, path: string) {
  return path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object" && key in value) return (value as Record<string, unknown>)[key];
    return undefined;
  }, data);
}

function extractVariables(body: string) {
  return [...new Set([...body.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)].map((match) => match[1]))].sort();
}

function defaultDocumentTitle(type: Exclude<OrderDocumentType, "attachment" | "driver_photo">, number: string) {
  if (type === "waybill") return `Путевой лист ${number}`;
  return `Договор-заявка ${number}`;
}

function mapEdoStatus(status: EdoProviderStatus): OrderDocumentStatus {
  if (status === "signed") return "signed";
  if (status === "rejected" || status === "failed") return "rejected";
  return "sent";
}

function mapEpdTitleStatus(status: EtrnOperatorSend["providerStatus"]): EtrnTitleStatus {
  if (status === "accepted") return "accepted";
  if (status === "rejected" || status === "failed") return "rejected";
  if (status === "sent" || status === "queued") return "sent";
  return "sent";
}

function certificateStatusByDates(validFrom: string, validTo: string) {
  const now = Date.now();
  if (Date.parse(validFrom) > now || Date.parse(validTo) < now) return "expired";
  return "active";
}

function normalizeEtrnParticipants(actor: Actor, participants: EtrnParticipantInput[] = []): EtrnParticipant[] {
  const byRole = new Map<EtrnTitleRole, EtrnParticipantInput>();
  for (const participant of participants) {
    if (participant.role) byRole.set(participant.role, participant);
  }
  return (["shipper", "carrier", "consignee", "driver"] as EtrnTitleRole[]).map((role) => {
    const input = byRole.get(role);
    return {
      role,
      name: input?.name?.trim() || defaultParticipantName(actor, role),
      inn: input?.inn?.trim() || defaultParticipantInn(role),
      boxId: input?.boxId?.trim() || `${role}-box`
    };
  });
}

function defaultParticipantName(actor: Actor, role: EtrnTitleRole) {
  if (role === "carrier") return actor.organization.name;
  if (role === "driver") return "Водитель по назначению";
  if (role === "consignee") return "Грузополучатель";
  return "Грузоотправитель";
}

function defaultParticipantInn(role: EtrnTitleRole) {
  const defaults: Record<EtrnTitleRole, string> = {
    shipper: "7700000001",
    carrier: "7700000002",
    consignee: "7700000003",
    driver: "7700000004"
  };
  return defaults[role];
}

function titleRoleOrder(role: EtrnTitleRole) {
  const order: Record<EtrnTitleRole, number> = {
    shipper: 1,
    carrier: 2,
    consignee: 3,
    driver: 4
  };
  return order[role];
}

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, "_");
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const documentsStore = new DocumentsStore();
