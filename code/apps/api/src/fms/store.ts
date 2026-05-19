import type { Actor } from "../core/types.ts";
import { coreStore, type CoreStore } from "../core/store.ts";
import { createId, nowIso } from "../core/security.ts";
import { masterDataStore, type MasterDataStore } from "../master-data/store.ts";
import { TmsError, tmsStore, type TmsStore } from "../tms/store.ts";
import type {
  CreateDriverRequestInput,
  CreateInspectionRecordInput,
  CreateMaintenancePlanInput,
  CreateReadinessEvidenceInput,
  CreateResourceDocumentInput,
  CreateServicePointEventInput,
  CreateServiceWorkInput,
  CreateShiftHandoverInput,
  FmsDriverRequest,
  FmsInspectionRecord,
  FmsMaintenancePlan,
  FmsPlanningProjectionEvent,
  FmsPlanningServiceWindow,
  FmsReadinessEvidence,
  FmsReleaseReadinessRecord,
  FmsServicePointEvent,
  FmsServiceWork,
  FmsShiftHandover,
  FmsVehicleReadiness,
  FmsVehicleReadinessQuery,
  FmsResourceDocument,
  UpdateReleaseReadinessInput,
  UpdateServiceWorkStatusInput
} from "./types.ts";

export class FmsError extends Error {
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

type FmsPlanningProjectionSink = (actor: Actor, event: FmsPlanningProjectionEvent) => void;

export class FmsStore {
  maintenancePlans = new Map<string, FmsMaintenancePlan>();
  serviceWorks = new Map<string, FmsServiceWork>();
  inspectionRecords = new Map<string, FmsInspectionRecord>();
  resourceDocuments = new Map<string, FmsResourceDocument>();
  driverRequests = new Map<string, FmsDriverRequest>();
  readinessEvidence = new Map<string, FmsReadinessEvidence>();
  releaseReadinessRecords = new Map<string, FmsReleaseReadinessRecord>();
  shiftHandovers = new Map<string, FmsShiftHandover>();
  servicePointEvents = new Map<string, FmsServicePointEvent>();
  private masterData: MasterDataStore;
  private core: CoreStore;
  private planningProjectionSink?: FmsPlanningProjectionSink;

  constructor(masterData: MasterDataStore = masterDataStore, core: CoreStore = coreStore) {
    this.masterData = masterData;
    this.core = core;
  }

  bindPlanningProjectionSink(sink?: FmsPlanningProjectionSink) {
    this.planningProjectionSink = sink;
  }

  bindTmsAssignmentGuard(tms: TmsStore) {
    tms.bindAssignmentPolicy({
      assertAssignment: (actor, context) => {
        if (!context.input.vehicleId) return;
        try {
          this.assertVehicleReadyForAssignment(actor, {
            vehicleId: context.input.vehicleId,
            orderId: context.order.id,
            from: context.input.validFrom ?? context.order.plannedStartAt,
            to: context.input.validTo ?? context.order.plannedEndAt
          });
        } catch (error) {
          if (error instanceof FmsError) {
            throw new TmsError(error.code, error.message, error.statusCode, error.details);
          }
          throw error;
        }
      }
    });
  }

  getWorkspace(actor: Actor) {
    const readiness = this.masterData.listVehicles(actor, true)
      .filter((vehicle) => vehicle.status !== "archived")
      .map((vehicle) => this.getVehicleReadiness(actor, vehicle.id))
      .sort((left, right) => Number(left.readyForAssignment) - Number(right.readyForAssignment));
    const serviceWorks = this.listServiceWorks(actor);
    const driverRequests = this.listDriverRequests(actor);
    const inspectionRecords = this.listInspectionRecords(actor);
    const releaseReadiness = this.listReleaseReadiness(actor);
    return {
      generatedAt: nowIso(),
      summary: {
        blockedVehicles: readiness.filter((item) => !item.readyForAssignment).length,
        activeServiceWorks: serviceWorks.filter((item) => item.status === "in_progress" || item.status === "quality_check").length,
        openDriverRequests: driverRequests.filter((item) => ["open", "accepted", "in_service"].includes(item.status)).length,
        releaseBlocked: releaseReadiness.filter((item) => item.status === "blocked").length
      },
      readiness,
      maintenancePlans: this.listMaintenancePlans(actor),
      serviceWindows: this.listPlanningServiceWindows(actor),
      shiftHandovers: this.listShiftHandovers(actor),
      driverRequests,
      serviceWorks,
      inspectionRecords,
      resourceDocuments: this.listResourceDocuments(actor),
      readinessEvidence: this.listReadinessEvidence(actor),
      servicePointEvents: this.listServicePointEvents(actor),
      releaseReadiness
    };
  }

  listMaintenancePlans(actor: Actor, filter: { vehicleId?: string; status?: FmsMaintenancePlan["status"] } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.maintenancePlans.values()]
      .filter((plan) => plan.organizationId === actor.organization.id)
      .filter((plan) => !filter.vehicleId || plan.vehicleId === filter.vehicleId)
      .filter((plan) => !filter.status || plan.status === filter.status)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(clone);
  }

