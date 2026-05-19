import { Buffer } from "node:buffer";
import type { Actor, PublicUser } from "../core/types.ts";
import { createId, nowIso } from "../core/security.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { financeStore, type FinanceStore } from "../finance/store.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import type { Counterparty, Driver } from "../master-data/types.ts";
import { tmsStore, type TmsStore } from "../tms/store.ts";
import type { Order, OrderDetails, OrderPoint } from "../tms/types.ts";
import { executionControlStore, type ExecutionControlStore } from "../execution-control/store.ts";
import {
  createDefaultReportJobRepository,
  resolveReportJobExecutionMode,
  type ReportJobExecutionMode,
  type ReportJobRepository
} from "./jobs.ts";
import type {
  CreateReportJobInput,
  ExcelExport,
  ReportColumn,
  ReportJob,
  ReportPeriod,
  ReportResult,
  ReportRow,
  ReportType
} from "./types.ts";

export class ReportsError extends Error {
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

export class ReportsStore {
  private core: CoreStore;
  private masterData: MasterDataStore;
  private tms: TmsStore;
  private finance: FinanceStore;
  private execution: ExecutionControlStore;
  private jobRepository: ReportJobRepository;
  private executionMode: ReportJobExecutionMode;

  constructor(
    core: CoreStore = coreStore,
    masterData: MasterDataStore = masterDataStore,
    tms: TmsStore = tmsStore,
    finance: FinanceStore = financeStore,
    execution: ExecutionControlStore = executionControlStore,
    options: {
      executionMode?: ReportJobExecutionMode;
      jobRepository?: ReportJobRepository;
    } = {}
  ) {
    this.core = core;
    this.masterData = masterData;
    this.tms = tms;
    this.finance = finance;
    this.execution = execution;
    this.executionMode = options.executionMode ?? resolveReportJobExecutionMode();
    this.jobRepository = options.jobRepository ?? createDefaultReportJobRepository();
  }

  buildReport(actor: Actor, type: ReportType, period: ReportPeriod = {}): ReportResult {
    const normalizedPeriod = normalizePeriod(period);
    const reportType = normalizeReportType(type);
    if (reportType === "orders") return this.buildOrdersReport(actor, normalizedPeriod);
    if (reportType === "plan_fact") return this.buildPlanFactReport(actor, normalizedPeriod);
    if (reportType === "drivers") return this.buildDriversReport(actor, normalizedPeriod);
    if (reportType === "counterparties") return this.buildCounterpartiesReport(actor, normalizedPeriod);
    if (reportType === "logisticians") return this.buildLogisticiansReport(actor, normalizedPeriod);
    if (reportType === "receivables") return this.buildReceivablesReport(actor, normalizedPeriod);
    throw new ReportsError("REPORT_TYPE_UNSUPPORTED", `Unsupported report type: ${reportType}`);
  }

  exportExcel(actor: Actor, type: ReportType, period: ReportPeriod = {}): ExcelExport {
    const report = this.buildReport(actor, type, period);
    const xml = buildExcelXml(report);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "report.exported", "report", report.type, {
      type: report.type,
      rowCount: report.rows.length,
      from: report.period.from,
      to: report.period.to
    });
    return {
      filename: `${report.type}_${safeDate(report.generatedAt)}.xls`,
      contentType: "application/vnd.ms-excel",
      encoding: "base64",
      base64: Buffer.from(xml, "utf8").toString("base64"),
      columns: report.columns,
      filters: report.period,
      rowCount: report.rows.length
    };
  }

  createReportJob(actor: Actor, input: CreateReportJobInput) {
    const period = normalizePeriod({ from: input.from, to: input.to });
    const reportType = normalizeReportType(input.type);
    const at = nowIso();
    const job: ReportJob = {
      id: createId("rjob"),
      organizationId: actor.organization.id,
      type: reportType,
      period,
      status: "queued",
      requestedByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.jobRepository.save(job);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "report.job_queued", "report_job", job.id, {
      type: job.type,
      from: job.period.from,
      to: job.period.to
    });
    if (this.executionMode === "in_process") {
      queueMicrotask(() => {
        this.startReportJob(actor, job.id);
      });
    }
    return clone(job);
  }

  getReportJob(actor: Actor, jobId: string) {
    const job = this.jobRepository.get(jobId);
    if (!job || job.organizationId !== actor.organization.id) {
      throw new ReportsError("REPORT_JOB_NOT_FOUND", "Report job not found", 404);
    }
    return clone(job);
  }

