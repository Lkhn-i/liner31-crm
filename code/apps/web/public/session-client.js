export function createSessionClient({ apiBase = "", onUnauthorized } = {}) {
  return {
    request
  };

  async function request(path, { method = "GET", body } = {}) {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json; charset=utf-8" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    const requestId = response.headers.get("x-request-id") || undefined;
    const raw = response.status === 204 ? "" : await response.text();
    const payload = parseResponsePayload(raw, response);

    if (!response.ok) {
      if (response.status === 401) onUnauthorized?.();
      const message = payload?.error?.message ?? fallbackMessage(response.status);
      const error = new Error(message);
      error.status = response.status;
      error.requestId = requestId;
      error.payload = payload;
      throw error;
    }

    return payload;
  }
}

function parseResponsePayload(raw, response) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return {
      error: {
        code: response.ok ? "RESPONSE_INVALID" : "REQUEST_FAILED",
        message: response.ok ? "Сервер вернул ответ в неожиданном формате." : fallbackMessage(response.status)
      }
    };
  }
}

function fallbackMessage(status) {
  if (status === 401) return "Войдите в систему заново.";
  if (status === 403) return "Недостаточно прав для этого действия.";
  if (status === 404) return "Нужная запись не найдена.";
  if (status === 413) return "В запросе слишком много данных.";
  if (status >= 500) return "Сервер не смог выполнить запрос. Попробуйте еще раз.";
  return "Не удалось выполнить запрос.";
}
