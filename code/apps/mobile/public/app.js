const MODE_CONFIG = {
  driver: {
    title: "Водитель",
    hint: "Мобильный кабинет водителя: рейсы, статусы, координаты, документы и чат по назначенным заявкам.",
    defaultDeviceId: "driver-browser-1",
    loginEndpoint: "/api/v1/mobile/auth/login"
  },
  logist: {
    title: "Логист",
    hint: "Мобильный кабинет логиста: инциденты, рискованные рейсы, входящие, задачи и переписка по заявкам.",
    defaultDeviceId: "logist-browser-1",
    loginEndpoint: "/api/v1/mobile/logist/auth/login"
  },
  manager: {
    title: "Руководитель",
    hint: "Мобильный кабинет руководителя: показатели, активность автопарка, недельная сводка и критичные рейсы.",
    defaultDeviceId: "manager-browser-1",
    loginEndpoint: "/api/v1/mobile/manager/auth/login"
  }
};

const STORAGE_KEYS = {
  mode: "liner31_crm_mobile_mode",
  legacySessions: "liner31_crm_mobile_sessions",
  queue: "liner31_crm_mobile_queue"
};

const state = {
  mode: loadStorage(STORAGE_KEYS.mode, "driver"),
  sessions: {},
  queue: loadStorage(STORAGE_KEYS.queue, []),
  driver: {
    trips: [],
    selectedOrderId: null,
    trip: null,
    pushNotifications: [],
    fms: {
      readiness: null,
      requests: [],
      works: [],
      evidence: []
    }
  },
  logist: {
    workspace: null,
    chat: null,
    chatScopeType: "order",
    chatScopeId: "",
    fms: null
  },
  manager: {
    workspace: null,
    fms: null
  }
};

const els = {
  sessionStatus: document.getElementById("sessionStatus"),
  networkStatus: document.getElementById("networkStatus"),
  queueBadge: document.getElementById("queueBadge"),
  modeTitle: document.getElementById("modeTitle"),
  modeHint: document.getElementById("modeHint"),
  modePicker: document.getElementById("modePicker"),
  loginPanel: document.getElementById("loginPanel"),
  loginForm: document.getElementById("loginForm"),
  emailInput: document.getElementById("emailInput"),
  passwordInput: document.getElementById("passwordInput"),
  deviceInput: document.getElementById("deviceInput"),
  loginPreset: document.getElementById("loginPreset"),
  workbench: document.getElementById("workbench"),
  refreshWorkspace: document.getElementById("refreshWorkspace"),
  flushQueue: document.getElementById("flushQueue"),
  registerPush: document.getElementById("registerPush"),
  logout: document.getElementById("logout"),
  driverView: document.getElementById("driverView"),
  driverEmptyState: document.getElementById("driverEmptyState"),
  driverTripDetail: document.getElementById("driverTripDetail"),
  tripCount: document.getElementById("tripCount"),
  tripList: document.getElementById("tripList"),
  queueCount: document.getElementById("queueCount"),
  queueList: document.getElementById("queueList"),
  tripNumber: document.getElementById("tripNumber"),
  tripTitle: document.getElementById("tripTitle"),
  tripStatus: document.getElementById("tripStatus"),
  vehicleLabel: document.getElementById("vehicleLabel"),
  nextPointLabel: document.getElementById("nextPointLabel"),
  etaLabel: document.getElementById("etaLabel"),
  incidentCount: document.getElementById("incidentCount"),
  googleMapsLink: document.getElementById("googleMapsLink"),
  yandexLink: document.getElementById("yandexLink"),
  incidentList: document.getElementById("incidentList"),
  locationForm: document.getElementById("locationForm"),
  documentForm: document.getElementById("documentForm"),
  documentFile: document.getElementById("documentFile"),
  documentFileMeta: document.getElementById("documentFileMeta"),
  documentList: document.getElementById("documentList"),
  chatList: document.getElementById("chatList"),
  chatForm: document.getElementById("chatForm"),
  driverFmsStatus: document.getElementById("driverFmsStatus"),
  driverFmsSummary: document.getElementById("driverFmsSummary"),
  driverFmsRequests: document.getElementById("driverFmsRequests"),
  driverFmsWorks: document.getElementById("driverFmsWorks"),
  driverFmsRequestForm: document.getElementById("driverFmsRequestForm"),
  driverFmsEvidenceForm: document.getElementById("driverFmsEvidenceForm"),
  driverFmsEvidenceFile: document.getElementById("driverFmsEvidenceFile"),
  driverFmsEvidenceMeta: document.getElementById("driverFmsEvidenceMeta"),
  driverFmsServicePointForm: document.getElementById("driverFmsServicePointForm"),
  driverFmsServiceWorkId: document.getElementById("driverFmsServiceWorkId"),
  pushCount: document.getElementById("pushCount"),
  pushList: document.getElementById("pushList"),
  logistView: document.getElementById("logistView"),
  logistInboxCount: document.getElementById("logistInboxCount"),
  logistNotificationCount: document.getElementById("logistNotificationCount"),
  logistIncidentCount: document.getElementById("logistIncidentCount"),
  logistTaskCount: document.getElementById("logistTaskCount"),
  logistGeneratedAt: document.getElementById("logistGeneratedAt"),
  logistIncidentList: document.getElementById("logistIncidentList"),
  logistRiskList: document.getElementById("logistRiskList"),
  logistTaskList: document.getElementById("logistTaskList"),
  logistInboxList: document.getElementById("logistInboxList"),
  logistNotificationList: document.getElementById("logistNotificationList"),
  logistFmsGeneratedAt: document.getElementById("logistFmsGeneratedAt"),
  logistFmsSummary: document.getElementById("logistFmsSummary"),
  logistFmsBlocked: document.getElementById("logistFmsBlocked"),
  logistFmsWorks: document.getElementById("logistFmsWorks"),
  logistChatScopeForm: document.getElementById("logistChatScopeForm"),
  logistChatScopeType: document.getElementById("logistChatScopeType"),
  logistChatScopeId: document.getElementById("logistChatScopeId"),
  logistChatScopeLabel: document.getElementById("logistChatScopeLabel"),
  logistChatList: document.getElementById("logistChatList"),
  logistChatForm: document.getElementById("logistChatForm"),
  managerView: document.getElementById("managerView"),
  managerActiveOrders: document.getElementById("managerActiveOrders"),
  managerDelayedTrips: document.getElementById("managerDelayedTrips"),
  managerOpenIncidents: document.getElementById("managerOpenIncidents"),
  managerCompletedOrders: document.getElementById("managerCompletedOrders"),
  managerRevenue: document.getElementById("managerRevenue"),
  managerMargin: document.getElementById("managerMargin"),
  managerReceivable: document.getElementById("managerReceivable"),
  managerConnected: document.getElementById("managerConnected"),
  managerFleet: document.getElementById("managerFleet"),
  managerWeeklySummary: document.getElementById("managerWeeklySummary"),
  managerCriticalTrips: document.getElementById("managerCriticalTrips"),
  managerFmsSummary: document.getElementById("managerFmsSummary"),
  toast: document.getElementById("toast")
};