  runReportJob(actor: Actor, jobId: string) {
    const job = this.jobRepository.get(jobId);
    if (!job || job.organizationId !== actor.organization.id) {
      throw new ReportsError("REPORT_JOB_NOT_FOUND", "Report job not found", 404);
    }
    if (job.status === "completed") return clone(job);
    if (job.status === "failed") return clone(job);
    return this.executeJob(actor, job.status === "queued" ? this.jobRepository.claim(jobId) ?? job : job);
  }

  claimNextJobForWorker() {
    return this.jobRepository.claimNextQueued();
  }

  executeClaimedJob(jobId: string) {
    const job = this.jobRepository.get(jobId);
    if (!job) throw new ReportsError("REPORT_JOB_NOT_FOUND", "Report job not found", 404);
    if (job.status === "completed" || job.status === "failed") return clone(job);
    const actor = this.core.getActorForUser(job.organizationId, job.requestedByUserId);
    if (!actor || !actor.permissions.includes("reports.read")) {
      const failed: ReportJob = {
        ...job,
        status: "failed",
        errorMessage: "Requested user cannot execute the report job anymore",
        updatedAt: nowIso()
      };
      return this.jobRepository.save(failed);
    }
    return this.executeJob(actor, job.status === "queued" ? this.jobRepository.claim(jobId) ?? job : job);
  }

  private startReportJob(actor: Actor, jobId: string) {
    const job = this.jobRepository.claim(jobId);
    if (!job || job.organizationId !== actor.organization.id) return;
    setTimeout(() => {
      try {
        this.executeJob(actor, job);
      } catch {
        // The job stores its own failure state when execution starts.
      }
    }, 0);
  }

  private executeJob(actor: Actor, sourceJob: ReportJob) {
    const job: ReportJob = {
      ...sourceJob,
      status: "running",
      updatedAt: nowIso()
    };
    this.jobRepository.save(job);
    try {
      job.result = this.buildReport(actor, job.type, job.period);
      job.status = "completed";
      job.completedAt = nowIso();
      job.updatedAt = job.completedAt;
      job.errorMessage = undefined;
      this.core.addAuditLog(actor.organization.id, actor.user.id, "report.job_completed", "report_job", job.id, {
        type: job.type,
        rowCount: job.result.rows.length
      });
    } catch (error) {
      job.status = "failed";
      job.errorMessage = error instanceof Error ? error.message : String(error);
      job.updatedAt = nowIso();
      this.core.addAuditLog(actor.organization.id, actor.user.id, "report.job_failed", "report_job", job.id, {
        type: job.type,
        errorMessage: job.errorMessage
      });
    }
    return this.jobRepository.save(job);
  }

