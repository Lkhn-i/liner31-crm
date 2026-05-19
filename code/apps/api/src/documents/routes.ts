import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import { DocumentsError, documentsStore } from "./store.ts";
import type {
  AttachOrderDocumentInput,
  ChangeDocumentStatusInput,
  CreateCertificateInput,
  CreateEtrnInput,
  CreateOriginalDeliveryInput,
  CreateDocumentTemplateInput,
  EdoConnectionInput,
  GenerateDocumentInput,
  RefreshEdoStatusInput,
  RefreshEtrnStatusInput,
  RefreshOriginalDeliveryInput,
  SendDocumentEdoInput,
  SendDocumentEmailInput,
  SendEtrnTitleInput,
  SignEtrnTitleInput,
  VerifySignatureInput
} from "./types.ts";

export async function routeDocuments(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/documents/templates") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "documents.read");
      if (!actor) return true;
      sendJson(response, 200, { data: documentsStore.listTemplates(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "documents.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CreateDocumentTemplateInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, documentsStore.createTemplate(actor, body));
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const templateMatch = url.pathname.match(/^\/api\/v1\/documents\/templates\/([^/]+)$/);
  if (templateMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.manage");
    if (!actor) return true;
    const body = await readBodyOr400<Partial<CreateDocumentTemplateInput>>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, documentsStore.updateTemplate(actor, templateMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/documents/edo/connections") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "documents.read");
      if (!actor) return true;
      sendJson(response, 200, { data: documentsStore.listEdoConnections(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "documents.manage");
      if (!actor) return true;
      const body = await readBodyOr400<EdoConnectionInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, documentsStore.createEdoConnection(actor, body));
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const edoConnectionTestMatch = url.pathname.match(/^\/api\/v1\/documents\/edo\/connections\/([^/]+)\/test$/);
  if (edoConnectionTestMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, await documentsStore.testEdoConnection(actor, edoConnectionTestMatch[1]));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const orderDocumentsMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)$/);
  if (orderDocumentsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listOrderDocuments(actor, orderDocumentsMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const orderFilesMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/files$/);
  if (orderFilesMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listOrderFiles(actor, orderFilesMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const orderOriginalsMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/originals$/);
  if (orderOriginalsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listOriginalDeliveries(actor, { orderId: orderOriginalsMatch[1] }) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const orderEtrnMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/etrn$/);
  if (orderEtrnMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "documents.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: documentsStore.listEtrns(actor, { orderId: orderEtrnMatch[1] }) });
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "documents.etrn");
      if (!actor) return true;
      const body = await readBodyOr400<CreateEtrnInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, documentsStore.createEtrn(actor, orderEtrnMatch[1], body));
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const generateMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/generate$/);
  if (generateMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.generate");
    if (!actor) return true;
    const body = await readBodyOr400<GenerateDocumentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, documentsStore.generateDocument(actor, generateMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const waybillMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/waybill$/);
  if (waybillMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.generate");
    if (!actor) return true;
    const body = await readBodyOr400<Omit<GenerateDocumentInput, "type">>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, documentsStore.generateWaybill(actor, waybillMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const attachmentMatch = url.pathname.match(/^\/api\/v1\/documents\/orders\/([^/]+)\/attachments$/);
  if (attachmentMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.manage");
    if (!actor) return true;
    const body = await readBodyOr400<AttachOrderDocumentInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, documentsStore.attachDocument(actor, attachmentMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const statusMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/status$/);
  if (statusMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.manage");
    if (!actor) return true;
    const body = await readBodyOr400<ChangeDocumentStatusInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, documentsStore.changeStatus(actor, statusMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const emailMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/email$/);
  if (emailMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.send");
    if (!actor) return true;
    const body = await readBodyOr400<SendDocumentEmailInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, documentsStore.sendEmail(actor, emailMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const edoListMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/edo$/);
  if (edoListMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEdoSends(actor, { documentId: edoListMatch[1] }) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const edoSendMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/edo\/send$/);
  if (edoSendMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.send");
    if (!actor) return true;
    const body = await readBodyOr400<SendDocumentEdoInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await documentsStore.sendToEdo(actor, edoSendMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const edoStatusMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/edo\/status$/);
  if (edoStatusMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.send");
    if (!actor) return true;
    const body = await readBodyOr400<RefreshEdoStatusInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await documentsStore.refreshEdoStatus(actor, edoStatusMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const edoHistoryMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/edo\/history$/);
  if (edoHistoryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEdoStatusHistory(actor, edoHistoryMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/documents/certificates") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "documents.read");
      if (!actor) return true;
      sendJson(response, 200, { data: documentsStore.listCertificates(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "documents.certificates");
      if (!actor) return true;
      const body = await readBodyOr400<CreateCertificateInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, documentsStore.createCertificate(actor, body));
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const certificateCheckMatch = url.pathname.match(/^\/api\/v1\/documents\/certificates\/([^/]+)\/(?:check|test)$/);
  if (certificateCheckMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.certificates");
    if (!actor) return true;
    try {
      sendJson(response, 200, documentsStore.checkCertificate(actor, certificateCheckMatch[1]));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)$/);
  if (etrnMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, documentsStore.getEtrn(actor, etrnMatch[1]));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnTitlesMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/titles$/);
  if (etrnTitlesMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEtrnTitles(actor, etrnTitlesMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnTitleSignMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/titles\/([^/]+)\/sign$/);
  if (etrnTitleSignMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.sign");
    if (!actor) return true;
    const body = await readBodyOr400<SignEtrnTitleInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await documentsStore.signEtrnTitle(actor, etrnTitleSignMatch[1], etrnTitleSignMatch[2], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnTitleSendMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/titles\/([^/]+)\/send$/);
  if (etrnTitleSendMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.send");
    if (!actor) return true;
    const body = await readBodyOr400<SendEtrnTitleInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, await documentsStore.sendEtrnTitle(actor, etrnTitleSendMatch[1], etrnTitleSendMatch[2], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnStatusMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/status$/);
  if (etrnStatusMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.send");
    if (!actor) return true;
    const body = await readBodyOr400<RefreshEtrnStatusInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await documentsStore.refreshEtrnStatus(actor, etrnStatusMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnEventsMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/events$/);
  if (etrnEventsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEtrnEvents(actor, etrnEventsMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const etrnSendsMatch = url.pathname.match(/^\/api\/v1\/documents\/etrn\/([^/]+)\/sends$/);
  if (etrnSendsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEtrnSends(actor, { etrnId: etrnSendsMatch[1] }) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const signatureVerifyMatch = url.pathname.match(/^\/api\/v1\/documents\/signatures\/([^/]+)\/verify$/);
  if (signatureVerifyMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.sign");
    if (!actor) return true;
    const body = await readBodyOr400<VerifySignatureInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await documentsStore.verifySignature(actor, signatureVerifyMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const originalsMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/originals$/);
  if (originalsMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "documents.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: documentsStore.listOriginalDeliveries(actor, { documentId: originalsMatch[1] }) });
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "documents.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CreateOriginalDeliveryInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, await documentsStore.createOriginalDelivery(actor, originalsMatch[1], body));
      } catch (error) {
        sendDocumentsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const originalRefreshMatch = url.pathname.match(/^\/api\/v1\/documents\/originals\/([^/]+)\/refresh$/);
  if (originalRefreshMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.manage");
    if (!actor) return true;
    const body = await readBodyOr400<RefreshOriginalDeliveryInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, await documentsStore.refreshOriginalDelivery(actor, originalRefreshMatch[1], body));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const originalHistoryMatch = url.pathname.match(/^\/api\/v1\/documents\/originals\/([^/]+)\/history$/);
  if (originalHistoryMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listOriginalDeliveryHistory(actor, originalHistoryMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const signedLocksMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/signed-locks$/);
  if (signedLocksMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listSignedDocumentLocks(actor, signedLocksMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const emailLogsMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/email-logs$/);
  if (emailLogsMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listEmailLogs(actor, { documentId: emailLogsMatch[1] }) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const historyMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)\/history$/);
  if (historyMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, { data: documentsStore.listStatusHistory(actor, historyMatch[1]) });
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  const documentMatch = url.pathname.match(/^\/api\/v1\/documents\/([^/]+)$/);
  if (documentMatch) {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "documents.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, documentsStore.getDocument(actor, documentMatch[1]));
    } catch (error) {
      sendDocumentsError(response, error);
    }
    return true;
  }

  return false;
}

function sendDocumentsError(response: ServerResponse, error: unknown) {
  if (error instanceof DocumentsError) {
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

