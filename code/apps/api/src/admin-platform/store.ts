import type { CorePermission } from "../../../../packages/shared/src/contracts.ts";
import { bindPermissionGuard } from "../core/auth.ts";
import { coreStore, CoreStore } from "../core/store.ts";
import { createId, createToken, daysFromNow, nowIso } from "../core/security.ts";
import type { Actor, PublicUser } from "../core/types.ts";
import { documentsStore, DocumentsStore } from "../documents/store.ts";
import { integrationsStore, IntegrationsStore } from "../integrations/store.ts";
import { masterDataStore, MasterDataStore } from "../master-data/store.ts";
import { routingStore, RoutingStore } from "../routing/store.ts";
import { TmsError, tmsStore, type TmsFormPolicy } from "../tms/store.ts";
import type { CreateOrderInput, OrderCargo, OrderPoint } from "../tms/types.ts";
import {
  billingEditions,
  dynamicFieldCatalog,
  dynamicFieldEntities,
  moduleDefinitions,
  modulePermissionMap,
  type AdminCatalogItem,
  type AdminModuleKey,
  type AdminPlatformWorkspace,
  type BillingEdition,
  type CreateBillingDocumentInput,
  type CreateBillingPaymentInput,
  type CreateBillingWriteOffInput,
  type DynamicFieldDefinition,
  type DynamicFieldEntity,
  type DynamicFieldSchema,
  type LicenseStatus,
  type OrganizationFeatureModule,
  type PermissionGuardDecision,
  type PlatformBillingAccount,
  type PlatformBillingDocument,
  type PlatformBillingPayment,
  type PlatformBillingWriteOff,
  type ServiceUser,
  type ServiceUserInput,
  type UpdateBillingAccountInput,
  type UpdateFieldSchemaInput,
  type UpdateModuleInput
} from "./types.ts";

const activeLicenseStatuses = new Set<LicenseStatus>(["trial", "active", "grace"]);

export class AdminPlatformError extends Error {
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

export class AdminPlatformStore implements TmsFormPolicy {
  modules = new Map<string, OrganizationFeatureModule>();
  fieldSchemas = new Map<string, DynamicFieldSchema>();
  serviceUsers = new Map<string, ServiceUser>();
  billingAccounts = new Map<string, PlatformBillingAccount>();
  billingDocuments = new Map<string, PlatformBillingDocument>();
  billingPayments = new Map<string, PlatformBillingPayment>();
  billingWriteOffs = new Map<string, PlatformBillingWriteOff>();
  billingDocumentSequence = 1;

  private core: CoreStore;
  private routing: RoutingStore;
  private documents: DocumentsStore;
  private integrations: IntegrationsStore;
  private masterData: MasterDataStore;

  constructor(
    core: CoreStore = coreStore,
    routing: RoutingStore = routingStore,
    documents: DocumentsStore = documentsStore,
    integrations: IntegrationsStore = integrationsStore,
    masterData: MasterDataStore = masterDataStore
  ) {
    this.core = core;
    this.routing = routing;
    this.documents = documents;
    this.integrations = integrations;
    this.masterData = masterData;
  }

  getWorkspace(actor: Actor): AdminPlatformWorkspace {
    return {
      modules: this.listModules(actor),
      fieldSchemas: this.listFieldSchemas(actor),
      serviceUsers: this.listServiceUsers(actor),
      billingAccount: this.getBillingAccount(actor),
      billingDocuments: this.listBillingDocuments(actor),
      billingPayments: this.listBillingPayments(actor),
      billingWriteOffs: this.listBillingWriteOffs(actor),
      billingSummary: this.getBillingSummary(actor),
      moduleCatalog: moduleDefinitions.map(clone),
      fieldCatalog: structuredClone(dynamicFieldCatalog),
      catalog: {
        routeTemplates: this.routing.listTemplates(actor).map((item) => toCatalogItem(item.id, item.name, `${item.pointAddresses.length} points`)),
        documentTemplates: this.documents.listTemplates(actor).map((item) => toCatalogItem(item.id, item.code, `${item.name} · v${item.version}`)),
        integrationSystems: this.integrations.listSystems(actor).map((item) => toCatalogItem(item.id, item.code, `${item.type} · ${item.status}`)),
        classifications: buildClassificationCatalog(actor, this.masterData)
      }
    };
  }

