export type FmsServiceKind = "repair" | "maintenance" | "inspection" | "wash" | "other";

export type FmsMaintenancePlanStatus = "planned" | "active" | "completed" | "cancelled";

export type FmsServiceWorkStatus = "planned" | "in_progress" | "quality_check" | "released" | "completed" | "cancelled";

export type FmsInspectionType = "pre_trip" | "post_service" | "line" | "safety";

export type FmsInspectionVerdict = "passed" | "warning" | "failed";

export type FmsDriverRequestType = "service" | "handover" | "inspection" | "wash" | "repair";

export type FmsDriverRequestSeverity = "low" | "medium" | "high" | "critical";

export type FmsDriverRequestStatus = "open" | "accepted" | "in_service" | "resolved" | "rejected";

export type FmsReadinessStatus = "ready" | "blocked";

export type FmsReadinessEvidenceStatus = "pending" | "accepted" | "rejected";

export type FmsReadinessEvidenceSource =
  | "inspection"
  | "document"
  | "driver_request"
  | "service_point"
  | "manual";

export type FmsReadinessEvidenceType = "photo" | "checklist" | "note" | "document" | "telematics";

export type FmsReleaseReadinessSource =
  | "manual_release"
  | "inspection"
  | "service_work"
  | "driver_request"
  | "service_point";

export type FmsServicePointEventType =
  | "arrived"
  | "inspection_started"
  | "inspection_completed"
  | "service_started"
  | "service_paused"
  | "service_completed"
  | "released_to_trip";

export type FmsPlanningProjectionEventType =
  | "service_window_created"
  | "service_window_completed"
  | "service_window_cancelled"
  | "shift_handover_created"
  | "shift_handover_completed"
  | "shift_handover_cancelled";

export type FmsPlanningProjectionEvent = {
  type: FmsPlanningProjectionEventType;
  message: string;
  payload: Record<string, unknown>;
};

export type FmsMaintenancePlan = {
  id: string;
  organizationId: string;
  vehicleId: string;
  type: FmsServiceKind;
  city?: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  status: FmsMaintenancePlanStatus;
  driverRequestId?: string;
  serviceWorkId?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
  cancelReason?: string;
  completedAt?: string;
};

export type FmsPlanningServiceWindow = {
  id: string;
  organizationId: string;
  vehicleId: string;
  type: FmsServiceKind;
  city?: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  status: "planned" | "active" | "cancelled";
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
  cancelReason?: string;
};

export type FmsShiftHandover = {
  id: string;
  organizationId: string;
  fromUserId: string;
  toUserId: string;
  vehicleId?: string;
  city?: string;
  startsAt: string;
  endsAt: string;
  notes?: string;
  status: "planned" | "completed" | "cancelled";
  driverRequestId?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
};

