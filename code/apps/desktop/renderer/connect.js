const statusBox = document.querySelector("#status");
const openButton = document.querySelector("#open-button");
const clearSessionButton = document.querySelector("#clear-session-button");
const offlineButton = document.querySelector("#offline-button");
const updatesButton = document.querySelector("#updates-button");

const desktop = window.liner31CrmDesktop;
const autoOpenRequested = new URLSearchParams(window.location.search).get("autoOpen") === "1";

openButton.addEventListener("click", async () => {
  await openCabinet();
});

clearSessionButton.addEventListener("click", async () => {
  await clearSession();
});

offlineButton.addEventListener("click", async () => {
  await desktop.openOfflineCache();
});

updatesButton.addEventListener("click", async () => {
  await checkUpdates();
});

loadInitialConfig();

async function loadInitialConfig() {
  setBusy(true, "Запускаем кабинет...");
  try {
    const config = await desktop.getConfig();
    renderInitialStatus(config);
  } catch (error) {
    setStatus("error", messageFrom(error));
  } finally {
    setBusy(false);
  }

  if (autoOpenRequested) {
    await openCabinet();
  }
}

async function openCabinet() {
  setBusy(true, "Открываем рабочий кабинет...");
  try {
    const result = await desktop.openWeb();
    if (!result.ok) {
      setStatus("error", friendlyConnectionMessage(result));
    }
  } catch (error) {
    setStatus("error", messageFrom(error));
  } finally {
    setBusy(false);
  }
}

async function clearSession() {
  setBusy(true, "Выходим из аккаунта...");
  try {
    await desktop.clearSession();
  } catch (error) {
    setStatus("error", messageFrom(error));
  } finally {
    setBusy(false);
  }
}

async function checkUpdates() {
  setBusy(true, "Проверяем обновления...");
  try {
    const status = await desktop.checkUpdates();
    setStatus(status.state === "error" ? "error" : "success", friendlyUpdateMessage(status));
  } catch (error) {
    setStatus("error", messageFrom(error));
  } finally {
    setBusy(false);
  }
}

function setBusy(isBusy, text) {
  openButton.disabled = isBusy;
  clearSessionButton.disabled = isBusy;
  offlineButton.disabled = isBusy;
  updatesButton.disabled = isBusy;
  if (text) {
    setStatus("pending", text);
  }
}

function renderInitialStatus(config) {
  if (!config.offline?.available) {
    setStatus("idle", "Кабинет скоро откроется. Если окно входа не появилось, нажмите «Открыть кабинет».");
    return;
  }

  const fetched = new Date(config.offline.fetchedAt).toLocaleString("ru-RU");
  setStatus(
    "success",
    `Есть сохраненные данные от ${fetched}: заявок ${config.offline.counts.orders}, документов ${config.offline.counts.documents}.`
  );
}

function setStatus(kind, text) {
  statusBox.className = `status ${kind}`;
  statusBox.textContent = text;
}

function messageFrom(error) {
  if (error instanceof Error) return error.message;
  return "Не удалось выполнить действие.";
}

function friendlyConnectionMessage(result) {
  const code = result?.code;
  if (code === "SERVER_NOT_FOUND") {
    return "Кабинет не запустился. Закройте приложение и откройте его снова либо нажмите «Открыть кабинет».";
  }
  if (code === "HEALTH_FAILED") {
    return "Кабинет запускается дольше обычного. Попробуйте открыть его еще раз через несколько секунд.";
  }
  if (code === "API_CONTRACT_FAILED" || code === "API_CONTRACT_INVALID") {
    return "Эта версия кабинета не подходит для установленного приложения. Проверьте обновления.";
  }
  if (code === "WEB_UI_NOT_FOUND") {
    return "Рабочий кабинет пока не открылся. Попробуйте еще раз через несколько секунд.";
  }
  return result?.message || "Не удалось открыть кабинет. Попробуйте еще раз.";
}

function friendlyUpdateMessage(status) {
  if (status?.state === "available" && status.updateInfo?.version) {
    return `Доступна версия ${status.updateInfo.version}.`;
  }
  if (status?.state === "not_available") return "Новых обновлений нет.";
  if (status?.state === "not_configured") return "Проверка обновлений пока не настроена.";
  if (status?.state === "unsupported") return "На этой сборке проверка обновлений недоступна.";
  if (status?.state === "checking") return "Проверяем обновления...";
  if (status?.state === "error") return "Не удалось проверить обновления.";
  return status?.message || "Проверка обновлений завершена.";
}
