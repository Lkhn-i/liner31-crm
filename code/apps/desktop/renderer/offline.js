const desktop = window.liner31CrmDesktop;
const statusBox = document.querySelector("#offline-status");
const masterDataCounts = document.querySelector("#master-data-counts");
const documentCounts = document.querySelector("#document-counts");
const ordersBody = document.querySelector("#orders-body");
const documentsList = document.querySelector("#documents-list");
const refreshCacheButton = document.querySelector("#refresh-cache-button");
const backButton = document.querySelector("#back-button");

refreshCacheButton.addEventListener("click", async () => {
  setStatus("pending", "Обновляем сохраненные данные...");
  refreshCacheButton.disabled = true;
  try {
    await desktop.refreshOfflineCache();
    await renderOfflineCache();
  } catch (error) {
    setStatus("error", messageFrom(error));
  } finally {
    refreshCacheButton.disabled = false;
  }
});

backButton.addEventListener("click", async () => {
  await desktop.showConnection();
});

renderOfflineCache();

async function renderOfflineCache() {
  const snapshot = await desktop.getOfflineCache();
  if (!snapshot) {
    setStatus("error", "Сохраненных данных пока нет. Откройте кабинет, войдите в аккаунт и обновите данные.");
    renderCounts(null);
    renderOrders([]);
    renderDocuments({});
    return;
  }

  const fetched = new Date(snapshot.fetchedAt).toLocaleString("ru-RU");
  setStatus("success", `Показаны данные только для просмотра от ${fetched}.`);
  renderCounts(snapshot);
  renderOrders(snapshot.recentOrders);
  renderDocuments(snapshot.documentsByOrder, snapshot.documentFilesByOrder);
}

function renderCounts(snapshot) {
  const counts = snapshot ? countSnapshot(snapshot) : emptyCounts();
  masterDataCounts.innerHTML = "";
  documentCounts.innerHTML = "";
  appendMetric(masterDataCounts, "ТС", counts.vehicles);
  appendMetric(masterDataCounts, "Прицепы", counts.trailers);
  appendMetric(masterDataCounts, "Водители", counts.drivers);
  appendMetric(masterDataCounts, "Контрагенты", counts.counterparties);
  appendMetric(masterDataCounts, "Адреса", counts.addresses);
  appendMetric(documentCounts, "Заявки", counts.orders);
  appendMetric(documentCounts, "Документы", counts.documents);
  appendMetric(documentCounts, "Файлы", counts.files);
}

function renderOrders(orders) {
  ordersBody.innerHTML = "";
  if (orders.length === 0) {
    const row = document.createElement("tr");
    row.innerHTML = '<td colspan="4" class="muted">В сохраненных данных нет заявок.</td>';
    ordersBody.append(row);
    return;
  }

  for (const order of orders) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${escapeHtml(order.number ?? order.id ?? "-")}</td>
      <td>${escapeHtml(order.customerName ?? order.customerId ?? "-")}</td>
      <td>${escapeHtml(order.status ?? "-")}</td>
      <td>${escapeHtml(formatRoute(order))}</td>
    `;
    ordersBody.append(row);
  }
}

function renderDocuments(documentsByOrder = {}, filesByOrder = {}) {
  documentsList.innerHTML = "";
  const entries = Object.entries(documentsByOrder);
  if (entries.length === 0) {
    documentsList.innerHTML = '<p class="muted">В сохраненных данных нет документов по последним заявкам.</p>';
    return;
  }

  for (const [orderId, documents] of entries) {
    const files = filesByOrder[orderId] ?? [];
    const row = document.createElement("div");
    row.className = "document-row";
    row.innerHTML = `
      <strong>Заявка ${escapeHtml(orderId)}</strong>
      <span class="muted">Документов: ${documents.length}; файлов: ${files.length}</span>
    `;
    documentsList.append(row);
  }
}

function appendMetric(parent, label, value) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `<dt>${escapeHtml(label)}</dt><dd>${Number(value) || 0}</dd>`;
  parent.append(wrapper);
}

function countSnapshot(snapshot) {
  const masterData = snapshot.masterData ?? {};
  return {
    vehicles: masterData.vehicles?.length ?? 0,
    trailers: masterData.trailers?.length ?? 0,
    drivers: masterData.drivers?.length ?? 0,
    counterparties: masterData.counterparties?.length ?? 0,
    addresses: masterData.addresses?.length ?? 0,
    orders: snapshot.recentOrders?.length ?? 0,
    documents: Object.values(snapshot.documentsByOrder ?? {}).reduce((sum, rows) => sum + rows.length, 0),
    files: Object.values(snapshot.documentFilesByOrder ?? {}).reduce((sum, rows) => sum + rows.length, 0)
  };
}

function emptyCounts() {
  return {
    vehicles: 0,
    trailers: 0,
    drivers: 0,
    counterparties: 0,
    addresses: 0,
    orders: 0,
    documents: 0,
    files: 0
  };
}

function formatRoute(order) {
  if (order.routeLabel) return order.routeLabel;
  if (Array.isArray(order.points) && order.points.length > 0) {
    return order.points.map((point) => point.city ?? point.address ?? point.type).filter(Boolean).join(" -> ");
  }
  return "-";
}

function setStatus(kind, text) {
  statusBox.className = `status ${kind}`;
  statusBox.textContent = text;
}

function messageFrom(error) {
  if (error instanceof Error) return error.message;
  return "Не удалось выполнить действие.";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