  private buildOrdersReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orders = this.periodOrders(actor, period);
    const users = this.usersById(actor);
    const counterparties = this.counterpartiesById(actor);
    const columns: ReportColumn[] = [
      column("number", "Заявка"),
      column("status", "Статус"),
      column("plannedStartAt", "План старт", "date"),
      column("plannedEndAt", "План финиш", "date"),
      column("completedAt", "Факт финиш", "date"),
      column("customerName", "Контрагент"),
      column("responsibleName", "Логист"),
      column("assignmentsCount", "Назначений", "number"),
      column("priceAmount", "Сумма", "money"),
      column("priceCurrency", "Валюта")
    ];
    const rows = orders.map((order) => ({
      number: order.number,
      status: order.status,
      plannedStartAt: order.plannedStartAt,
      plannedEndAt: order.plannedEndAt,
      completedAt: order.completedAt,
      customerName: nameOrUnknown(counterparties.get(order.customerId ?? ""), "Без контрагента"),
      responsibleName: userName(users.get(order.responsibleUserId ?? "")),
      assignmentsCount: this.tms.listAssignments(actor, order.id).length,
      priceAmount: order.priceAmount ?? 0,
      priceCurrency: order.priceCurrency
    }));
    return report("orders", "Общий отчет по заявкам", period, columns, rows, {
      ordersCount: rows.length,
      completedCount: orders.filter((order) => order.status === "completed").length,
      totalPriceAmount: roundMoney(orders.reduce((sum, order) => sum + (order.priceAmount ?? 0), 0))
    });
  }

  private buildPlanFactReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orders = this.periodOrderDetails(actor, period);
    const columns: ReportColumn[] = [
      column("number", "Заявка"),
      column("status", "Статус"),
      column("plannedStartAt", "План старт", "date"),
      column("actualStartAt", "Факт старт", "date"),
      column("startDelayMin", "Отклонение старта, мин", "number"),
      column("plannedEndAt", "План финиш", "date"),
      column("actualEndAt", "Факт финиш", "date"),
      column("endDelayMin", "Отклонение финиша, мин", "number"),
      column("openIncidents", "Открытых инцидентов", "number")
    ];
    const rows = orders.map(({ order, points }) => {
      const actualStartAt = firstActualArrival(points);
      const actualEndAt = order.completedAt ?? lastActualTime(points);
      return {
        number: order.number,
        status: order.status,
        plannedStartAt: order.plannedStartAt,
        actualStartAt,
        startDelayMin: diffMinutes(actualStartAt, order.plannedStartAt),
        plannedEndAt: order.plannedEndAt,
        actualEndAt,
        endDelayMin: diffMinutes(actualEndAt, order.plannedEndAt),
        openIncidents: this.execution.listIncidents(actor, { orderId: order.id, status: "open" }).length
      };
    });
    return report("plan_fact", "План-факт отчет", period, columns, rows, {
      ordersCount: rows.length,
      delayedStartCount: rows.filter((row) => Number(row.startDelayMin ?? 0) > 0).length,
      delayedEndCount: rows.filter((row) => Number(row.endDelayMin ?? 0) > 0).length,
      openIncidentsCount: rows.reduce((sum, row) => sum + Number(row.openIncidents ?? 0), 0)
    });
  }

  private buildDriversReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orders = this.periodOrders(actor, period);
    const drivers = this.driversById(actor);
    const rowsByDriver = new Map<string, ReportRow>();
    for (const order of orders) {
      for (const assignment of this.tms.listAssignments(actor, order.id).filter((item) => item.driverId)) {
        const key = assignment.driverId ?? "unknown";
        const current = rowsByDriver.get(key) ?? {
          driverId: key,
          driverName: nameOrUnknown(drivers.get(key), "Без водителя"),
          ordersCount: 0,
          completedCount: 0,
          activeCount: 0,
          revenueAmount: 0
        };
        current.ordersCount = Number(current.ordersCount ?? 0) + 1;
        current.completedCount = Number(current.completedCount ?? 0) + (order.status === "completed" ? 1 : 0);
        current.activeCount = Number(current.activeCount ?? 0) + (order.status !== "completed" && order.status !== "cancelled" ? 1 : 0);
        current.revenueAmount = roundMoney(Number(current.revenueAmount ?? 0) + (order.priceAmount ?? 0));
        rowsByDriver.set(key, current);
      }
    }
    const rows = [...rowsByDriver.values()].sort((a, b) => String(a.driverName).localeCompare(String(b.driverName)));
    return report("drivers", "Отчет по водителям", period, driverLikeColumns("Водитель"), rows, sumRows(rows));
  }

  private buildCounterpartiesReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orders = this.periodOrders(actor, period);
    const counterparties = this.counterpartiesById(actor);
    const rowsByCounterparty = new Map<string, ReportRow>();
    for (const order of orders) {
      const key = order.customerId ?? "unknown";
      const current = rowsByCounterparty.get(key) ?? {
        counterpartyId: key,
        counterpartyName: nameOrUnknown(counterparties.get(key), "Без контрагента"),
        ordersCount: 0,
        completedCount: 0,
        revenueAmount: 0,
        receivableAmount: 0
      };
      current.ordersCount = Number(current.ordersCount ?? 0) + 1;
      current.completedCount = Number(current.completedCount ?? 0) + (order.status === "completed" ? 1 : 0);
      current.revenueAmount = roundMoney(Number(current.revenueAmount ?? 0) + (order.priceAmount ?? 0));
      current.receivableAmount = roundMoney(Number(current.receivableAmount ?? 0) + this.finance.getOrderFinance(actor, order.id).receivableAmount);
      rowsByCounterparty.set(key, current);
    }
    const rows = [...rowsByCounterparty.values()].sort((a, b) => String(a.counterpartyName).localeCompare(String(b.counterpartyName)));
    return report("counterparties", "Отчет по контрагентам", period, [
      column("counterpartyName", "Контрагент"),
      column("ordersCount", "Заявок", "number"),
      column("completedCount", "Завершено", "number"),
      column("revenueAmount", "Выручка", "money"),
      column("receivableAmount", "Дебиторка", "money")
    ], rows, sumRows(rows));
  }

  private buildLogisticiansReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orders = this.periodOrders(actor, period);
    const users = this.usersById(actor);
    const rowsByUser = new Map<string, ReportRow>();
    for (const order of orders) {
      const key = order.responsibleUserId ?? "unknown";
      const current = rowsByUser.get(key) ?? {
        logisticianId: key,
        logisticianName: userName(users.get(key)),
        ordersCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        openIncidents: 0,
        revenueAmount: 0
      };
      current.ordersCount = Number(current.ordersCount ?? 0) + 1;
      current.completedCount = Number(current.completedCount ?? 0) + (order.status === "completed" ? 1 : 0);
      current.cancelledCount = Number(current.cancelledCount ?? 0) + (order.status === "cancelled" ? 1 : 0);
      current.openIncidents = Number(current.openIncidents ?? 0) + this.execution.listIncidents(actor, { orderId: order.id, status: "open" }).length;
      current.revenueAmount = roundMoney(Number(current.revenueAmount ?? 0) + (order.priceAmount ?? 0));
      rowsByUser.set(key, current);
    }
    const rows = [...rowsByUser.values()].sort((a, b) => String(a.logisticianName).localeCompare(String(b.logisticianName)));
    return report("logisticians", "Отчет по логистам", period, [
      column("logisticianName", "Логист"),
      column("ordersCount", "Заявок", "number"),
      column("completedCount", "Завершено", "number"),
      column("cancelledCount", "Отменено", "number"),
      column("openIncidents", "Открытых инцидентов", "number"),
      column("revenueAmount", "Выручка", "money")
    ], rows, sumRows(rows));
  }

  private buildReceivablesReport(actor: Actor, period: ReportPeriod): ReportResult {
    const orderIds = new Set(this.periodOrders(actor, period).map((order) => order.id));
    const rows = this.finance.listReceivables(actor, period.to ?? nowIso())
      .filter((item) => orderIds.has(item.orderId))
      .map((item) => ({
        invoiceNumber: item.invoiceNumber,
        orderNumber: item.orderNumber,
        amount: item.amount,
        paidAmount: item.paidAmount,
        outstandingAmount: item.outstandingAmount,
        overdueDays: item.overdueDays,
        status: item.status,
        dueAt: item.dueAt
      }));
    return report("receivables", "Отчет по дебиторке", period, [
      column("invoiceNumber", "Счет"),
      column("orderNumber", "Заявка"),
      column("amount", "Сумма счета", "money"),
      column("paidAmount", "Оплачено", "money"),
      column("outstandingAmount", "Остаток", "money"),
      column("overdueDays", "Просрочка, дней", "number"),
      column("status", "Статус"),
      column("dueAt", "Срок оплаты", "date")
    ], rows, sumRows(rows));
  }

  private periodOrders(actor: Actor, period: ReportPeriod): Order[] {
    const normalized = normalizePeriod(period);
    return this.tms.listOrders(actor)
      .filter((order) => withinPeriod(order.plannedStartAt ?? order.createdAt, normalized))
      .sort((a, b) => String(a.plannedStartAt ?? a.createdAt).localeCompare(String(b.plannedStartAt ?? b.createdAt)));
  }

  private periodOrderDetails(actor: Actor, period: ReportPeriod): OrderDetails[] {
    return this.periodOrders(actor, period).map((order) => {
      const details = this.tms.getOrder(actor, order.id);
      if (!details) throw new ReportsError("ORDER_NOT_FOUND", "Order not found", 404);
      return details;
    });
  }

  private usersById(actor: Actor) {
    return new Map(this.core.listUsers(actor).map((user) => [user.id, user]));
  }

  private driversById(actor: Actor) {
    return new Map(this.masterData.listDrivers(actor, true).map((driver) => [driver.id, driver]));
  }

  private counterpartiesById(actor: Actor) {
    return new Map(this.masterData.listCounterparties(actor, true).map((counterparty) => [counterparty.id, counterparty]));
  }
}