export type FmsServiceWork = {
  id: string;
  organizationId: string;
  vehicleId: string;
  maintenancePlanId?: string;
  driverRequestId?: string;
  type: FmsServiceKind;
  servicePoint?: string;
  assignedMechanicUserId?: string;
  status: FmsServiceWorkStatus;
  notes?: string;
  startedAt?: string;
  completedAt?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type FmsInspectionRecord = {
  id: string;
  organizationId: string;
  vehicleId: string;
  serviceWorkId?: string;
  inspectionType: FmsInspectionType;
  verdict: FmsInspectionVerdict;
  summary?: string;
  findings: string[];
  inspectedAt: string;
  inspectorUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type FmsResourceDocument = {
  id: string;
  organizationId: string;
  vehicleId: string;
  entityType: "maintenance_plan" | "service_work" | "inspection" | "readiness_evidence" | "driver_request";
  entityId: string;
  title: string;
  documentType: string;
  fileId?: string;
  filename?: string;
  contentType?: string;
  byteSize?: number;
  externalUrl?: string;
  createdByUserId: string;
  createdAt: string;
};

export type FmsDriverRequest = {
  id: string;
  organizationId: string;
  vehicleId: string;
  driverId?: string;
  userId: string;
  requestType: FmsDriverRequestType;
  severity: FmsDriverRequestSeverity;
  description: string;
  requestedAt: string;
  status: FmsDriverRequestStatus;
  maintenancePlanId?: string;
  handoverId?: string;
  serviceWorkId?: string;
  acceptedByUserId?: string;
  resolvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type FmsReadinessEvidence = {
  id: string;
  organizationId: string;
  vehicleId: string;
  sourceType: FmsReadinessEvidenceSource;
  sourceId?: string;
  evidenceType: FmsReadinessEvidenceType;
  summary: string;
  status: FmsReadinessEvidenceStatus;
  fileId?: string;
  createdByUserId: string;
  createdAt: string;
  reviewedByUserId?: string;
  reviewedAt?: string;
};

export type FmsReleaseReadinessRecord = {
  id: string;
  organizationId: string;
  vehicleId: string;
  status: FmsReadinessStatus;
  reason?: string;
  source: FmsReleaseReadinessSource;
  evidenceIds: string[];
  serviceWorkId?: string;
  validUntil?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type FmsServicePointEvent = {
  id: string;
  organizationId: string;
  vehicleId: string;
  serviceWorkId?: string;
  eventType: FmsServicePointEventType;
  servicePoint?: string;
  notes?: string;
  eventAt: string;
  readinessStatusAfter?: FmsReadinessStatus;
  createdByUserId: string;
  createdAt: string;
};

export type FmsVehicleReadiness = {
  vehicleId: string;
  status: FmsReadinessStatus;
  readyForAssignment: boolean;
  checkedAt: string;
  reason?: string;
  blockers: string[];
  activeServiceWindow?: FmsPlanningServiceWindow;
  shiftHandovers: FmsShiftHandover[];
  openDriverRequests: FmsDriverRequest[];
  openServiceWorks: FmsServiceWork[];
  latestInspection?: FmsInspectionRecord;
  latestReleaseReadiness?: FmsReleaseReadinessRecord;
  evidence: FmsReadinessEvidence[];
};

export type CreateMaintenancePlanInput = {
  vehicleId?: string;
  type?: FmsServiceKind;
  city?: string;
  startsAt?: string;
  endsAt?: string;
  reason?: string;
  driverRequestId?: string;
};

export type CreateShiftHandoverInput = {
  fromUserId?: string;
  toUserId?: string;
  vehicleId?: string;
  city?: string;
  startsAt?: string;
  endsAt?: string;
  notes?: string;
  driverRequestId?: string;
};

export type CreateServiceWorkInput = {
  vehicleId?: string;
  maintenancePlanId?: string;
  driverRequestId?: string;
  type?: FmsServiceKind;
  servicePoint?: string;
  assignedMechanicUserId?: string;
  startsAt?: string;
  endsAt?: string;
  city?: string;
  notes?: string;
};

export type UpdateServiceWorkStatusInput = {
  status?: FmsServiceWorkStatus;
  notes?: string;
  assignedMechanicUserId?: string;
};

export type CreateInspectionRecordInput = {
  vehicleId?: string;
  serviceWorkId?: string;
  inspectionType?: FmsInspectionType;
  verdict?: FmsInspectionVerdict;
  summary?: string;
  findings?: string[];
  inspectedAt?: string;
};

export type CreateDriverRequestInput = {
  vehicleId?: string;
  driverId?: string;
  requestType?: FmsDriverRequestType;
  severity?: FmsDriverRequestSeverity;
  description?: string;
  requestedAt?: string;
};

export type CreateReadinessEvidenceInput = {
  vehicleId?: string;
  sourceType?: FmsReadinessEvidenceSource;
  sourceId?: string;
  evidenceType?: FmsReadinessEvidenceType;
  summary?: string;
  filename?: string;
  contentType?: string;
  byteSize?: number;
  base64?: string;
};

export type CreateResourceDocumentInput = {
  vehicleId?: string;
  entityType?: FmsResourceDocument["entityType"];
  entityId?: string;
  title?: string;
  documentType?: string;
  filename?: string;
  contentType?: string;
  byteSize?: number;
  base64?: string;
  externalUrl?: string;
};

export type CreateServicePointEventInput = {
  vehicleId?: string;
  serviceWorkId?: string;
  eventType?: FmsServicePointEventType;
  servicePoint?: string;
  notes?: string;
  eventAt?: string;
};

export type UpdateReleaseReadinessInput = {
  status?: FmsReadinessStatus;
  reason?: string;
  evidenceIds?: string[];
  serviceWorkId?: string;
  validUntil?: string;
  source?: FmsReleaseReadinessSource;
};

export type FmsVehicleReadinessQuery = {
  from?: string;
  to?: string;
};
