export function createSessionClient({ apiBase = "", onApiLog, onUnauthorized } = {}) {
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
    const payload = raw ? JSON.parse(raw) : null;
    onApiLog?.(`${method} ${path}`, {
      requestId,
      ...(payload ?? { status: response.status })
    }, response.ok ? "success" : "error");

    if (!response.ok) {
      if (response.status === 401) onUnauthorized?.();
      const message = payload?.error?.message ?? `HTTP ${response.status}`;
      const error = new Error(message);
      error.status = response.status;
      error.requestId = requestId;
      error.payload = payload;
      throw error;
    }

    return payload;
  }
}