function report(type: ReportType, title: string, period: ReportPeriod, columns: ReportColumn[], rows: ReportRow[], totals: Record<string, number>): ReportResult {
  return {
    type,
    title,
    generatedAt: nowIso(),
    period,
    columns,
    rows,
    totals
  };
}

function column(key: string, label: string, type: ReportColumn["type"] = "string"): ReportColumn {
  return { key, label, type };
}

function driverLikeColumns(nameLabel: string): ReportColumn[] {
  return [
    column("driverName", nameLabel),
    column("ordersCount", "Заявок", "number"),
    column("completedCount", "Завершено", "number"),
    column("activeCount", "Активно", "number"),
    column("revenueAmount", "Выручка", "money")
  ];
}

function normalizeReportType(type: string): ReportType {
  const aliases: Record<string, ReportType> = {
    "plan-fact": "plan_fact"
  };
  const allowed: ReportType[] = ["orders", "plan_fact", "drivers", "counterparties", "logisticians", "receivables"];
  const normalized = aliases[type] ?? type;
  if (!allowed.includes(normalized as ReportType)) throw new ReportsError("REPORT_TYPE_UNSUPPORTED", `Unsupported report type: ${type}`);
  return normalized as ReportType;
}

function normalizePeriod(period: ReportPeriod): ReportPeriod {
  if (period.from && Number.isNaN(Date.parse(period.from))) throw new ReportsError("REPORT_PERIOD_INVALID", "from must be a valid date");
  if (period.to && Number.isNaN(Date.parse(period.to))) throw new ReportsError("REPORT_PERIOD_INVALID", "to must be a valid date");
  if (period.from && period.to && Date.parse(period.from) > Date.parse(period.to)) {
    throw new ReportsError("REPORT_PERIOD_INVALID", "from must be before to");
  }
  return {
    from: period.from,
    to: period.to
  };
}