  listModules(actor: Actor) {
    this.ensureOrganizationModules(actor.organization.id);
    return moduleDefinitions
      .map((definition) => this.modules.get(moduleRecordId(actor.organization.id, definition.key)))
      .filter(Boolean)
      .map((item) => clone(item as OrganizationFeatureModule));
  }

  updateModule(actor: Actor, key: AdminModuleKey, input: UpdateModuleInput) {
    const module = this.requireModule(actor.organization.id, key);
    if (typeof input.enabled === "boolean") module.enabled = input.enabled;
    if (input.minimumEdition && billingEditions.includes(input.minimumEdition)) module.minimumEdition = input.minimumEdition;
    module.updatedAt = nowIso();
    if (typeof input.earlyAccessEnabled === "boolean" && module.earlyAccessFlagKey) {
      this.core.ensureFeatureFlag(actor.organization.id, module.earlyAccessFlagKey, `Early access for ${module.key}`, false);
      this.core.updateFeatureFlag(actor, module.earlyAccessFlagKey, input.earlyAccessEnabled);
    }
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.module_updated", "organization_feature_module", module.id, {
      key,
      enabled: module.enabled,
      minimumEdition: module.minimumEdition,
      earlyAccessEnabled: input.earlyAccessEnabled
    });
    return {
      module: clone(module),
      effective: this.moduleState(actor, module)
    };
  }

  listFieldSchemas(actor: Actor, entityType?: DynamicFieldEntity) {
    this.ensureFieldSchemas(actor.organization.id);
    return dynamicFieldEntities
      .flatMap((entity) => dynamicFieldCatalog[entity].map((definition) => this.fieldSchemas.get(fieldSchemaId(actor.organization.id, entity, definition.fieldKey))))
      .filter(Boolean)
      .filter((schema) => !entityType || schema?.entityType === entityType)
      .map((schema) => clone(schema as DynamicFieldSchema));
  }

  updateFieldSchema(actor: Actor, entityType: DynamicFieldEntity, fieldKey: string, input: UpdateFieldSchemaInput) {
    const definition = findFieldDefinition(entityType, fieldKey);
    if (!definition) throw new AdminPlatformError("FIELD_SCHEMA_NOT_FOUND", "Field schema definition not found", 404);
    const schema = this.requireFieldSchema(actor.organization.id, entityType, fieldKey);
    if (input.visible !== undefined && definition.configurableVisibility === false && input.visible !== schema.visible) {
      throw new AdminPlatformError("FIELD_VISIBILITY_LOCKED", `${schema.label} visibility is locked`);
    }
    if (input.required !== undefined && definition.configurableRequired === false && input.required !== schema.required) {
      throw new AdminPlatformError("FIELD_REQUIRED_LOCKED", `${schema.label} required flag is locked`);
    }
    if (typeof input.visible === "boolean") schema.visible = input.visible;
    if (typeof input.required === "boolean") schema.required = input.required;
    if (!schema.visible && schema.required) {
      throw new AdminPlatformError("FIELD_SCHEMA_INVALID", "Field cannot be required while hidden");
    }
    if (input.helpText !== undefined) schema.helpText = input.helpText.trim() || undefined;
    schema.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.field_schema_updated", "dynamic_field_schema", schema.id, {
      entityType,
      fieldKey,
      visible: schema.visible,
      required: schema.required
    });
    return clone(schema);
  }

  listServiceUsers(actor: Actor) {
    return [...this.serviceUsers.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }

  createServiceUser(actor: Actor, input: ServiceUserInput) {
    const name = input.name?.trim();
    if (!name) throw new AdminPlatformError("SERVICE_USER_NAME_REQUIRED", "name is required");
    const issuedPassword = createServicePassword();
    const email = input.email?.trim().toLowerCase() || buildServiceUserEmail(actor.organization.id, name);
    const created = this.core.createUser(actor, {
      email,
      fullName: name,
      password: issuedPassword,
      roleCodes: ["integration_user"]
    });
    const at = nowIso();
    const serviceUser: ServiceUser = {
      id: createId("svcusr"),
      organizationId: actor.organization.id,
      userId: created.id,
      systemId: input.systemId?.trim() || undefined,
      name,
      email: created.email,
      status: "active",
      scopes: [...new Set((input.scopes ?? []).map((scope) => scope.trim()).filter(Boolean))],
      createdAt: at,
      updatedAt: at,
      lastRotatedAt: at
    };
    this.serviceUsers.set(serviceUser.id, serviceUser);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.service_user_created", "service_user", serviceUser.id, {
      userId: serviceUser.userId,
      systemId: serviceUser.systemId,
      scopes: serviceUser.scopes
    });
    return {
      serviceUser: clone(serviceUser),
      credentials: {
        email: serviceUser.email,
        password: issuedPassword
      }
    };
  }

  rotateServiceUser(actor: Actor, serviceUserId: string) {
    const serviceUser = this.requireServiceUser(actor.organization.id, serviceUserId);
    const nextPassword = createServicePassword();
    const user = this.core.setUserPassword(actor, serviceUser.userId, nextPassword);
    if (!user) throw new AdminPlatformError("SERVICE_USER_NOT_FOUND", "Service user account missing", 404);
    serviceUser.updatedAt = nowIso();
    serviceUser.lastRotatedAt = serviceUser.updatedAt;
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.service_user_rotated", "service_user", serviceUser.id, {
      userId: serviceUser.userId
    });
    return {
      serviceUser: clone(serviceUser),
      user,
      credentials: {
        email: serviceUser.email,
        password: nextPassword
      }
    };
  }

  disableServiceUser(actor: Actor, serviceUserId: string) {
    const serviceUser = this.requireServiceUser(actor.organization.id, serviceUserId);
    const user = this.core.disableUser(actor, serviceUser.userId);
    if (!user) throw new AdminPlatformError("SERVICE_USER_NOT_FOUND", "Service user account missing", 404);
    serviceUser.status = "disabled";
    serviceUser.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.service_user_disabled", "service_user", serviceUser.id, {
      userId: serviceUser.userId
    });
    return {
      serviceUser: clone(serviceUser),
      user
    };
  }

  getBillingAccount(actor: Actor) {
    return clone(this.ensureBillingAccount(actor.organization.id));
  }

  updateBillingAccount(actor: Actor, input: UpdateBillingAccountInput) {
    const account = this.ensureBillingAccount(actor.organization.id);
    if (input.edition && billingEditions.includes(input.edition)) account.edition = input.edition;
    if (input.licenseStatus && isLicenseStatus(input.licenseStatus)) account.licenseStatus = input.licenseStatus;
    if (input.licenseFrom) account.licenseFrom = input.licenseFrom;
    if (input.licenseTo) account.licenseTo = input.licenseTo;
    if (typeof input.seatsIncluded === "number" && Number.isFinite(input.seatsIncluded) && input.seatsIncluded > 0) {
      account.seatsIncluded = Math.round(input.seatsIncluded);
    }
    if (typeof input.autoRenew === "boolean") account.autoRenew = input.autoRenew;
    if (input.comment !== undefined) account.comment = input.comment.trim() || undefined;
    account.updatedAt = nowIso();
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.billing_account_updated", "platform_billing_account", account.id, {
      edition: account.edition,
      licenseStatus: account.licenseStatus
    });
    return clone(account);
  }

  listBillingDocuments(actor: Actor) {
    return [...this.billingDocuments.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listBillingPayments(actor: Actor) {
    return [...this.billingPayments.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  listBillingWriteOffs(actor: Actor) {
    return [...this.billingWriteOffs.values()]
      .filter((item) => item.organizationId === actor.organization.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  getBillingSummary(actor: Actor) {
    const documents = this.listBillingDocuments(actor);
    const payments = this.listBillingPayments(actor);
    const writeOffs = this.listBillingWriteOffs(actor);
    const paidAmount = roundMoney(payments.reduce((sum, item) => sum + item.amount, 0));
    const writtenOffAmount = roundMoney(writeOffs.reduce((sum, item) => sum + item.amount, 0));
    const outstandingAmount = roundMoney(documents.reduce((sum, item) => sum + outstandingForDocument(item, payments, writeOffs), 0));
    return { outstandingAmount, paidAmount, writtenOffAmount };
  }

  createBillingDocument(actor: Actor, input: CreateBillingDocumentInput) {
    const amount = roundMoney(assertPositiveAmount(input.amount, "amount"));
    const at = nowIso();
    const document: PlatformBillingDocument = {
      id: createId("pbdoc"),
      organizationId: actor.organization.id,
      number: nextBillingNumber(this.billingDocumentSequence++),
      kind: input.kind === "adjustment" ? "adjustment" : "invoice",
      status: "issued",
      amount,
      currency: normalizeCurrency(input.currency ?? "RUB"),
      periodFrom: input.periodFrom ?? at,
      periodTo: input.periodTo ?? daysFromNow(30),
      dueAt: input.dueAt,
      createdAt: at,
      updatedAt: at
    };
    this.billingDocuments.set(document.id, document);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.billing_document_created", "platform_billing_document", document.id, {
      number: document.number,
      kind: document.kind,
      amount: document.amount
    });
    return clone(document);
  }

  createBillingPayment(actor: Actor, input: CreateBillingPaymentInput) {
    const payment: PlatformBillingPayment = {
      id: createId("pbpay"),
      organizationId: actor.organization.id,
      documentId: input.documentId,
      amount: roundMoney(assertPositiveAmount(input.amount, "amount")),
      currency: normalizeCurrency(input.currency ?? "RUB"),
      method: input.method === "card" || input.method === "cash" ? input.method : "bank",
      receivedAt: input.receivedAt ?? nowIso(),
      createdAt: nowIso()
    };
    if (payment.documentId) this.requireBillingDocument(actor.organization.id, payment.documentId);
    this.billingPayments.set(payment.id, payment);
    this.recalculateBillingStatuses(actor.organization.id);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.billing_payment_created", "platform_billing_payment", payment.id, {
      documentId: payment.documentId,
      amount: payment.amount
    });
    return clone(payment);
  }

  createBillingWriteOff(actor: Actor, input: CreateBillingWriteOffInput) {
    const reason = input.reason?.trim();
    if (!reason) throw new AdminPlatformError("BILLING_WRITEOFF_REASON_REQUIRED", "reason is required");
    const writeOff: PlatformBillingWriteOff = {
      id: createId("pbwo"),
      organizationId: actor.organization.id,
      documentId: input.documentId,
      amount: roundMoney(assertPositiveAmount(input.amount, "amount")),
      currency: normalizeCurrency(input.currency ?? "RUB"),
      reason,
      createdAt: nowIso()
    };
    if (writeOff.documentId) this.requireBillingDocument(actor.organization.id, writeOff.documentId);
    this.billingWriteOffs.set(writeOff.id, writeOff);
    this.recalculateBillingStatuses(actor.organization.id);
    this.core.addAuditLog(actor.organization.id, actor.user.id, "admin_platform.billing_writeoff_created", "platform_billing_writeoff", writeOff.id, {
      documentId: writeOff.documentId,
      amount: writeOff.amount,
      reason
    });
    return clone(writeOff);
  }

  checkPermission(actor: Actor, permission: CorePermission): PermissionGuardDecision {
    const moduleKey = modulePermissionMap[permission];
    if (!moduleKey) return { ok: true };
    const module = this.requireModule(actor.organization.id, moduleKey);
    if (!module.enabled) {
      return {
        ok: false,
        code: "MODULE_DISABLED",
        message: `${module.label} module is disabled`,
        details: { moduleKey },
        statusCode: 403
      };
    }
    const account = this.ensureBillingAccount(actor.organization.id);
    if (!activeLicenseStatuses.has(account.licenseStatus)) {
      return {
        ok: false,
        code: "LICENSE_INACTIVE",
        message: `License status ${account.licenseStatus} blocks ${module.label}`,
        details: { moduleKey, licenseStatus: account.licenseStatus },
        statusCode: 403
      };
    }
    const effective = this.moduleState(actor, module);
    if (!effective.available) {
      return {
        ok: false,
        code: "MODULE_EDITION_BLOCKED",
        message: `${module.label} requires ${module.minimumEdition} edition or early access`,
        details: {
          moduleKey,
          minimumEdition: module.minimumEdition,
          edition: account.edition,
          earlyAccessFlagKey: module.earlyAccessFlagKey
        },
        statusCode: 403
      };
    }
    return { ok: true };
  }

  assertOrder(actor: Actor, input: Partial<CreateOrderInput> & { cargo?: Partial<OrderCargo> }, context: { mode: "create" | "update"; orderId?: string }) {
    const orderCandidate = {
      number: input.number,
      customerId: input.customerId,
      responsibleUserId: input.responsibleUserId ?? (context.mode === "create" ? actor.user.id : undefined),
      plannedStartAt: input.plannedStartAt,
      plannedEndAt: input.plannedEndAt,
      priceAmount: input.priceAmount,
      priceCurrency: input.priceCurrency ?? (context.mode === "create" ? "RUB" : undefined)
    };
    this.assertEntityRequiredFields(actor.organization.id, "order", orderCandidate, context);
    this.assertEntityRequiredFields(actor.organization.id, "cargo", input.cargo ?? {}, context);
  }

  assertPoint(actor: Actor, input: Partial<OrderPoint>, context: { mode: "create" | "update"; orderId: string; pointId?: string }) {
    this.assertEntityRequiredFields(actor.organization.id, "order_point", input, context);
    if (input.type === undefined || input.type === null || String(input.type).trim() === "") {
      throw new TmsError("POINT_TYPE_REQUIRED", "Point type is required");
    }
  }

  private moduleState(actor: Actor, module: OrganizationFeatureModule) {
    const account = this.ensureBillingAccount(actor.organization.id);
    const editionAllowed = editionRank(account.edition) >= editionRank(module.minimumEdition);
    const earlyAccessEnabled = module.earlyAccessFlagKey
      ? Boolean(this.core.listFeatureFlags(actor).find((flag) => flag.key === module.earlyAccessFlagKey)?.enabled)
      : false;
    return {
      available: editionAllowed || earlyAccessEnabled,
      editionAllowed,
      earlyAccessEnabled
    };
  }

  private assertEntityRequiredFields(
    organizationId: string,
    entityType: DynamicFieldEntity,
    value: Record<string, unknown>,
    context: { mode: "create" | "update"; orderId?: string; pointId?: string }
  ) {
    this.ensureFieldSchemas(organizationId);
    for (const definition of dynamicFieldCatalog[entityType]) {
      const schema = this.requireFieldSchema(organizationId, entityType, definition.fieldKey);
      if (!schema.required) continue;
      if (isFilled(value[definition.fieldKey])) continue;
      throw new TmsError("DYNAMIC_FIELD_REQUIRED", `${schema.label} is required`, 400, {
        entityType,
        fieldKey: schema.fieldKey,
        mode: context.mode,
        orderId: context.orderId,
        pointId: context.pointId
      });
    }
  }

  private ensureOrganizationModules(organizationId: string) {
    for (const definition of moduleDefinitions) {
      const id = moduleRecordId(organizationId, definition.key);
      if (this.modules.has(id)) continue;
      this.modules.set(id, {
        id,
        organizationId,
        key: definition.key,
        label: definition.label,
        description: definition.description,
        enabled: true,
        minimumEdition: definition.minimumEdition,
        earlyAccessFlagKey: definition.earlyAccessFlagKey,
        updatedAt: nowIso()
      });
    }
  }

  private ensureFieldSchemas(organizationId: string) {
    for (const entityType of dynamicFieldEntities) {
      for (const definition of dynamicFieldCatalog[entityType]) {
        const id = fieldSchemaId(organizationId, entityType, definition.fieldKey);
        if (this.fieldSchemas.has(id)) continue;
          this.fieldSchemas.set(id, {
            id,
            organizationId,
            entityType,
            fieldKey: definition.fieldKey,
            label: definition.label,
            visible: true,
            required: definition.fieldKey === "addressText" && entityType === "order_point"
              ? true
              : definition.fieldKey === "type" && entityType === "order_point",
            updatedAt: nowIso()
          });
      }
    }
  }

  private ensureBillingAccount(organizationId: string) {
    const existing = this.billingAccounts.get(organizationId);
    if (existing) return existing;
    const at = nowIso();
    const account: PlatformBillingAccount = {
      id: organizationId,
      organizationId,
      edition: "enterprise",
      licenseStatus: "active",
      licenseFrom: at,
      licenseTo: daysFromNow(365),
      seatsIncluded: 25,
      autoRenew: false,
      updatedAt: at
    };
    this.billingAccounts.set(account.id, account);
    return account;
  }

  private requireModule(organizationId: string, key: AdminModuleKey) {
    this.ensureOrganizationModules(organizationId);
    const module = this.modules.get(moduleRecordId(organizationId, key));
    if (!module) throw new AdminPlatformError("MODULE_NOT_FOUND", "Module not found", 404);
    return module;
  }

  private requireFieldSchema(organizationId: string, entityType: DynamicFieldEntity, fieldKey: string) {
    this.ensureFieldSchemas(organizationId);
    const schema = this.fieldSchemas.get(fieldSchemaId(organizationId, entityType, fieldKey));
    if (!schema) throw new AdminPlatformError("FIELD_SCHEMA_NOT_FOUND", "Field schema not found", 404);
    return schema;
  }

  private requireServiceUser(organizationId: string, serviceUserId: string) {
    const item = this.serviceUsers.get(serviceUserId);
    if (!item || item.organizationId !== organizationId) {
      throw new AdminPlatformError("SERVICE_USER_NOT_FOUND", "Service user not found", 404);
    }
    return item;
  }

  private requireBillingDocument(organizationId: string, documentId: string) {
    const document = this.billingDocuments.get(documentId);
    if (!document || document.organizationId !== organizationId) {
      throw new AdminPlatformError("BILLING_DOCUMENT_NOT_FOUND", "Billing document not found", 404);
    }
    return document;
  }

  private recalculateBillingStatuses(organizationId: string) {
    const documents = [...this.billingDocuments.values()].filter((item) => item.organizationId === organizationId);
    const payments = [...this.billingPayments.values()].filter((item) => item.organizationId === organizationId);
    const writeOffs = [...this.billingWriteOffs.values()].filter((item) => item.organizationId === organizationId);
    for (const document of documents) {
      if (document.status === "void") continue;
      const outstanding = outstandingForDocument(document, payments, writeOffs);
      document.status = outstanding <= 0 ? "paid" : outstanding < document.amount ? "partially_paid" : "issued";
      document.updatedAt = nowIso();
    }
  }
}

export const adminPlatformStore = new AdminPlatformStore();
tmsStore.bindFormPolicy(adminPlatformStore);
bindPermissionGuard((actor, permission) => adminPlatformStore.checkPermission(actor, permission));

function moduleRecordId(organizationId: string, key: AdminModuleKey) {
  return `${organizationId}:${key}`;
}

function fieldSchemaId(organizationId: string, entityType: DynamicFieldEntity, fieldKey: string) {
  return `${organizationId}:${entityType}:${fieldKey}`;
}

function toCatalogItem(id: string, title: string, subtitle?: string): AdminCatalogItem {
  return { id, title, subtitle };
}

function buildClassificationCatalog(actor: Actor, masterData: MasterDataStore): AdminCatalogItem[] {
  const entities = [
    ["vehicles", "Тягачи"],
    ["trailers", "Прицепы"],
    ["drivers", "Водители"],
    ["vehicle-groups", "Группы ТС"],
    ["transport-columns", "Колонны"],
    ["couplings", "Сцепки"],
    ["counterparties", "Контрагенты"],
    ["addresses", "Адреса"],
    ["counterparty-points", "Точки контрагентов"],
    ["geofences", "Геозоны"]
  ] as const;
  return entities.map(([entity, label]) => {
    const rows = masterData.listEntity(actor, entity, true);
    return {
      id: entity,
      code: entity,
      title: label,
      subtitle: `${rows.length} records`
    };
  });
}

function isLicenseStatus(value: string): value is LicenseStatus {
  return ["trial", "active", "grace", "expired", "suspended"].includes(value);
}

function createServicePassword() {
  return `${createToken("svc").slice(4, 18)}A1`;
}

function buildServiceUserEmail(organizationId: string, name: string) {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "integration";
  return `${normalized}.${organizationId}@svc.local`;
}

function findFieldDefinition(entityType: DynamicFieldEntity, fieldKey: string): DynamicFieldDefinition | undefined {
  return dynamicFieldCatalog[entityType].find((item) => item.fieldKey === fieldKey);
}

function editionRank(edition: BillingEdition) {
  return billingEditions.indexOf(edition);
}

function assertPositiveAmount(value: number | undefined, field: string) {
  if (!Number.isFinite(value) || Number(value) <= 0) {
    throw new AdminPlatformError("AMOUNT_INVALID", `${field} must be a positive number`);
  }
  return Number(value);
}

function normalizeCurrency(currency: string) {
  const normalized = currency.trim().toUpperCase();
  if (!normalized) throw new AdminPlatformError("CURRENCY_REQUIRED", "currency is required");
  return normalized;
}

function nextBillingNumber(sequence: number) {
  return `BILL-${String(sequence).padStart(6, "0")}`;
}

function outstandingForDocument(
  document: PlatformBillingDocument,
  payments: PlatformBillingPayment[],
  writeOffs: PlatformBillingWriteOff[]
) {
  const paid = payments
    .filter((item) => item.documentId === document.id)
    .reduce((sum, item) => sum + item.amount, 0);
  const writtenOff = writeOffs
    .filter((item) => item.documentId === document.id)
    .reduce((sum, item) => sum + item.amount, 0);
  return roundMoney(Math.max(0, document.amount - paid - writtenOff));
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isFilled(value: unknown) {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value);
  return true;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
