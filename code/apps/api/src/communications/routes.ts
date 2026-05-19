import type { IncomingMessage, ServerResponse } from "node:http";
import { badRequest, methodNotAllowed, sendJson, readBodyOr400 } from "../http.ts";
import { requireActor } from "../core/auth.ts";
import {
  assistantDigestTypes,
  communicationRuleCodes,
  communicationScopeTypes,
  communicationTopics,
  type AssistantScheduleInput,
  type CommunicationRuleConfigInput,
  type CommunicationSettingsInput,
  type CommunicationThread,
  type CommunicationMessageInput,
  type EnsureCommunicationThreadInput
} from "./types.ts";
import { communicationsStore, CommunicationsError } from "./store.ts";

export async function routeCommunications(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/v1/communications/inbox") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    sendJson(response, 200, { data: communicationsStore.listInbox(actor) });
    return true;
  }

  const inboxReadMatch = url.pathname.match(/^\/api\/v1\/communications\/inbox\/([^/]+)\/read$/);
  if (inboxReadMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    try {
      sendJson(response, 200, communicationsStore.markDeliveryRead(actor, inboxReadMatch[1]));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/communications/settings") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    sendJson(response, 200, { data: communicationsStore.listSettings(actor) });
    return true;
  }

  const settingsMatch = url.pathname.match(/^\/api\/v1\/communications\/settings\/([^/]+)$/);
  if (settingsMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.manage");
    if (!actor) return true;
    const body = await readBodyOr400<CommunicationSettingsInput>(request, response);
    if (!body) return true;
    const topic = parseTopic(settingsMatch[1]);
    if (!topic) {
      badRequest(response, "unknown communication topic");
      return true;
    }
    try {
      sendJson(response, 200, communicationsStore.updateSettings(actor, topic, body));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/communications/rules") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    sendJson(response, 200, { data: communicationsStore.listRules(actor) });
    return true;
  }

  const ruleMatch = url.pathname.match(/^\/api\/v1\/communications\/rules\/([^/]+)$/);
  if (ruleMatch) {
    if (request.method !== "PATCH") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.manage");
    if (!actor) return true;
    const code = parseRuleCode(ruleMatch[1]);
    if (!code) {
      badRequest(response, "unknown rule code");
      return true;
    }
    const body = await readBodyOr400<CommunicationRuleConfigInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, communicationsStore.updateRule(actor, code, body));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/communications/tasks") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    const status = url.searchParams.get("status");
    sendJson(response, 200, {
      data: communicationsStore.listTasks(actor, status === "open" || status === "closed" ? { status } : {})
    });
    return true;
  }

  const taskCloseMatch = url.pathname.match(/^\/api\/v1\/communications\/tasks\/([^/]+)\/close$/);
  if (taskCloseMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.manage");
    if (!actor) return true;
    const body = await readBodyOr400<{ reason?: string }>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 200, communicationsStore.closeTask(actor, taskCloseMatch[1], body.reason ?? ""));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/communications/threads") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    const scopeType = parseScopeType(url.searchParams.get("scopeType") ?? undefined);
    const topic = parseThreadTopic(url.searchParams.get("topic") ?? undefined);
    sendJson(response, 200, {
      data: communicationsStore.listThreads(actor, {
        scopeType,
        scopeId: url.searchParams.get("scopeId") ?? undefined,
        topic
      })
    });
    return true;
  }

  if (url.pathname === "/api/v1/communications/threads/ensure") {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.manage");
    if (!actor) return true;
    const body = await readBodyOr400<EnsureCommunicationThreadInput>(request, response);
    if (!body) return true;
    try {
      sendJson(response, 201, communicationsStore.ensureThread(actor, {
        topic: parseThreadTopic(body.topic),
        scopeType: parseScopeType(body.scopeType),
        scopeId: body.scopeId,
        title: body.title
      }));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  const threadMessagesMatch = url.pathname.match(/^\/api\/v1\/communications\/threads\/([^/]+)\/messages$/);
  if (threadMessagesMatch) {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "communications.read");
      if (!actor) return true;
      try {
        sendJson(response, 200, { data: communicationsStore.listMessages(actor, threadMessagesMatch[1]) });
      } catch (error) {
        sendCommunicationsError(response, error);
      }
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "communications.manage");
      if (!actor) return true;
      const body = await readBodyOr400<CommunicationMessageInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, communicationsStore.postMessage(actor, threadMessagesMatch[1], body));
      } catch (error) {
        sendCommunicationsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  if (url.pathname === "/api/v1/communications/schedules") {
    if (request.method === "GET") {
      const actor = requireActor(request, response, "communications.read");
      if (!actor) return true;
      sendJson(response, 200, { data: communicationsStore.listSchedules(actor) });
      return true;
    }
    if (request.method === "POST") {
      const actor = requireActor(request, response, "communications.manage");
      if (!actor) return true;
      const body = await readBodyOr400<AssistantScheduleInput>(request, response);
      if (!body) return true;
      try {
        sendJson(response, 201, communicationsStore.createSchedule(actor, {
          ...body,
          type: body.type && assistantDigestTypes.includes(body.type) ? body.type : body.type
        }));
      } catch (error) {
        sendCommunicationsError(response, error);
      }
      return true;
    }
    methodNotAllowed(response);
    return true;
  }

  const scheduleRunMatch = url.pathname.match(/^\/api\/v1\/communications\/schedules\/([^/]+)\/run$/);
  if (scheduleRunMatch) {
    if (request.method !== "POST") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.manage");
    if (!actor) return true;
    try {
      sendJson(response, 200, communicationsStore.runSchedule(actor, scheduleRunMatch[1]));
    } catch (error) {
      sendCommunicationsError(response, error);
    }
    return true;
  }

  if (url.pathname === "/api/v1/communications/digest-runs") {
    if (request.method !== "GET") {
      methodNotAllowed(response);
      return true;
    }
    const actor = requireActor(request, response, "communications.read");
    if (!actor) return true;
    sendJson(response, 200, {
      data: communicationsStore.listDigestRuns(actor, { scheduleId: url.searchParams.get("scheduleId") ?? undefined })
    });
    return true;
  }

  return false;
}

function parseTopic(value?: string | null) {
  if (!value) return undefined;
  return communicationTopics.includes(value as typeof communicationTopics[number]) ? value as typeof communicationTopics[number] : undefined;
}

function parseRuleCode(value?: string | null) {
  if (!value) return undefined;
  return communicationRuleCodes.includes(value as typeof communicationRuleCodes[number]) ? value as typeof communicationRuleCodes[number] : undefined;
}

function parseScopeType(value?: string | null) {
  if (!value) return undefined;
  return communicationScopeTypes.includes(value as typeof communicationScopeTypes[number]) ? value as typeof communicationScopeTypes[number] : undefined;
}

function parseThreadTopic(value?: CommunicationThread["topic"] | string | null) {
  if (!value) return undefined;
  return ["order_chat", "driver_chat", "vehicle_chat"].includes(value) ? value as CommunicationThread["topic"] : undefined;
}

function sendCommunicationsError(response: ServerResponse, error: unknown) {
  if (error instanceof CommunicationsError) {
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