function withinPeriod(value: string, period: ReportPeriod) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  if (period.from && time < Date.parse(period.from)) return false;
  if (period.to && time > Date.parse(period.to)) return false;
  return true;
}

function firstActualArrival(points: OrderPoint[]) {
  return points.map((point) => point.actualArrivalAt).filter(Boolean).sort()[0];
}

function lastActualTime(points: OrderPoint[]) {
  return points
    .flatMap((point) => [point.actualDepartureAt, point.actualArrivalAt])
    .filter(Boolean)
    .sort()
    .at(-1);
}

function diffMinutes(actual?: string, planned?: string) {
  if (!actual || !planned) return null;
  return Math.round((Date.parse(actual) - Date.parse(planned)) / 60000);
}

function nameOrUnknown(entity: Counterparty | Driver | undefined, fallback: string) {
  if (!entity) return fallback;
  if ("fullName" in entity) return entity.fullName;
  return entity.name;
}

function userName(user: PublicUser | undefined) {
  return user?.fullName ?? "Без логиста";
}

function sumRows(rows: ReportRow[]) {
  const totals: Record<string, number> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if (typeof value !== "number") continue;
      totals[key] = roundMoney((totals[key] ?? 0) + value);
    }
  }
  return totals;
}

function buildExcelXml(report: ReportResult) {
  const headerCells = report.columns.map((item) => cell(item.label, "String")).join("");
  const rows = report.rows.map((row) => `<Row>${report.columns.map((item) => cell(row[item.key], cellTypeForColumn(item))).join("")}</Row>`).join("");
  const filters = `period_from=${report.period.from ?? ""};period_to=${report.period.to ?? ""}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
    <Title>${escapeXml(report.title)}</Title>
    <Subject>${escapeXml(filters)}</Subject>
  </DocumentProperties>
  <Worksheet ss:Name="${escapeXml(report.type)}">
    <Table>
      <Row>${headerCells}</Row>
      ${rows}
    </Table>
    <AutoFilter x:Range="R1C1:R${report.rows.length + 1}C${report.columns.length}" xmlns="urn:schemas-microsoft-com:office:excel"/>
  </Worksheet>
</Workbook>`;
}

function cellTypeForColumn(column: ReportColumn): "String" | "Number" | "DateTime" {
  if (column.type === "number" || column.type === "money") return "Number";
  if (column.type === "date") return "DateTime";
  return "String";
}

function cell(value: unknown, type: "String" | "Number" | "DateTime") {
  const normalized = value === undefined || value === null ? "" : value;
  if (type === "Number" && normalized !== "" && Number.isFinite(Number(normalized))) {
    return `<Cell><Data ss:Type="Number">${escapeXml(String(normalized))}</Data></Cell>`;
  }
  if (type === "DateTime" && normalized !== "" && Number.isFinite(Date.parse(String(normalized)))) {
    const excelDate = new Date(String(normalized)).toISOString().replace(/\.\d{3}Z$/, ".000");
    return `<Cell><Data ss:Type="DateTime">${escapeXml(excelDate)}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${escapeXml(String(normalized))}</Data></Cell>`;
}

function safeDate(value: string) {
  return value.replace(/[:.]/g, "-");
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const reportsStore = new ReportsStore();
