export type ReportType = "orders" | "plan_fact" | "drivers" | "counterparties" | "logisticians" | "receivables";

export type ReportPeriod = {
  from?: string;
  to?: string;
};

export type ReportColumn = {
  key: string;
  label: string;
  type: "string" | "number" | "date" | "money";
};

export type ReportRow = Record<string, string | number | null | undefined>;

export type ReportResult = {
  type: ReportType;
  title: string;
  generatedAt: string;
  period: ReportPeriod;
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: Record<string, number>;
};

export type ReportJobStatus = "queued" | "running" | "completed" | "failed";

export type ReportJob = {
  id: string;
  organizationId: string;
  type: ReportType;
  period: ReportPeriod;
  status: ReportJobStatus;
  requestedByUserId: string;
  result?: ReportResult;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type CreateReportJobInput = {
  type: ReportType;
  from?: string;
  to?: string;
};

export type ExcelExport = {
  filename: string;
  contentType: "application/vnd.ms-excel";
  encoding: "base64";
  base64: string;
  columns: ReportColumn[];
  filters: ReportPeriod;
  rowCount: number;
};