bindEvents();
bindPasswordVisibilityToggles();
applyMode(state.mode);
updateNetworkStatus();
updateQueueUi();
bootstrap().catch(handleRequestError);

async function bootstrap() {
  clearLegacySessionStorage();
  await syncShellSessions();
  setSignedIn(Boolean(currentSession()), currentSession()?.user?.fullName);
  if (!currentSession()) return;
  await refreshActiveWorkspace();
  if (state.mode === "driver") await flushQueuedMutations({ silent: true });
}

function bindPasswordVisibilityToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    const selector = button.dataset.passwordToggle;
    const input = selector ? document.querySelector(selector) : null;
    if (!input) return;

    button.addEventListener("click", () => {
      const shouldShow = input.type === "password";
      input.type = shouldShow ? "text" : "password";
      button.classList.toggle("is-visible", shouldShow);
      const label = shouldShow ? "Скрыть пароль" : "Показать пароль";
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
      input.focus({ preventScroll: true });
    });
  });
}

function bindEvents() {
  els.modePicker.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => applyMode(button.dataset.mode));
  });

  els.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const config = MODE_CONFIG[state.mode];
    const payload = {
      email: els.emailInput.value.trim(),
      password: els.passwordInput.value,
      deviceId: els.deviceInput.value.trim() || config.defaultDeviceId,
      deviceLabel: "browser-shell"
    };
    try {
      const session = await api(config.loginEndpoint, {
        method: "POST",
        body: payload,
        skipAuth: true
      });
      state.sessions[state.mode] = session;
      setSignedIn(true, session.user.fullName);
      await refreshActiveWorkspace();
      if (state.mode === "driver") await flushQueuedMutations({ silent: true });
    } catch (error) {
      handleRequestError(error);
    }
  });

  els.refreshWorkspace.addEventListener("click", () => refreshActiveWorkspace().catch(handleRequestError));
  els.flushQueue.addEventListener("click", () => flushQueuedMutations().catch(handleRequestError));
  els.registerPush.addEventListener("click", () => registerDriverPush().catch(handleRequestError));
  els.logout.addEventListener("click", () => logoutCurrentMode().catch(handleRequestError));

  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => submitDriverStatus(button.dataset.action).catch(handleRequestError));
  });

  els.locationForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverLocation().catch(handleRequestError);
  });

  els.documentFile.addEventListener("change", () => {
    const file = els.documentFile.files?.[0];
    els.documentFileMeta.textContent = file
      ? `${file.name} - ${formatBytes(file.size)}`
      : "Файл не выбран";
  });

  els.driverFmsEvidenceFile.addEventListener("change", () => {
    const file = els.driverFmsEvidenceFile.files?.[0];
    els.driverFmsEvidenceMeta.textContent = file
      ? `${file.name} - ${formatBytes(file.size)}`
      : "Файл не выбран";
  });

  els.documentForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverDocument().catch(handleRequestError);
  });

  els.chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverChat().catch(handleRequestError);
  });

  els.driverFmsRequestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverFmsRequest().catch(handleRequestError);
  });

  els.driverFmsEvidenceForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverFmsEvidence().catch(handleRequestError);
  });

  els.driverFmsServicePointForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDriverFmsServicePointEvent().catch(handleRequestError);
  });

  els.logistChatScopeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    openLogistChat(els.logistChatScopeType.value, els.logistChatScopeId.value.trim()).catch(handleRequestError);
  });

  els.logistChatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitLogistChat().catch(handleRequestError);
  });

  window.addEventListener("online", () => {
    updateNetworkStatus();
    if (state.queue.length > 0 && hasSession("driver")) {
      flushQueuedMutations({ silent: true }).catch(handleRequestError);
    }
  });
  window.addEventListener("offline", updateNetworkStatus);
}