  createMaintenancePlan(actor: Actor, input: CreateMaintenancePlanInput) {
    const vehicle = this.requireVehicle(actor, input.vehicleId ?? "");
    const startsAt = requiredIso(input.startsAt, "startsAt");
    const endsAt = requiredIso(input.endsAt, "endsAt");
    if (Date.parse(endsAt) <= Date.parse(startsAt)) {
      throw new FmsError("MAINTENANCE_PLAN_RANGE_INVALID", "endsAt must be after startsAt");
    }
    const reason = input.reason?.trim();
    if (!reason) throw new FmsError("MAINTENANCE_PLAN_REASON_REQUIRED", "reason is required");
    const at = nowIso();
    const plan: FmsMaintenancePlan = {
      id: createId("fmp"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      type: input.type ?? "maintenance",
      city: input.city?.trim() || undefined,
      startsAt,
      endsAt,
      reason,
      status: Date.parse(startsAt) <= Date.now() && Date.parse(endsAt) >= Date.now() ? "active" : "planned",
      driverRequestId: input.driverRequestId,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    if (input.driverRequestId) {
      const request = this.requireDriverRequest(actor, input.driverRequestId);
      if (request.vehicleId !== vehicle.id) throw new FmsError("DRIVER_REQUEST_VEHICLE_MISMATCH", "driver request belongs to another vehicle", 409);
      request.status = "accepted";
      request.maintenancePlanId = plan.id;
      request.acceptedByUserId = actor.user.id;
      request.updatedAt = at;
    }
    this.maintenancePlans.set(plan.id, plan);
    this.publishPlanning(actor, {
      type: "service_window_created",
      message: `FMS service window created for ${vehicle.plateNumber}`,
      payload: { serviceWindowId: plan.id, vehicleId: vehicle.id }
    });
    return clone(plan);
  }

  cancelMaintenancePlan(actor: Actor, maintenancePlanId: string, reason?: string) {
    const plan = this.requireMaintenancePlan(actor, maintenancePlanId);
    if (plan.status === "cancelled") return clone(plan);
    const at = nowIso();
    plan.status = "cancelled";
    plan.cancelReason = reason?.trim() || undefined;
    plan.cancelledAt = at;
    plan.updatedAt = at;
    this.publishPlanning(actor, {
      type: "service_window_cancelled",
      message: "FMS service window cancelled",
      payload: { serviceWindowId: plan.id, vehicleId: plan.vehicleId, reason: plan.cancelReason }
    });
    return clone(plan);
  }

  completeMaintenancePlan(actor: Actor, maintenancePlanId: string, reason?: string) {
    const plan = this.requireMaintenancePlan(actor, maintenancePlanId);
    if (plan.status === "completed") return clone(plan);
    const at = nowIso();
    plan.status = "completed";
    plan.completedAt = at;
    plan.updatedAt = at;
    if (reason?.trim()) plan.cancelReason = reason.trim();
    this.publishPlanning(actor, {
      type: "service_window_completed",
      message: "FMS service window completed",
      payload: { serviceWindowId: plan.id, vehicleId: plan.vehicleId, reason: reason?.trim() || undefined }
    });
    return clone(plan);
  }

  listPlanningServiceWindows(actor: Actor, filter: { vehicleId?: string; from?: string; to?: string } = {}) {
    const range = normalizeOptionalRange(filter);
    return this.listMaintenancePlans(actor, { vehicleId: filter.vehicleId })
      .map((plan) => toPlanningServiceWindow(plan))
      .filter((window): window is FmsPlanningServiceWindow => Boolean(window))
      .filter((window) => !range || overlaps(range.from, range.to, window.startsAt, window.endsAt))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(clone);
  }

  listShiftHandovers(actor: Actor, filter: { vehicleId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.shiftHandovers.values()]
      .filter((handover) => handover.organizationId === actor.organization.id)
      .filter((handover) => !filter.vehicleId || handover.vehicleId === filter.vehicleId)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(clone);
  }

  listPlanningShiftHandovers(actor: Actor, filter: { vehicleId?: string; from?: string; to?: string; activeOnly?: boolean } = {}) {
    const range = normalizeOptionalRange(filter);
    return this.listShiftHandovers(actor, { vehicleId: filter.vehicleId })
      .filter((handover) => !filter.activeOnly || handover.status === "planned")
      .filter((handover) => !range || overlaps(range.from, range.to, handover.startsAt, handover.endsAt))
      .map(clone);
  }

  createShiftHandover(actor: Actor, input: CreateShiftHandoverInput) {
    const fromUserId = input.fromUserId?.trim() || actor.user.id;
    const toUserId = input.toUserId?.trim();
    if (!toUserId) throw new FmsError("HANDOVER_TO_USER_REQUIRED", "toUserId is required");
    if (input.vehicleId) this.requireVehicle(actor, input.vehicleId);
    if (input.driverRequestId) this.requireDriverRequest(actor, input.driverRequestId);
    const startsAt = requiredIso(input.startsAt, "startsAt");
    const endsAt = requiredIso(input.endsAt, "endsAt");
    if (Date.parse(endsAt) <= Date.parse(startsAt)) throw new FmsError("HANDOVER_RANGE_INVALID", "endsAt must be after startsAt");
    const at = nowIso();
    const handover: FmsShiftHandover = {
      id: createId("fho"),
      organizationId: actor.organization.id,
      fromUserId,
      toUserId,
      vehicleId: input.vehicleId,
      city: input.city?.trim() || undefined,
      startsAt,
      endsAt,
      notes: input.notes?.trim() || undefined,
      status: "planned",
      driverRequestId: input.driverRequestId,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.shiftHandovers.set(handover.id, handover);
    if (input.driverRequestId) {
      const request = this.requireDriverRequest(actor, input.driverRequestId);
      request.status = "accepted";
      request.handoverId = handover.id;
      request.acceptedByUserId = actor.user.id;
      request.updatedAt = at;
    }
    this.publishPlanning(actor, {
      type: "shift_handover_created",
      message: "FMS handover created",
      payload: { handoverId: handover.id, vehicleId: handover.vehicleId, city: handover.city }
    });
    return clone(handover);
  }

  completeShiftHandover(actor: Actor, handoverId: string) {
    return this.closeShiftHandover(actor, handoverId, "completed");
  }

  cancelShiftHandover(actor: Actor, handoverId: string) {
    return this.closeShiftHandover(actor, handoverId, "cancelled");
  }

  listDriverRequests(actor: Actor, filter: { vehicleId?: string; status?: FmsDriverRequest["status"] } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.driverRequests.values()]
      .filter((request) => request.organizationId === actor.organization.id)
      .filter((request) => !filter.vehicleId || request.vehicleId === filter.vehicleId)
      .filter((request) => !filter.status || request.status === filter.status)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .map(clone);
  }

  createDriverRequest(actor: Actor, input: CreateDriverRequestInput) {
    const vehicle = this.requireVehicle(actor, input.vehicleId ?? "");
    const description = input.description?.trim();
    if (!description) throw new FmsError("DRIVER_REQUEST_DESCRIPTION_REQUIRED", "description is required");
    const requestedAt = optionalIso(input.requestedAt, "requestedAt") ?? nowIso();
    const driver = this.resolveDriver(actor, input.driverId);
    const at = nowIso();
    const request: FmsDriverRequest = {
      id: createId("fdr"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      driverId: driver?.id,
      userId: actor.user.id,
      requestType: input.requestType ?? "service",
      severity: input.severity ?? "medium",
      description,
      requestedAt,
      status: "open",
      createdAt: at,
      updatedAt: at
    };
    this.driverRequests.set(request.id, request);
    return clone(request);
  }

  listServiceWorks(actor: Actor, filter: { vehicleId?: string; status?: FmsServiceWork["status"] } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.serviceWorks.values()]
      .filter((work) => work.organizationId === actor.organization.id)
      .filter((work) => !filter.vehicleId || work.vehicleId === filter.vehicleId)
      .filter((work) => !filter.status || work.status === filter.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createServiceWork(actor: Actor, input: CreateServiceWorkInput) {
    const linkedPlan = input.maintenancePlanId ? this.requireMaintenancePlan(actor, input.maintenancePlanId) : undefined;
    const linkedRequest = input.driverRequestId ? this.requireDriverRequest(actor, input.driverRequestId) : undefined;
    const vehicleId = linkedPlan?.vehicleId ?? linkedRequest?.vehicleId ?? input.vehicleId;
    const vehicle = this.requireVehicle(actor, vehicleId ?? "");
    if (linkedPlan && linkedPlan.vehicleId !== vehicle.id) throw new FmsError("MAINTENANCE_PLAN_VEHICLE_MISMATCH", "maintenance plan belongs to another vehicle", 409);
    if (linkedRequest && linkedRequest.vehicleId !== vehicle.id) throw new FmsError("DRIVER_REQUEST_VEHICLE_MISMATCH", "driver request belongs to another vehicle", 409);

    let maintenancePlanId = linkedPlan?.id;
    if (!maintenancePlanId && input.startsAt && input.endsAt) {
      const createdPlan = this.createMaintenancePlan(actor, {
        vehicleId: vehicle.id,
        type: input.type ?? serviceKindFromRequest(linkedRequest?.requestType) ?? "maintenance",
        city: input.city,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        reason: input.notes?.trim() || linkedRequest?.description || "FMS service work window",
        driverRequestId: linkedRequest?.id
      });
      maintenancePlanId = createdPlan.id;
    }

    const at = nowIso();
    const work: FmsServiceWork = {
      id: createId("fsw"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      maintenancePlanId,
      driverRequestId: linkedRequest?.id,
      type: input.type ?? linkedPlan?.type ?? serviceKindFromRequest(linkedRequest?.requestType) ?? "maintenance",
      servicePoint: input.servicePoint?.trim() || undefined,
      assignedMechanicUserId: input.assignedMechanicUserId?.trim() || undefined,
      status: input.startsAt && Date.parse(input.startsAt) <= Date.now() ? "in_progress" : "planned",
      notes: input.notes?.trim() || undefined,
      startedAt: input.startsAt ? optionalIso(input.startsAt, "startsAt") ?? undefined : undefined,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.serviceWorks.set(work.id, work);
    if (maintenancePlanId) {
      const plan = this.requireMaintenancePlan(actor, maintenancePlanId);
      plan.serviceWorkId = work.id;
      plan.status = work.status === "in_progress" ? "active" : plan.status;
      plan.updatedAt = at;
    }
    if (linkedRequest) {
      linkedRequest.status = work.status === "in_progress" ? "in_service" : "accepted";
      linkedRequest.serviceWorkId = work.id;
      linkedRequest.acceptedByUserId = actor.user.id;
      linkedRequest.updatedAt = at;
    }
    return clone(work);
  }

  updateServiceWorkStatus(actor: Actor, serviceWorkId: string, input: UpdateServiceWorkStatusInput) {
    const work = this.requireServiceWork(actor, serviceWorkId);
    const at = nowIso();
    if (input.status) {
      work.status = input.status;
      if (input.status === "in_progress" && !work.startedAt) work.startedAt = at;
      if (input.status === "completed" || input.status === "cancelled") work.completedAt = at;
    }
    if (input.notes !== undefined) work.notes = input.notes?.trim() || undefined;
    if (input.assignedMechanicUserId !== undefined) work.assignedMechanicUserId = input.assignedMechanicUserId?.trim() || undefined;
    work.updatedAt = at;

    const plan = work.maintenancePlanId ? this.requireMaintenancePlan(actor, work.maintenancePlanId) : undefined;
    if (plan) {
      if (work.status === "in_progress" || work.status === "quality_check" || work.status === "released") {
        plan.status = "active";
      } else if (work.status === "completed") {
        plan.status = "completed";
        plan.completedAt = at;
        this.publishPlanning(actor, {
          type: "service_window_completed",
          message: "FMS service window completed",
          payload: { serviceWindowId: plan.id, vehicleId: plan.vehicleId, serviceWorkId: work.id }
        });
      } else if (work.status === "cancelled") {
        plan.status = "cancelled";
        plan.cancelledAt = at;
      }
      plan.updatedAt = at;
    }

    if (work.driverRequestId) {
      const request = this.requireDriverRequest(actor, work.driverRequestId);
      if (work.status === "planned") request.status = "accepted";
      if (work.status === "in_progress" || work.status === "quality_check" || work.status === "released") request.status = "in_service";
      if (work.status === "completed") {
        request.status = "resolved";
        request.resolvedAt = at;
      }
      if (work.status === "cancelled") {
        request.status = "rejected";
        request.rejectionReason = work.notes || "Service work cancelled";
      }
      request.updatedAt = at;
    }

    return clone(work);
  }

  listInspectionRecords(actor: Actor, filter: { vehicleId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.inspectionRecords.values()]
      .filter((record) => record.organizationId === actor.organization.id)
      .filter((record) => !filter.vehicleId || record.vehicleId === filter.vehicleId)
      .sort((a, b) => b.inspectedAt.localeCompare(a.inspectedAt))
      .map(clone);
  }

  createInspectionRecord(actor: Actor, input: CreateInspectionRecordInput) {
    const serviceWork = input.serviceWorkId ? this.requireServiceWork(actor, input.serviceWorkId) : undefined;
    const vehicleId = serviceWork?.vehicleId ?? input.vehicleId;
    const vehicle = this.requireVehicle(actor, vehicleId ?? "");
    const inspectedAt = optionalIso(input.inspectedAt, "inspectedAt") ?? nowIso();
    const findings = (input.findings ?? []).map((item) => item.trim()).filter(Boolean);
    const verdict = input.verdict ?? "warning";
    const record: FmsInspectionRecord = {
      id: createId("fin"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      serviceWorkId: serviceWork?.id,
      inspectionType: input.inspectionType ?? "pre_trip",
      verdict,
      summary: input.summary?.trim() || undefined,
      findings,
      inspectedAt,
      inspectorUserId: actor.user.id,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    this.inspectionRecords.set(record.id, record);
    if (record.verdict === "failed") {
      this.setVehicleReleaseReadinessInternal(actor, vehicle.id, {
        status: "blocked",
        reason: record.summary || "Inspection failed",
        source: "inspection",
        serviceWorkId: record.serviceWorkId
      });
    }
    return clone(record);
  }

  listResourceDocuments(actor: Actor, filter: { vehicleId?: string; entityType?: FmsResourceDocument["entityType"]; entityId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.resourceDocuments.values()]
      .filter((document) => document.organizationId === actor.organization.id)
      .filter((document) => !filter.vehicleId || document.vehicleId === filter.vehicleId)
      .filter((document) => !filter.entityType || document.entityType === filter.entityType)
      .filter((document) => !filter.entityId || document.entityId === filter.entityId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createResourceDocument(actor: Actor, input: CreateResourceDocumentInput) {
    const vehicle = this.requireVehicle(actor, input.vehicleId ?? "");
    const entityType = input.entityType;
    const entityId = input.entityId?.trim();
    if (!entityType) throw new FmsError("RESOURCE_DOCUMENT_ENTITY_TYPE_REQUIRED", "entityType is required");
    if (!entityId) throw new FmsError("RESOURCE_DOCUMENT_ENTITY_ID_REQUIRED", "entityId is required");
    const title = input.title?.trim() || input.filename?.trim() || input.documentType?.trim();
    if (!title) throw new FmsError("RESOURCE_DOCUMENT_TITLE_REQUIRED", "title is required");
    const documentType = input.documentType?.trim() || "attachment";
    let fileId: string | undefined;
    let filename = input.filename?.trim() || undefined;
    let contentType = input.contentType?.trim() || undefined;
    let byteSize = input.byteSize;
    if (input.base64) {
      if (!filename) throw new FmsError("RESOURCE_DOCUMENT_FILENAME_REQUIRED", "filename is required when base64 content is provided");
      if (!contentType) throw new FmsError("RESOURCE_DOCUMENT_CONTENT_TYPE_REQUIRED", "contentType is required when base64 content is provided");
      const file = this.core.createFile(actor, {
        filename,
        contentType,
        byteSize: byteSize ?? 0,
        entityType: "fms_resource_document",
        entityId,
        base64: input.base64
      });
      fileId = file.id;
      filename = file.filename;
      contentType = file.contentType;
      byteSize = file.byteSize;
    }
    const document: FmsResourceDocument = {
      id: createId("frd"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      entityType,
      entityId,
      title,
      documentType,
      fileId,
      filename,
      contentType,
      byteSize,
      externalUrl: input.externalUrl?.trim() || undefined,
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.resourceDocuments.set(document.id, document);
    return clone(document);
  }

  listReadinessEvidence(actor: Actor, filter: { vehicleId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.readinessEvidence.values()]
      .filter((evidence) => evidence.organizationId === actor.organization.id)
      .filter((evidence) => !filter.vehicleId || evidence.vehicleId === filter.vehicleId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  createReadinessEvidence(actor: Actor, input: CreateReadinessEvidenceInput) {
    const vehicle = this.requireVehicle(actor, input.vehicleId ?? "");
    const evidenceId = createId("fre");
    const at = nowIso();
    const summary = input.summary?.trim() || input.filename?.trim();
    if (!summary) throw new FmsError("READINESS_EVIDENCE_SUMMARY_REQUIRED", "summary is required");

    let fileId: string | undefined;
    if (input.base64) {
      const filename = input.filename?.trim();
      const contentType = input.contentType?.trim();
      if (!filename) throw new FmsError("READINESS_EVIDENCE_FILENAME_REQUIRED", "filename is required when base64 content is provided");
      if (!contentType) throw new FmsError("READINESS_EVIDENCE_CONTENT_TYPE_REQUIRED", "contentType is required when base64 content is provided");
      const file = this.core.createFile(actor, {
        filename,
        contentType,
        byteSize: input.byteSize ?? 0,
        entityType: "fms_readiness_evidence",
        entityId: evidenceId,
        base64: input.base64
      });
      fileId = file.id;
      const document: FmsResourceDocument = {
        id: createId("frd"),
        organizationId: actor.organization.id,
        vehicleId: vehicle.id,
        entityType: "readiness_evidence",
        entityId: evidenceId,
        title: summary,
        documentType: input.evidenceType ?? "document",
        fileId: file.id,
        filename: file.filename,
        contentType: file.contentType,
        byteSize: file.byteSize,
        createdByUserId: actor.user.id,
        createdAt: at
      };
      this.resourceDocuments.set(document.id, document);
    }

    const evidence: FmsReadinessEvidence = {
      id: evidenceId,
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      sourceType: input.sourceType ?? "manual",
      sourceId: input.sourceId?.trim() || undefined,
      evidenceType: input.evidenceType ?? "note",
      summary,
      status: actor.session.clientType === "mobile_driver" ? "pending" : "accepted",
      fileId,
      createdByUserId: actor.user.id,
      createdAt: at
    };
    this.readinessEvidence.set(evidence.id, evidence);
    return clone(evidence);
  }

  listServicePointEvents(actor: Actor, filter: { vehicleId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.servicePointEvents.values()]
      .filter((event) => event.organizationId === actor.organization.id)
      .filter((event) => !filter.vehicleId || event.vehicleId === filter.vehicleId)
      .sort((a, b) => b.eventAt.localeCompare(a.eventAt))
      .map(clone);
  }

  createServicePointEvent(actor: Actor, input: CreateServicePointEventInput) {
    const work = input.serviceWorkId ? this.requireServiceWork(actor, input.serviceWorkId) : undefined;
    const vehicle = this.requireVehicle(actor, work?.vehicleId ?? input.vehicleId ?? "");
    const eventAt = optionalIso(input.eventAt, "eventAt") ?? nowIso();
    const eventType = input.eventType;
    if (!eventType) throw new FmsError("SERVICE_POINT_EVENT_TYPE_REQUIRED", "eventType is required");

    if (work && ["arrived", "inspection_started", "service_started"].includes(eventType) && work.status === "planned") {
      this.updateServiceWorkStatus(actor, work.id, { status: "in_progress" });
    }
    if (work && eventType === "service_completed" && work.status !== "completed" && work.status !== "cancelled") {
      this.updateServiceWorkStatus(actor, work.id, { status: "quality_check" });
    }

    let readinessStatusAfter: FmsVehicleReadiness["status"] | undefined;
    if (eventType === "released_to_trip") {
      readinessStatusAfter = "ready";
      this.setVehicleReleaseReadinessInternal(actor, vehicle.id, {
        status: "ready",
        reason: input.notes?.trim() || "Released to trip",
        source: "service_point",
        serviceWorkId: work?.id
      });
      if (work && work.status !== "completed" && work.status !== "cancelled") {
        this.updateServiceWorkStatus(actor, work.id, { status: "released" });
      }
      const evidence: FmsReadinessEvidence = {
        id: createId("fre"),
        organizationId: actor.organization.id,
        vehicleId: vehicle.id,
        sourceType: "service_point",
        sourceId: work?.id,
        evidenceType: "checklist",
        summary: input.notes?.trim() || "Service point released vehicle to trip",
        status: "accepted",
        createdByUserId: actor.user.id,
        createdAt: nowIso(),
        reviewedByUserId: actor.user.id,
        reviewedAt: nowIso()
      };
      this.readinessEvidence.set(evidence.id, evidence);
    }

    const event: FmsServicePointEvent = {
      id: createId("fse"),
      organizationId: actor.organization.id,
      vehicleId: vehicle.id,
      serviceWorkId: work?.id,
      eventType,
      servicePoint: input.servicePoint?.trim() || work?.servicePoint,
      notes: input.notes?.trim() || undefined,
      eventAt,
      readinessStatusAfter,
      createdByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.servicePointEvents.set(event.id, event);
    return clone(event);
  }

  listReleaseReadiness(actor: Actor, filter: { vehicleId?: string } = {}) {
    if (filter.vehicleId) this.requireVehicle(actor, filter.vehicleId);
    return [...this.releaseReadinessRecords.values()]
      .filter((record) => record.organizationId === actor.organization.id)
      .filter((record) => !filter.vehicleId || record.vehicleId === filter.vehicleId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  setVehicleReleaseReadiness(actor: Actor, vehicleId: string, input: UpdateReleaseReadinessInput) {
    this.requireVehicle(actor, vehicleId);
    return this.setVehicleReleaseReadinessInternal(actor, vehicleId, input);
  }

  getVehicleReadiness(actor: Actor, vehicleId: string, query: FmsVehicleReadinessQuery = {}): FmsVehicleReadiness {
    const vehicle = this.requireVehicle(actor, vehicleId);
    const range = normalizeReadinessRange(query);
    const activeServiceWindow = this.listPlanningServiceWindows(actor, { vehicleId: vehicle.id, from: range.from, to: range.to })
      .find((window) => window.status !== "cancelled");
    const shiftHandovers = this.listPlanningShiftHandovers(actor, {
      vehicleId: vehicle.id,
      from: range.from,
      to: range.to,
      activeOnly: true
    });
    const openDriverRequests = this.listDriverRequests(actor, { vehicleId: vehicle.id })
      .filter((request) => ["open", "accepted", "in_service"].includes(request.status));
    const openServiceWorks = this.listServiceWorks(actor, { vehicleId: vehicle.id })
      .filter((work) => !["completed", "cancelled"].includes(work.status));
    const latestInspection = this.listInspectionRecords(actor, { vehicleId: vehicle.id })[0];
    const latestReleaseReadiness = this.latestReleaseReadiness(actor, vehicle.id);
    const evidence = this.listReadinessEvidence(actor, { vehicleId: vehicle.id }).slice(0, 10);
    const blockers: string[] = [];

    if (vehicle.status === "maintenance") blockers.push("vehicle is in maintenance");
    else if (vehicle.status === "blocked") blockers.push("vehicle is blocked");
    else if (vehicle.status !== "active") blockers.push(`vehicle status is ${vehicle.status}`);

    if (activeServiceWindow) blockers.push(activeServiceWindow.reason);

    const blockingWork = openServiceWorks.find((work) => work.status === "in_progress" || work.status === "quality_check");
    if (blockingWork && !activeServiceWindow) {
      blockers.push(`service work ${blockingWork.status.replaceAll("_", " ")}${blockingWork.servicePoint ? ` at ${blockingWork.servicePoint}` : ""}`);
    }

    const blockingRequest = openDriverRequests.find((request) => request.severity === "critical");
    if (blockingRequest) blockers.push(`critical driver request: ${blockingRequest.description}`);

    if (latestInspection?.verdict === "failed" && inspectionStillBlocks(latestInspection, latestReleaseReadiness)) {
      blockers.push(latestInspection.summary || "inspection failed");
    }

    if (latestReleaseReadiness?.status === "blocked" && releaseStillBlocks(latestReleaseReadiness, range.from)) {
      blockers.push(latestReleaseReadiness.reason || "vehicle release is blocked");
    }

    const uniqueBlockers = [...new Set(blockers)];
    return {
      vehicleId: vehicle.id,
      status: uniqueBlockers.length === 0 ? "ready" : "blocked",
      readyForAssignment: uniqueBlockers.length === 0,
      checkedAt: nowIso(),
      reason: uniqueBlockers[0],
      blockers: uniqueBlockers,
      activeServiceWindow: activeServiceWindow ? clone(activeServiceWindow) : undefined,
      shiftHandovers,
      openDriverRequests: openDriverRequests.map(clone),
      openServiceWorks: openServiceWorks.map(clone),
      latestInspection: latestInspection ? clone(latestInspection) : undefined,
      latestReleaseReadiness: latestReleaseReadiness ? clone(latestReleaseReadiness) : undefined,
      evidence
    };
  }

  assertVehicleReadyForAssignment(actor: Actor, input: { vehicleId: string; orderId?: string; from?: string; to?: string }) {
    const readiness = this.getVehicleReadiness(actor, input.vehicleId, { from: input.from, to: input.to });
    if (readiness.readyForAssignment) return readiness;
    throw new FmsError("FMS_VEHICLE_NOT_READY", "Vehicle is not ready for assignment", 409, {
      orderId: input.orderId,
      vehicleId: input.vehicleId,
      status: readiness.status,
      blockers: readiness.blockers,
      activeServiceWindow: readiness.activeServiceWindow,
      latestInspection: readiness.latestInspection,
      latestReleaseReadiness: readiness.latestReleaseReadiness
    });
  }

  private closeShiftHandover(actor: Actor, handoverId: string, status: "completed" | "cancelled") {
    const handover = this.requireShiftHandover(actor, handoverId);
    if (handover.status === status) return clone(handover);
    const at = nowIso();
    handover.status = status;
    handover.updatedAt = at;
    if (status === "completed") handover.completedAt = at;
    if (status === "cancelled") handover.cancelledAt = at;
    if (handover.driverRequestId) {
      const request = this.requireDriverRequest(actor, handover.driverRequestId);
      request.status = status === "completed" ? "resolved" : "rejected";
      request.resolvedAt = status === "completed" ? at : undefined;
      request.rejectionReason = status === "cancelled" ? handover.notes || "handover cancelled" : undefined;
      request.updatedAt = at;
    }
    this.publishPlanning(actor, {
      type: status === "completed" ? "shift_handover_completed" : "shift_handover_cancelled",
      message: `FMS handover ${status}`,
      payload: { handoverId: handover.id, vehicleId: handover.vehicleId }
    });
    return clone(handover);
  }

  private setVehicleReleaseReadinessInternal(actor: Actor, vehicleId: string, input: UpdateReleaseReadinessInput) {
    const evidenceIds = (input.evidenceIds ?? []).map((item) => item.trim()).filter(Boolean);
    for (const evidenceId of evidenceIds) {
      this.requireReadinessEvidence(actor, evidenceId);
    }
    if (input.serviceWorkId) this.requireServiceWork(actor, input.serviceWorkId);
    const at = nowIso();
    const record: FmsReleaseReadinessRecord = {
      id: createId("frr"),
      organizationId: actor.organization.id,
      vehicleId,
      status: input.status ?? "blocked",
      reason: input.reason?.trim() || undefined,
      source: input.source ?? "manual_release",
      evidenceIds,
      serviceWorkId: input.serviceWorkId?.trim() || undefined,
      validUntil: optionalIso(input.validUntil, "validUntil") ?? undefined,
      createdByUserId: actor.user.id,
      createdAt: at,
      updatedAt: at
    };
    this.releaseReadinessRecords.set(record.id, record);
    if (record.serviceWorkId && record.status === "ready") {
      const work = this.requireServiceWork(actor, record.serviceWorkId);
      work.status = "released";
      work.updatedAt = at;
      if (work.driverRequestId) {
        const request = this.requireDriverRequest(actor, work.driverRequestId);
        request.status = "resolved";
        request.resolvedAt = at;
        request.updatedAt = at;
      }
    }
    return clone(record);
  }

  private publishPlanning(actor: Actor, event: FmsPlanningProjectionEvent) {
    this.planningProjectionSink?.(actor, event);
  }

  private latestReleaseReadiness(actor: Actor, vehicleId: string) {
    const records = [...this.releaseReadinessRecords.values()]
      .filter((record) => record.organizationId === actor.organization.id && record.vehicleId === vehicleId);
    return records.length > 0 ? clone(records[records.length - 1]!) : undefined;
  }

  private resolveDriver(actor: Actor, driverId?: string) {
    if (driverId?.trim()) {
      const driver = this.masterData.listDrivers(actor, true).find((candidate) => candidate.id === driverId.trim());
      if (!driver || driver.status === "archived") throw new FmsError("DRIVER_NOT_FOUND", "Driver not found", 404);
      return driver;
    }
    return this.masterData.listDrivers(actor, true).find((candidate) => candidate.userId === actor.user.id);
  }

  private requireVehicle(actor: Actor, vehicleId: string) {
    const vehicle = this.masterData.listVehicles(actor, true).find((candidate) => candidate.id === vehicleId);
    if (!vehicle || vehicle.status === "archived") throw new FmsError("VEHICLE_NOT_FOUND", "Vehicle not found", 404);
    return vehicle;
  }

  private requireMaintenancePlan(actor: Actor, maintenancePlanId: string) {
    const plan = this.maintenancePlans.get(maintenancePlanId);
    if (!plan || plan.organizationId !== actor.organization.id) throw new FmsError("MAINTENANCE_PLAN_NOT_FOUND", "Maintenance plan not found", 404);
    return plan;
  }

  private requireShiftHandover(actor: Actor, handoverId: string) {
    const handover = this.shiftHandovers.get(handoverId);
    if (!handover || handover.organizationId !== actor.organization.id) throw new FmsError("HANDOVER_NOT_FOUND", "Handover not found", 404);
    return handover;
  }

  private requireDriverRequest(actor: Actor, driverRequestId: string) {
    const request = this.driverRequests.get(driverRequestId);
    if (!request || request.organizationId !== actor.organization.id) throw new FmsError("DRIVER_REQUEST_NOT_FOUND", "Driver request not found", 404);
    return request;
  }

  private requireServiceWork(actor: Actor, serviceWorkId: string) {
    const work = this.serviceWorks.get(serviceWorkId);
    if (!work || work.organizationId !== actor.organization.id) throw new FmsError("SERVICE_WORK_NOT_FOUND", "Service work not found", 404);
    return work;
  }

  private requireReadinessEvidence(actor: Actor, evidenceId: string) {
    const evidence = this.readinessEvidence.get(evidenceId);
    if (!evidence || evidence.organizationId !== actor.organization.id) throw new FmsError("READINESS_EVIDENCE_NOT_FOUND", "Readiness evidence not found", 404);
    return evidence;
  }
}

function toPlanningServiceWindow(plan: FmsMaintenancePlan): FmsPlanningServiceWindow | null {
  if (plan.status === "completed") return null;
  return {
    id: plan.id,
    organizationId: plan.organizationId,
    vehicleId: plan.vehicleId,
    type: plan.type,
    city: plan.city,
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    reason: plan.reason,
    status: plan.status === "cancelled"
      ? "cancelled"
      : (Date.parse(plan.startsAt) <= Date.now() && Date.parse(plan.endsAt) >= Date.now()) || plan.status === "active"
        ? "active"
        : "planned",
    createdByUserId: plan.createdByUserId,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    cancelledAt: plan.cancelledAt,
    cancelReason: plan.cancelReason
  };
}

function normalizeOptionalRange(input: { from?: string; to?: string }) {
  if (!input.from && !input.to) return null;
  const from = input.from?.trim() || nowIso();
  const to = input.to?.trim() || new Date(Date.parse(from) + 7 * 86_400_000).toISOString();
  if (Number.isNaN(Date.parse(from))) throw new FmsError("DATE_INVALID", "from must be a valid ISO date", 400, { field: "from" });
  if (Number.isNaN(Date.parse(to))) throw new FmsError("DATE_INVALID", "to must be a valid ISO date", 400, { field: "to" });
  if (Date.parse(to) <= Date.parse(from)) throw new FmsError("DATE_RANGE_INVALID", "to must be after from");
  return { from, to };
}

function normalizeReadinessRange(query: FmsVehicleReadinessQuery) {
  const from = query.from?.trim() || nowIso();
  const to = query.to?.trim() || new Date(Date.parse(from) + 7 * 86_400_000).toISOString();
  if (Number.isNaN(Date.parse(from))) throw new FmsError("DATE_INVALID", "from must be a valid ISO date", 400, { field: "from" });
  if (Number.isNaN(Date.parse(to))) throw new FmsError("DATE_INVALID", "to must be a valid ISO date", 400, { field: "to" });
  if (Date.parse(to) <= Date.parse(from)) throw new FmsError("DATE_RANGE_INVALID", "to must be after from");
  return { from, to };
}

function requiredIso(value: string | undefined, field: string) {
  const normalized = value?.trim();
  if (!normalized) throw new FmsError("DATE_REQUIRED", `${field} is required`, 400, { field });
  if (Number.isNaN(Date.parse(normalized))) throw new FmsError("DATE_INVALID", `${field} must be a valid ISO date`, 400, { field });
  return normalized;
}

function optionalIso(value: string | undefined, field: string) {
  const normalized = value?.trim();
  if (!normalized) return undefined;
  if (Number.isNaN(Date.parse(normalized))) throw new FmsError("DATE_INVALID", `${field} must be a valid ISO date`, 400, { field });
  return normalized;
}

function inspectionStillBlocks(record: FmsInspectionRecord, release?: FmsReleaseReadinessRecord) {
  if (!release || release.status !== "ready") return true;
  return Date.parse(release.createdAt) < Date.parse(record.inspectedAt);
}

function releaseStillBlocks(record: FmsReleaseReadinessRecord, from: string) {
  return !record.validUntil || Date.parse(record.validUntil) >= Date.parse(from);
}

function serviceKindFromRequest(requestType?: FmsDriverRequest["requestType"]) {
  if (!requestType) return undefined;
  return requestType === "handover" ? "other" : requestType;
}

function overlaps(startA?: string, endA?: string, startB?: string, endB?: string) {
  if (!startA || !endA || !startB || !endB) return false;
  return Date.parse(startA) < Date.parse(endB) && Date.parse(startB) < Date.parse(endA);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export const fmsStore = new FmsStore();
fmsStore.bindTmsAssignmentGuard(tmsStore);