function applyMode(mode) {
  if (!MODE_CONFIG[mode]) return;
  state.mode = mode;
  localStorage.setItem(STORAGE_KEYS.mode, mode);
  const config = MODE_CONFIG[mode];
  const session = currentSession(mode);
  els.modeTitle.textContent = config.title;
  els.modeHint.textContent = config.hint;
  els.loginPreset.textContent = `ID устройства по умолчанию: ${config.defaultDeviceId}`;
  els.emailInput.value = "";
  els.passwordInput.value = "";
  els.deviceInput.value = session?.deviceId || config.defaultDeviceId;
  els.modePicker.querySelectorAll("[data-mode]").forEach((button) => {
    const isActive = button.dataset.mode === mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  els.driverView.classList.toggle("hidden", mode !== "driver");
  els.logistView.classList.toggle("hidden", mode !== "logist");
  els.managerView.classList.toggle("hidden", mode !== "manager");
  els.registerPush.classList.toggle("hidden", mode !== "driver");
  els.flushQueue.classList.toggle("hidden", mode !== "driver");
  updateQueueUi();
  setSignedIn(Boolean(session), session?.user?.fullName);
  if (session) {
    refreshActiveWorkspace().catch(handleRequestError);
  }
}

function setSignedIn(isSignedIn, name = currentSession()?.user?.fullName || MODE_CONFIG[state.mode].title) {
  els.sessionStatus.textContent = isSignedIn ? name : "Нет сессии";
  els.loginPanel.classList.toggle("hidden", isSignedIn);
  els.workbench.classList.toggle("hidden", !isSignedIn);
}

function currentSession(mode = state.mode) {
  return state.sessions[mode] || null;
}

function hasSession(mode) {
  return Boolean(currentSession(mode));
}

async function refreshActiveWorkspace() {
  if (!currentSession()) {
    setSignedIn(false);
    return;
  }
  if (state.mode === "driver") {
    await loadDriverWorkspace();
    return;
  }
  if (state.mode === "logist") {
    await loadLogistWorkspace();
    return;
  }
  await loadManagerWorkspace();
}

async function loadDriverWorkspace(selectTrip = true) {
  const tripsResponse = await api("/api/v1/mobile/driver/trips");
  state.driver.trips = tripsResponse.data || [];
  renderTripList();
  await loadDriverPushNotifications();

  if (state.driver.trips.length === 0) {
    state.driver.selectedOrderId = null;
    state.driver.trip = null;
    state.driver.fms = { readiness: null, requests: [], works: [], evidence: [] };
    renderDriverTrip();
    return;
  }

  const selectedExists = state.driver.trips.some((trip) => trip.order.id === state.driver.selectedOrderId);
  if (state.driver.selectedOrderId && selectedExists) {
    await loadDriverTrip(state.driver.selectedOrderId);
    return;
  }
  if (selectTrip) {
    await loadDriverTrip(state.driver.trips[0].order.id);
  }
}

async function loadDriverTrip(orderId) {
  const trip = await api(`/api/v1/mobile/driver/trips/${orderId}`);
  state.driver.selectedOrderId = orderId;
  state.driver.trip = trip;
  await loadDriverFmsContext();
  renderTripList();
  renderDriverTrip();
}

async function submitDriverStatus(action) {
  if (!state.driver.selectedOrderId) return;
  const payload = {
    action,
    deviceId: formValue(els.locationForm, "deviceId") || MODE_CONFIG.driver.defaultDeviceId,
    lat: numberOrUndefined(formValue(els.locationForm, "lat")),
    lon: numberOrUndefined(formValue(els.locationForm, "lon")),
    capturedAt: new Date().toISOString()
  };
  const result = await sendDriverMutation({
    label: `Статус ${action}`,
    path: `/api/v1/mobile/driver/trips/${state.driver.selectedOrderId}/status`,
    body: payload
  });
  if (result.queued) return;
  showToast("Статус отправлен");
  await loadDriverWorkspace(false);
}

async function submitDriverLocation() {
  if (!state.driver.selectedOrderId) return;
  const payload = {
    orderId: state.driver.selectedOrderId,
    deviceId: formValue(els.locationForm, "deviceId") || MODE_CONFIG.driver.defaultDeviceId,
    lat: numberOrUndefined(formValue(els.locationForm, "lat")),
    lon: numberOrUndefined(formValue(els.locationForm, "lon")),
    capturedAt: new Date().toISOString()
  };
  const result = await sendDriverMutation({
    label: "Координаты",
    path: "/api/v1/mobile/driver/location",
    body: payload
  });
  if (result.queued) return;
  showToast("Координаты отправлены");
  await loadDriverWorkspace(false);
}

async function submitDriverDocument() {
  if (!state.driver.selectedOrderId) return;
  const file = els.documentFile.files?.[0];
  if (!file) {
    showToast("Выберите файл");
    return;
  }
  const payload = {
    filename: file.name,
    documentType: formValue(els.documentForm, "documentType"),
    comment: formValue(els.documentForm, "comment"),
    contentType: formValue(els.documentForm, "contentType") || file.type || "application/octet-stream",
    byteSize: file.size,
    base64: await fileToBase64(file),
    capturedAt: new Date().toISOString()
  };
  const result = await sendDriverMutation({
    label: `Документ ${payload.documentType || file.name}`,
    path: `/api/v1/mobile/driver/trips/${state.driver.selectedOrderId}/documents/photos`,
    body: payload
  });
  if (result.queued) {
    els.documentForm.reset();
    els.documentFileMeta.textContent = "Файл поставлен в очередь";
    return;
  }
  els.documentForm.reset();
  els.documentFileMeta.textContent = "Файл не выбран";
  showToast("Документ прикреплён");
  await loadDriverTrip(state.driver.selectedOrderId);
}

async function submitDriverChat() {
  if (!state.driver.selectedOrderId) return;
  const body = formValue(els.chatForm, "body");
  if (!body) return;
  const result = await sendDriverMutation({
    label: "Сообщение в чат",
    path: `/api/v1/mobile/driver/trips/${state.driver.selectedOrderId}/chat`,
    body: { body }
  });
  els.chatForm.reset();
  if (result.queued) return;
  await loadDriverTrip(state.driver.selectedOrderId);
}

async function loadDriverPushNotifications() {
  const response = await api("/api/v1/mobile/driver/push/notifications");
  state.driver.pushNotifications = response.data || [];
  renderPushNotifications();
}

async function loadDriverFmsContext() {
  const trip = state.driver.trip;
  const vehicleId = trip?.vehicle?.id;
  if (!vehicleId) {
    state.driver.fms = { readiness: null, requests: [], works: [], evidence: [] };
    return;
  }
  const params = new URLSearchParams();
  if (trip.order?.plannedStartAt) params.set("from", trip.order.plannedStartAt);
  if (trip.order?.plannedEndAt) params.set("to", trip.order.plannedEndAt);
  const query = params.toString();
  const [readiness, requests, works, evidence] = await Promise.all([
    api(`/api/v1/fms/vehicles/${vehicleId}/readiness${query ? `?${query}` : ""}`),
    api(`/api/v1/fms/driver-requests?vehicleId=${encodeURIComponent(vehicleId)}`),
    api(`/api/v1/fms/service-works?vehicleId=${encodeURIComponent(vehicleId)}`),
    api(`/api/v1/fms/readiness-evidence?vehicleId=${encodeURIComponent(vehicleId)}`)
  ]);
  state.driver.fms = {
    readiness,
    requests: requests.data || [],
    works: works.data || [],
    evidence: evidence.data || []
  };
}

async function registerDriverPush() {
  const token = `web-${Date.now()}`;
  await api("/api/v1/mobile/driver/push/register", {
    method: "POST",
    body: {
      deviceId: MODE_CONFIG.driver.defaultDeviceId,
      platform: "web",
      token
    }
  });
  showToast("Push зарегистрирован");
  await loadDriverPushNotifications();
}

async function submitDriverFmsRequest() {
  const trip = state.driver.trip;
  const vehicleId = trip?.vehicle?.id;
  if (!vehicleId) {
    showToast("У рейса нет назначенной машины");
    return;
  }
  const payload = {
    vehicleId,
    driverId: trip.driver?.id,
    requestType: formValue(els.driverFmsRequestForm, "requestType"),
    severity: formValue(els.driverFmsRequestForm, "severity"),
    description: formValue(els.driverFmsRequestForm, "description")
  };
  if (!payload.description) {
    showToast("Добавьте описание");
    return;
  }
  const result = await sendDriverMutation({
    label: `FMS request ${payload.requestType}`,
    path: "/api/v1/fms/driver-requests",
    body: payload
  });
  els.driverFmsRequestForm.reset();
  if (result.queued) return;
  showToast("FMS заявка отправлена");
  await loadDriverTrip(state.driver.selectedOrderId);
}

async function submitDriverFmsEvidence() {
  const trip = state.driver.trip;
  const vehicleId = trip?.vehicle?.id;
  if (!vehicleId) {
    showToast("У рейса нет назначенной машины");
    return;
  }
  const file = els.driverFmsEvidenceFile.files?.[0];
  const summary = formValue(els.driverFmsEvidenceForm, "summary");
  if (!summary) {
    showToast("Добавьте комментарий");
    return;
  }
  const payload = {
    vehicleId,
    sourceType: formValue(els.driverFmsEvidenceForm, "sourceType") || "manual",
    evidenceType: formValue(els.driverFmsEvidenceForm, "evidenceType") || (file ? "photo" : "note"),
    summary,
    filename: file?.name,
    contentType: file?.type || (file ? "application/octet-stream" : undefined),
    byteSize: file?.size,
    base64: file ? await fileToBase64(file) : undefined
  };
  const result = await sendDriverMutation({
    label: "Подтверждение готовности техники",
    path: "/api/v1/fms/readiness-evidence",
    body: payload
  });
  els.driverFmsEvidenceForm.reset();
  els.driverFmsEvidenceMeta.textContent = result.queued ? "Файл поставлен в очередь" : "Файл не выбран";
  if (result.queued) return;
  showToast("Подтверждение отправлено");
  await loadDriverTrip(state.driver.selectedOrderId);
}

async function submitDriverFmsServicePointEvent() {
  const trip = state.driver.trip;
  const vehicleId = trip?.vehicle?.id;
  if (!vehicleId) {
    showToast("У рейса нет назначенной машины");
    return;
  }
  const payload = {
    vehicleId,
    serviceWorkId: formValue(els.driverFmsServicePointForm, "serviceWorkId") || undefined,
    eventType: formValue(els.driverFmsServicePointForm, "eventType"),
    servicePoint: formValue(els.driverFmsServicePointForm, "servicePoint") || undefined,
    notes: formValue(els.driverFmsServicePointForm, "notes") || undefined
  };
  const result = await sendDriverMutation({
    label: `Событие эксплуатации ${payload.eventType}`,
    path: "/api/v1/fms/service-point-events",
    body: payload
  });
  els.driverFmsServicePointForm.reset();
  if (result.queued) return;
  showToast("Событие сервиса отправлено");
  await loadDriverTrip(state.driver.selectedOrderId);
}

async function sendDriverMutation(input) {
  const mutation = {
    id: createClientId("queue"),
    mode: "driver",
    path: input.path,
    method: "POST",
    body: input.body,
    label: input.label,
    idempotencyKey: createClientId("idem"),
    createdAt: new Date().toISOString()
  };

  if (!navigator.onLine) {
    enqueueMutation(mutation);
    showToast(`${input.label}: сохранено в очередь`);
    return { queued: true };
  }

  try {
    const result = await api(mutation.path, {
      method: mutation.method,
      body: mutation.body,
      headers: { "idempotency-key": mutation.idempotencyKey },
      mode: "driver"
    });
    return { queued: false, result };
  } catch (error) {
    if (isNetworkError(error)) {
      enqueueMutation(mutation);
      showToast(`${input.label}: сеть недоступна, операция поставлена в очередь`);
      return { queued: true };
    }
    throw error;
  }
}

function enqueueMutation(mutation) {
  state.queue.push(mutation);
  persistQueue();
  updateQueueUi();
}

async function flushQueuedMutations(options = {}) {
  if (state.queue.length === 0) {
    if (!options.silent) showToast("Очередь пуста");
    return;
  }
  let sent = 0;
  const remaining = [];
  for (const item of state.queue) {
    const session = currentSession(item.mode);
    if (!session) {
      remaining.push(item);
      continue;
    }
    try {
      await api(item.path, {
        method: item.method,
        body: item.body,
        mode: item.mode,
        headers: { "idempotency-key": item.idempotencyKey }
      });
      sent += 1;
    } catch (error) {
      if (isNetworkError(error)) {
        remaining.push(item, ...state.queue.slice(state.queue.indexOf(item) + 1));
        break;
      }
      remaining.push(item, ...state.queue.slice(state.queue.indexOf(item) + 1));
      if (!options.silent) showToast(`Очередь остановлена: ${localizeInterfaceError(error)}`);
      break;
    }
  }
  state.queue = dedupeQueue(remaining);
  persistQueue();
  updateQueueUi();
  if (sent > 0 && !options.silent) showToast(`Синхронизировано ${sent}`);
  if (state.mode === "driver" && currentSession()) {
    await loadDriverWorkspace(false);
  }
}

function dedupeQueue(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = `${item.idempotencyKey}:${item.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function loadLogistWorkspace() {
  const [workspace, fms] = await Promise.all([
    api("/api/v1/mobile/logist/workspace"),
    api("/api/v1/fms/workspace")
  ]);
  state.logist.workspace = workspace;
  state.logist.fms = fms;
  renderLogistWorkspace();
  if (!state.logist.chatScopeId && workspace.riskTrips[0]?.order?.id) {
    await openLogistChat("order", workspace.riskTrips[0].order.id, true);
  }
}

async function openLogistChat(scopeType, scopeId, silent = false) {
  if (!scopeId) {
    if (!silent) showToast("Укажите scope");
    return;
  }
  const query = scopeType === "driver"
    ? `driverId=${encodeURIComponent(scopeId)}`
    : `orderId=${encodeURIComponent(scopeId)}`;
  const chat = await api(`/api/v1/mobile/logist/chat?${query}`);
  state.logist.chat = chat;
  state.logist.chatScopeType = scopeType;
  state.logist.chatScopeId = scopeId;
  els.logistChatScopeType.value = scopeType;
  els.logistChatScopeId.value = scopeId;
  renderLogistChat();
}

async function submitLogistChat() {
  const body = formValue(els.logistChatForm, "body");
  if (!body || !state.logist.chatScopeId) return;
  const payload = state.logist.chatScopeType === "driver"
    ? { driverId: state.logist.chatScopeId, body }
    : { orderId: state.logist.chatScopeId, body };
  await api("/api/v1/mobile/logist/chat", {
    method: "POST",
    body: payload
  });
  els.logistChatForm.reset();
  await openLogistChat(state.logist.chatScopeType, state.logist.chatScopeId, true);
  await loadLogistWorkspace();
}

async function closeLogistIncident(incidentId) {
  await api(`/api/v1/mobile/logist/incidents/${incidentId}/close`, {
    method: "POST",
    body: { reason: "Closed from mobile logist workspace" }
  });
  showToast("Инцидент закрыт");
  await loadLogistWorkspace();
}

async function closeLogistTask(taskId) {
  await api(`/api/v1/mobile/logist/tasks/${taskId}/close`, {
    method: "POST",
    body: { reason: "Closed from mobile logist workspace" }
  });
  showToast("Задача закрыта");
  await loadLogistWorkspace();
}

async function loadManagerWorkspace() {
  const [workspace, fms] = await Promise.all([
    api("/api/v1/mobile/manager/workspace"),
    api("/api/v1/fms/workspace")
  ]);
  state.manager.workspace = workspace;
  state.manager.fms = fms;
  renderManagerWorkspace();
}

async function logoutCurrentMode() {
  await shellRequest("/__shell/mobile/logout", {
    method: "POST",
    body: { mode: state.mode }
  });
  clearModeSession(state.mode);
}

function clearModeSession(mode) {
  delete state.sessions[mode];
  resetModeWorkspace(mode);
  if (mode === state.mode) setSignedIn(false);
}

function resetModeWorkspace(mode) {
  if (mode === "driver") {
    state.driver = {
      trips: [],
      selectedOrderId: null,
      trip: null,
      pushNotifications: [],
      fms: { readiness: null, requests: [], works: [], evidence: [] }
    };
    renderTripList();
    renderDriverTrip();
    renderPushNotifications();
    return;
  }
  if (mode === "logist") {
    state.logist = { workspace: null, chat: null, chatScopeType: "order", chatScopeId: "", fms: null };
    renderLogistWorkspace();
    renderLogistChat();
    return;
  }
  state.manager = { workspace: null, fms: null };
  renderManagerWorkspace();
}

function renderTripList() {
  els.tripCount.textContent = String(state.driver.trips.length);
  els.tripList.innerHTML = "";
  if (state.driver.trips.length === 0) {
    els.tripList.innerHTML = '<div class="empty">Нет назначенных рейсов</div>';
    return;
  }
  state.driver.trips.forEach((trip) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `trip-button${trip.order.id === state.driver.selectedOrderId ? " active" : ""}`;
    button.innerHTML = `
      <strong>${escapeHtml(trip.order.number)}</strong>
      <small>${escapeHtml(trip.order.status)} · ${escapeHtml(trip.nextPoint?.addressText || "Маршрут не задан")}</small>
    `;
    button.addEventListener("click", () => loadDriverTrip(trip.order.id).catch(handleRequestError));
    els.tripList.appendChild(button);
  });
}

function renderDriverTrip() {
  const trip = state.driver.trip;
  const hasTrip = Boolean(trip);
  els.driverEmptyState.classList.toggle("hidden", hasTrip);
  els.driverTripDetail.classList.toggle("hidden", !hasTrip);
  if (!trip) {
    renderDriverFms();
    return;
  }

  els.tripNumber.textContent = trip.order.number;
  els.tripTitle.textContent = trip.order.cargo?.name || "Груз";
  els.tripStatus.textContent = trip.order.status;
  els.vehicleLabel.textContent = trip.vehicle?.plateNumber || "-";
  els.nextPointLabel.textContent = trip.nextPoint?.addressText || "-";
  els.etaLabel.textContent = formatEta(trip.executionSummary?.latestEta);
  els.incidentCount.textContent = String(trip.executionSummary?.openIncidents?.length || 0);
  setLink(els.googleMapsLink, trip.navigationLinks?.googleMaps);
  setLink(els.yandexLink, trip.navigationLinks?.yandexNavigator);
  renderIncidentList(trip.executionSummary?.openIncidents || []);
  renderDocumentList(trip.documentPhotos || []);
  renderChatList(els.chatList, trip.chatMessages || [], "Сообщений нет");
  renderDriverFms();
}

function renderDriverFms() {
  const readiness = state.driver.fms.readiness;
  const works = state.driver.fms.works || [];
  const requests = state.driver.fms.requests || [];
  const evidence = state.driver.fms.evidence || [];
  const selectedWork = els.driverFmsServiceWorkId.value;

  els.driverFmsStatus.textContent = readiness?.status || "-";
  els.driverFmsStatus.className = `status-pill ${readiness?.readyForAssignment ? "status-info" : "status-neutral"}`;
  els.driverFmsSummary.textContent = readiness
    ? `${readiness.reason || "Машина готова"}${readiness.blockers?.length ? ` · ${readiness.blockers.join("; ")}` : ""}`
    : "Нет данных эксплуатации";

  els.driverFmsRequests.innerHTML = "";
  if (requests.length === 0) {
    els.driverFmsRequests.innerHTML = '<div class="note">Заявок в сервис нет</div>';
  } else {
    requests.slice(0, 5).forEach((item) => {
      els.driverFmsRequests.appendChild(renderListItem(`
        <strong>${escapeHtml(item.requestType)}</strong>
        <p>${escapeHtml(item.description)}</p>
        <small>${escapeHtml(item.status)} · ${escapeHtml(item.severity)}</small>
      `));
    });
  }

  els.driverFmsWorks.innerHTML = "";
  if (works.length === 0) {
    els.driverFmsWorks.innerHTML = '<div class="note">Сервисные работы не назначены</div>';
  } else {
    works.slice(0, 5).forEach((item) => {
      els.driverFmsWorks.appendChild(renderListItem(`
        <strong>${escapeHtml(item.servicePoint || item.type)}</strong>
        <p>${escapeHtml(item.status)}</p>
        <small>${formatDateTime(item.startedAt || item.createdAt)}</small>
      `));
    });
  }

  els.driverFmsServiceWorkId.innerHTML = `<option value="">Не выбран</option>${works.map((item) => `
    <option value="${item.id}">${escapeHtml(`${item.servicePoint || item.type} · ${item.status}`)}</option>
  `).join("")}`;
  if (selectedWork && works.some((item) => item.id === selectedWork)) {
    els.driverFmsServiceWorkId.value = selectedWork;
  }

  if (evidence.length > 0 && !readiness?.readyForAssignment) {
    els.driverFmsSummary.textContent += ` · подтверждений ${evidence.length}`;
  }
}

function renderIncidentList(incidents) {
  els.incidentList.innerHTML = "";
  if (incidents.length === 0) {
    els.incidentList.innerHTML = '<div class="note">Открытых инцидентов нет</div>';
    return;
  }
  incidents.forEach((incident) => {
    els.incidentList.appendChild(renderListItem(`
      <strong>${escapeHtml(incident.type)}</strong>
      <p>${escapeHtml(incident.description)}</p>
      <small>${escapeHtml(incident.severity)} · ${formatDateTime(incident.openedAt)}</small>
    `));
  });
}

function renderDocumentList(items) {
  els.documentList.innerHTML = "";
  if (items.length === 0) {
    els.documentList.innerHTML = '<div class="note">Документы ещё не прикреплялись</div>';
    return;
  }
  items.forEach((item) => {
    els.documentList.appendChild(renderListItem(`
      <strong>${escapeHtml(item.documentType)}</strong>
      <p>${escapeHtml(item.file?.filename || item.filename)}</p>
      <small>${formatBytes(item.byteSize)} · ${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function renderPushNotifications() {
  els.pushCount.textContent = String(state.driver.pushNotifications.length);
  els.pushList.innerHTML = "";
  if (state.driver.pushNotifications.length === 0) {
    els.pushList.innerHTML = '<div class="note">Push пока нет</div>';
    return;
  }
  state.driver.pushNotifications.slice(0, 10).forEach((item) => {
    els.pushList.appendChild(renderListItem(`
      <strong>${escapeHtml(item.title)}</strong>
      <p>${escapeHtml(item.body)}</p>
      <small>${escapeHtml(item.status)} · ${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function renderLogistWorkspace() {
  const workspace = state.logist.workspace;
  const fms = state.logist.fms;
  els.logistIncidentCount.textContent = String(workspace?.incidents?.length || 0);
  els.logistTaskCount.textContent = String(workspace?.openTasks?.length || 0);
  els.logistInboxCount.textContent = String(workspace?.unreadInboxCount || 0);
  els.logistNotificationCount.textContent = String(workspace?.unreadNotificationCount || 0);
  els.logistGeneratedAt.textContent = workspace?.generatedAt ? formatDateTime(workspace.generatedAt) : "";
  els.logistFmsGeneratedAt.textContent = fms?.generatedAt ? formatDateTime(fms.generatedAt) : "";
  els.logistIncidentList.innerHTML = "";
  els.logistRiskList.innerHTML = "";
  els.logistTaskList.innerHTML = "";
  els.logistInboxList.innerHTML = "";
  els.logistNotificationList.innerHTML = "";
  els.logistFmsSummary.innerHTML = "";
  els.logistFmsBlocked.innerHTML = "";
  els.logistFmsWorks.innerHTML = "";

  if (!workspace) {
    els.logistIncidentList.innerHTML = '<div class="empty">Нет данных</div>';
    return;
  }

  if (workspace.incidents.length === 0) {
    els.logistIncidentList.innerHTML = '<div class="note">Открытых инцидентов нет</div>';
  } else {
    workspace.incidents.forEach((item) => {
      const node = renderListItem(`
        <strong>${escapeHtml(item.incident.type)} · ${escapeHtml(item.order?.number || "Без заказа")}</strong>
        <p>${escapeHtml(item.incident.description)}</p>
        <small>severity ${escapeHtml(item.incident.severity)} · unread ${item.unreadChatCount} · tasks ${item.openTaskCount}</small>
      `);
      node.appendChild(renderActionRow([
        actionButton("Чат", () => openOrderChatFromCard(item.order?.id)),
        actionButton("Закрыть", () => closeLogistIncident(item.incident.id).catch(handleRequestError))
      ]));
      els.logistIncidentList.appendChild(node);
    });
  }

  if (workspace.riskTrips.length === 0) {
    els.logistRiskList.innerHTML = '<div class="note">Рисковых рейсов нет</div>';
  } else {
    workspace.riskTrips.forEach((item) => {
      const node = renderListItem(`
        <strong>${escapeHtml(item.order.number)}</strong>
        <p>${escapeHtml(item.driver?.fullName || "Водитель не назначен")} · ${escapeHtml(item.vehicle?.plateNumber || "ТС не назначено")}</p>
        <small>${formatEta(item.latestEta)} · инциденты ${item.openIncidents.length} · задачи ${item.openTaskCount}</small>
      `);
      node.appendChild(renderActionRow([
        actionButton("Чат", () => openOrderChatFromCard(item.order.id))
      ]));
      els.logistRiskList.appendChild(node);
    });
  }

  if (workspace.openTasks.length === 0) {
    els.logistTaskList.innerHTML = '<div class="note">Открытых задач нет</div>';
  } else {
    workspace.openTasks.forEach((task) => {
      const node = renderListItem(`
        <strong>${escapeHtml(task.title)}</strong>
        <p>${escapeHtml(task.body)}</p>
        <small>${escapeHtml(task.code)} · ${escapeHtml(task.priority)} · ${formatDateTime(task.createdAt)}</small>
      `);
      node.appendChild(renderActionRow([
        actionButton("Закрыть", () => closeLogistTask(task.id).catch(handleRequestError))
      ]));
      els.logistTaskList.appendChild(node);
    });
  }

  renderDeliveryList(els.logistInboxList, workspace.inbox, "Входящих нет");
  renderNotificationList(els.logistNotificationList, workspace.notifications, "Уведомлений нет");

  if (!fms) {
    els.logistFmsSummary.innerHTML = '<div class="note">Блок эксплуатации недоступен</div>';
    return;
  }

  [
    `Техника с блокировкой: ${fms.summary?.blockedVehicles || 0}`,
    `Активные сервисные работы: ${fms.summary?.activeServiceWorks || 0}`,
    `Открытые заявки водителей: ${fms.summary?.openDriverRequests || 0}`,
    `Запретов на выпуск: ${fms.summary?.releaseBlocked || 0}`
  ].forEach((line) => {
    els.logistFmsSummary.appendChild(renderListItem(`<strong>${escapeHtml(line)}</strong>`));
  });

  const blockedReadiness = (fms.readiness || []).filter((item) => !item.readyForAssignment).slice(0, 6);
  if (blockedReadiness.length === 0) {
    els.logistFmsBlocked.innerHTML = '<div class="note">Готовность техники без блокировок</div>';
  } else {
    blockedReadiness.forEach((item) => {
      els.logistFmsBlocked.appendChild(renderListItem(`
        <strong>${escapeHtml(item.vehicleId)}</strong>
        <p>${escapeHtml(item.reason || "Без причины")}</p>
        <small>${escapeHtml((item.blockers || []).join("; "))}</small>
      `));
    });
  }

  const activeWorks = (fms.serviceWorks || []).filter((item) => !["completed", "cancelled"].includes(item.status)).slice(0, 6);
  if (activeWorks.length === 0) {
    els.logistFmsWorks.innerHTML = '<div class="note">Активных service works нет</div>';
  } else {
    activeWorks.forEach((item) => {
      els.logistFmsWorks.appendChild(renderListItem(`
        <strong>${escapeHtml(item.vehicleId)}</strong>
        <p>${escapeHtml(item.servicePoint || item.type)}</p>
        <small>${escapeHtml(item.status)} · ${formatDateTime(item.startedAt || item.createdAt)}</small>
      `));
    });
  }
}

function renderLogistChat() {
  const chat = state.logist.chat;
  els.logistChatScopeLabel.textContent = state.logist.chatScopeId
    ? `${state.logist.chatScopeType === "driver" ? "водитель" : "заявка"}: ${state.logist.chatScopeId}`
    : "область не выбрана";
  if (!chat) {
    els.logistChatList.innerHTML = '<div class="note">Откройте переписку по заявке или водителю</div>';
    return;
  }
  renderChatList(els.logistChatList, chat.messages || [], "Сообщений нет");
}

function renderManagerWorkspace() {
  const workspace = state.manager.workspace;
  const fms = state.manager.fms;
  els.managerActiveOrders.textContent = String(workspace?.kpi?.activeOrders || 0);
  els.managerDelayedTrips.textContent = String(workspace?.kpi?.delayedTrips || 0);
  els.managerOpenIncidents.textContent = String(workspace?.kpi?.openIncidents || 0);
  els.managerCompletedOrders.textContent = String(workspace?.kpi?.completedOrders || 0);
  els.managerRevenue.textContent = formatMoney(workspace?.kpi?.revenueAmount || 0);
  els.managerMargin.textContent = formatMoney(workspace?.kpi?.marginAmount || 0);
  els.managerReceivable.textContent = formatMoney(workspace?.kpi?.receivableAmount || 0);
  els.managerConnected.textContent = String(workspace?.fleet?.connectedVehicles || 0);
  els.managerFleet.innerHTML = "";
  els.managerCriticalTrips.innerHTML = "";
  els.managerFmsSummary.innerHTML = "";
  els.managerWeeklySummary.textContent = workspace?.weeklySummary || "Нет данных";

  if (!workspace) {
    els.managerFleet.innerHTML = '<div class="empty">Нет данных</div>';
    return;
  }

  const fleet = workspace.fleet;
  [
    `Всего ТС: ${fleet.totalVehicles}`,
    `На связи: ${fleet.connectedVehicles}`,
    `Через мобильный канал: ${fleet.mobileFallbackVehicles}`,
    `Не на связи или с ошибками: ${fleet.offlineVehicles}`,
    `Активные рейсы: ${fleet.activeTrips}`
  ].forEach((line) => {
    els.managerFleet.appendChild(renderListItem(`<strong>${escapeHtml(line)}</strong>`));
  });

  if (workspace.criticalTrips.length === 0) {
    els.managerCriticalTrips.innerHTML = '<div class="note">Критических рейсов нет</div>';
    return;
  }
  workspace.criticalTrips.forEach((trip) => {
    els.managerCriticalTrips.appendChild(renderListItem(`
      <strong>${escapeHtml(trip.order.number)}</strong>
      <p>${escapeHtml(trip.driver?.fullName || "Водитель не назначен")} · ${escapeHtml(trip.vehicle?.plateNumber || "ТС не назначено")}</p>
      <small>${formatEta(trip.latestEta)} · инциденты ${trip.openIncidents.length} · дебиторка ${formatMoney(trip.receivableAmount)}</small>
    `));
  });

  if (!fms) {
    els.managerFmsSummary.innerHTML = '<div class="note">Блок эксплуатации недоступен</div>';
    return;
  }

  const blocked = (fms.readiness || []).filter((item) => !item.readyForAssignment);
  if (blocked.length === 0) {
    els.managerFmsSummary.innerHTML = '<div class="note">Все машины готовы к назначению</div>';
    return;
  }

  blocked.slice(0, 8).forEach((item) => {
    els.managerFmsSummary.appendChild(renderListItem(`
      <strong>${escapeHtml(item.vehicleId)}</strong>
      <p>${escapeHtml(item.reason || "Без причины")}</p>
      <small>${escapeHtml((item.blockers || []).join("; "))}</small>
    `));
  });
}

function renderDeliveryList(container, items, emptyText) {
  container.innerHTML = "";
  if (!items || items.length === 0) {
    container.innerHTML = `<div class="note">${escapeHtml(emptyText)}</div>`;
    return;
  }
  items.forEach((item) => {
    container.appendChild(renderListItem(`
      <strong>${escapeHtml(item.title)}</strong>
      <p>${escapeHtml(item.body)}</p>
      <small>${escapeHtml(item.channel)} · ${escapeHtml(item.status)} · ${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function renderNotificationList(container, items, emptyText) {
  container.innerHTML = "";
  if (!items || items.length === 0) {
    container.innerHTML = `<div class="note">${escapeHtml(emptyText)}</div>`;
    return;
  }
  items.forEach((item) => {
    container.appendChild(renderListItem(`
      <strong>${escapeHtml(item.title)}</strong>
      <p>${escapeHtml(item.body)}</p>
      <small>${escapeHtml(item.type)} · ${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function renderChatList(container, items, emptyText) {
  container.innerHTML = "";
  if (!items || items.length === 0) {
    container.innerHTML = `<div class="note">${escapeHtml(emptyText)}</div>`;
    return;
  }
  items.forEach((item) => {
    container.appendChild(renderListItem(`
      <strong>${escapeHtml(item.authorRole || "system")}</strong>
      <p>${escapeHtml(item.body)}</p>
      <small>${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function renderActionRow(actions) {
  const row = document.createElement("div");
  row.className = "button-row";
  actions.forEach((node) => row.appendChild(node));
  return row;
}

function actionButton(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function renderListItem(html) {
  const node = document.createElement("div");
  node.className = "list-item";
  node.innerHTML = html;
  return node;
}

function updateQueueUi() {
  const queue = state.queue.filter((item) => item.mode === "driver");
  const visible = state.mode === "driver";
  els.queueBadge.classList.toggle("hidden", !visible);
  els.queueBadge.textContent = `Очередь ${queue.length}`;
  els.queueCount.textContent = String(queue.length);
  els.queueList.innerHTML = "";
  if (queue.length === 0) {
    els.queueList.innerHTML = '<div class="note">Очередь пуста</div>';
    return;
  }
  queue.forEach((item) => {
    els.queueList.appendChild(renderListItem(`
      <strong>${escapeHtml(item.label)}</strong>
      <p>${escapeHtml(item.path)}</p>
      <small>${formatDateTime(item.createdAt)}</small>
    `));
  });
}

function updateNetworkStatus() {
  const online = navigator.onLine;
  els.networkStatus.textContent = online ? "онлайн" : "офлайн";
  els.networkStatus.classList.toggle("status-info", online);
  els.networkStatus.classList.toggle("status-neutral", !online);
}

async function openOrderChatFromCard(orderId) {
  if (!orderId) return;
  await openLogistChat("order", orderId);
}

async function api(path, options = {}) {
  const mode = options.mode || state.mode;
  const headers = {
    ...(options.body ? { "content-type": "application/json" } : {}),
    ...(mode ? { "x-liner31-crm-mobile-mode": mode } : {}),
    ...(options.headers || {})
  };
  const response = await fetch(path, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    credentials: "same-origin"
  });
  const text = await response.text();
  const data = parseResponsePayload(text, response);
  if (response.status === 401 && !options.skipAuth) {
    clearModeSession(mode);
  }
  if (!response.ok) {
    const message = data?.error?.message || "Ошибка запроса";
    const error = new Error(message);
    error.code = data?.error?.code;
    error.status = response.status;
    error.payload = data;
    throw error;
  }
  return data;
}

function loadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function persistQueue() {
  localStorage.setItem(STORAGE_KEYS.queue, JSON.stringify(state.queue));
}

function clearLegacySessionStorage() {
  localStorage.removeItem(STORAGE_KEYS.legacySessions);
}

async function syncShellSessions() {
  const sessions = await shellRequest("/__shell/mobile/sessions");
  state.sessions = {
    driver: sessions?.driver || null,
    logist: sessions?.logist || null,
    manager: sessions?.manager || null
  };
}

async function shellRequest(path, options = {}) {
  const response = await fetch(path, {
    method: options.method || "GET",
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    credentials: "same-origin"
  });
  const text = await response.text();
  const data = parseResponsePayload(text, response);
  if (!response.ok) {
    const message = data?.error?.message || "Ошибка запроса";
    const error = new Error(message);
    error.code = data?.error?.code;
    error.status = response.status;
    error.payload = data;
    throw error;
  }
  return data;
}

function parseResponsePayload(raw, response) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return {
      error: {
        code: response.ok ? "RESPONSE_INVALID" : "REQUEST_FAILED",
        message: response.ok ? "Сервер вернул ответ в неожиданном формате." : fallbackRequestMessage(response.status)
      }
    };
  }
}

function fallbackRequestMessage(status) {
  if (status === 401) return "Войдите в систему заново.";
  if (status === 403) return "Недостаточно прав для этого действия.";
  if (status === 404) return "Нужная запись не найдена.";
  if (status === 413) return "В запросе слишком много данных.";
  if (status >= 500) return "Сервер не смог выполнить запрос. Попробуйте еще раз.";
  return "Не удалось выполнить запрос.";
}

function formValue(form, name) {
  return new FormData(form).get(name)?.toString().trim() || "";
}

function numberOrUndefined(value) {
  if (!value) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function setLink(element, href) {
  if (!href) {
    element.classList.add("hidden");
    element.removeAttribute("href");
    return;
  }
  element.href = href;
  element.classList.remove("hidden");
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      resolve(value.includes(",") ? value.split(",")[1] : value);
    };
    reader.readAsDataURL(file);
  });
}

function createClientId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU");
}

function formatEta(eta) {
  if (!eta) return "ETA unknown";
  const risk = eta.riskLevel || "unknown";
  if (!eta.etaAt) return risk;
  return `${formatDateTime(eta.etaAt)} · ${risk}`;
}

function formatMoney(value) {
  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.add("hidden"), 2600);
}

function isNetworkError(error) {
  return error instanceof TypeError || /fetch/i.test(String(error?.message || ""));
}

function handleRequestError(error) {
  showToast(localizeInterfaceError(error));
}

function localizeInterfaceError(error) {
  const message = error instanceof Error ? error.message : String(error || "");
  const code = error?.payload?.error?.code || error?.code || "";
  const status = Number(error?.status || error?.payload?.error?.statusCode || 0);
  const normalized = message.trim();
  const codeMessages = {
    AUTH_FAILED: "Неверный логин или пароль.",
    RATE_LIMITED: "Слишком много попыток. Подождите и попробуйте еще раз.",
    MOBILE_DRIVER_ROLE_REQUIRED: "Для входа нужен доступ водителя.",
    MOBILE_LOGIST_ROLE_REQUIRED: "Для входа нужен доступ логиста.",
    MOBILE_MANAGER_ROLE_REQUIRED: "Для входа нужен доступ руководителя.",
    ORDER_NOT_FOUND: "Заявка не найдена.",
    DRIVER_NOT_FOUND: "Водитель не найден.",
    VEHICLE_NOT_FOUND: "Машина не найдена."
  };
  if (codeMessages[code]) return codeMessages[code];
  if (/invalid credentials|auth failed/i.test(normalized)) return "Неверный логин или пароль.";
  if (/missing permission|permission|forbidden|not allowed/i.test(normalized)) return "Недостаточно прав для этого действия.";
  if (/not found/i.test(normalized)) return "Нужная запись не найдена.";
  if (/expired|revoked/i.test(normalized)) return "Срок действия истек. Войдите заново.";
  if (/disabled|blocked|suspended/i.test(normalized)) return "Действие сейчас недоступно.";
  if (/(^|\s)([\w.]+\s+)?is required|must be|required|invalid|cannot|failed/i.test(normalized)) {
    return "Проверьте заполненные поля и повторите действие.";
  }
  if (status === 400) return "Проверьте заполненные поля и повторите действие.";
  if (status === 401) return "Войдите в систему заново.";
  if (status === 403) return "Недостаточно прав для этого действия.";
  if (status === 404) return "Нужная запись не найдена.";
  if (status === 409) return "Действие конфликтует с текущими данными. Обновите экран и попробуйте еще раз.";
  if (status >= 500) return "Сервер не смог выполнить запрос. Попробуйте еще раз.";
  if (!/[а-яё]/i.test(normalized) && /[a-z]/i.test(normalized)) return "Не удалось выполнить действие. Проверьте данные и попробуйте еще раз.";
  return normalized || "Ошибка";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
