import type { CorePermission, PermissionBlock, RoleCode } from "../../../../packages/shared/src/contracts.ts";
import {
  corePermissions,
  fixedRoleLabels,
  isFixedRoleCode,
  permissionBlockCatalog,
  roleCodes
} from "../../../../packages/shared/src/contracts.ts";
import { recordSecurityEvent } from "../telemetry.ts";
import { createId, createToken, daysFromNow, hashPassword, hashToken, minutesFromNow, nowIso, sanitizeSensitivePayload, stripPassword, verifyPassword } from "./security.ts";
import { hasPermission, mergeRolePermissions, rolePermissions } from "./policy.ts";
import { buildStoredFileObject, createDefaultFileStorage, type FileStorage, type StoredFileObject } from "./file-storage.ts";
import {
  clientFamilyForSessionClient,
  isMobileClientKind,
  type MobileRoleBundle,
  roleBundleForClient,
  sessionLifetimeForClient,
  type SessionClientFamily,
  type SessionClientType
} from "./mobile-access.ts";
import {
  createDefaultCoreStorePersistence,
  type CoreStorePersistence,
  type CoreStoreSnapshot
} from "./persistence.ts";
import type {
  Actor,
  AuditLog,
  CreateOrganizationInput,
  CreateRoleInput,
  CreateUserInput,
  FeatureFlag,
  FileRecord,
  Invitation,
  InvitationRecord,
  NotificationRecord,
  Organization,
  PasswordResetRequest,
  PasswordResetRequestRecord,
  PublicUser,
  PublicSession,
  Role,
  SessionRecord,
  UpdateRoleInput,
  User
} from "./types.ts";

export type LoginResult = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  refreshExpiresAt: string;
  user: PublicUser;
  organization: Organization;
  permissions: CorePermission[];
};

type SessionOptions = {
  clientType?: SessionClientType;
  deviceId?: string;
  deviceLabel?: string;
  mobileRoleBundle?: MobileRoleBundle;
};

type DeviceSessionLogoutInput = {
  userId?: string;
  clientType?: SessionClientType;
  clientFamily?: SessionClientFamily;
  deviceId: string;
};

type IssuedSession = {
  session: SessionRecord;
  accessToken: string;
  refreshToken: string;
};

type DemoSeedPolicy = {
  enabled: boolean;
  envName: string;
};

export class CoreStore {
  organizations = new Map<string, Organization>();
  users = new Map<string, User>();
  roles = new Map<string, Role>();
  sessions = new Map<string, SessionRecord>();
  auditLogs: AuditLog[] = [];
  invitations = new Map<string, InvitationRecord>();
  files = new Map<string, FileRecord>();
  notifications = new Map<string, NotificationRecord>();
  featureFlags = new Map<string, FeatureFlag>();
  passwordResetRequests = new Map<string, PasswordResetRequestRecord>();
  private accessTokenIndex = new Map<string, string>();
  private refreshTokenIndex = new Map<string, string>();
  private invitationTokenIndex = new Map<string, string>();
  private passwordResetTokenIndex = new Map<string, string>();
  private persistence: CoreStorePersistence;
  private fileStorage: FileStorage;
  private env: NodeJS.ProcessEnv;

  constructor(options: { persistence?: CoreStorePersistence; fileStorage?: FileStorage; objectStorage?: FileStorage; env?: NodeJS.ProcessEnv } = {}) {
    this.persistence = options.persistence ?? createDefaultCoreStorePersistence();
    this.fileStorage = options.fileStorage ?? options.objectStorage ?? createDefaultFileStorage();
    this.env = options.env ?? process.env;
    const snapshot = this.persistence.load();
    if (snapshot) {
      this.loadSnapshot(snapshot);
      return;
    }
    const demoSeedPolicy = resolveDemoSeedPolicy(this.env);
    if (demoSeedPolicy.enabled && isProductionEnv(demoSeedPolicy.envName)) {
      throw new Error("Demo seed must be disabled in production");
    }
    if (demoSeedPolicy.enabled) this.seed();
    this.persist();
  }

  seed() {
    const at = nowIso();
    const demoOrg: Organization = {
      id: "org_demo",
      name: "ООО Лайнер Транс",
      legalName: "Общество с ограниченной ответственностью \"Лайнер Транс\"",
      status: "active",
      timezone: "Europe/Moscow",
      createdAt: at,
      updatedAt: at
    };
    const secondOrg: Organization = {
      id: "org_second",
      name: "Резервный контур",
      legalName: "Общество с ограниченной ответственностью \"Резервный контур\"",
      status: "active",
      timezone: "Europe/Moscow",
      createdAt: at,
      updatedAt: at
    };

    this.organizations.set(demoOrg.id, demoOrg);
    this.organizations.set(secondOrg.id, secondOrg);

    for (const organization of [demoOrg, secondOrg]) {
      this.ensureFixedRoles(organization.id, at);
      this.seedFlags(organization.id);
    }

    this.users.set("usr_demo_admin", {
      id: "usr_demo_admin",
      organizationId: demoOrg.id,
      email: "admin@demo.local",
      fullName: "Анна Соколова",
      status: "active",
      passwordHash: hashPassword("demo-admin-123", "demo-admin-salt"),
      roleCodes: ["organization_admin"],
      createdAt: at,
      updatedAt: at
    });
    this.users.set("usr_demo_logistician", {
      id: "usr_demo_logistician",
      organizationId: demoOrg.id,
      email: "logistician@demo.local",
      fullName: "Ольга Морозова",
      status: "active",
      passwordHash: hashPassword("demo-logistician-123", "demo-logistician-salt"),
      roleCodes: ["logistician"],
      createdAt: at,
      updatedAt: at
    });
    this.users.set("usr_demo_driver", {
      id: "usr_demo_driver",
      organizationId: demoOrg.id,
      email: "driver@demo.local",
      fullName: "Сергей Волков",
      status: "active",
      passwordHash: hashPassword("demo-driver-123", "demo-driver-salt"),
      roleCodes: ["driver"],
      createdAt: at,
      updatedAt: at
    });
    this.users.set("usr_second_admin", {
      id: "usr_second_admin",
      organizationId: secondOrg.id,
      email: "admin@second.local",
      fullName: "Second Admin",
      status: "active",
      passwordHash: hashPassword("second-admin-123", "second-admin-salt"),
      roleCodes: ["organization_admin"],
      createdAt: at,
      updatedAt: at
    });
  }

  seedFlags(organizationId: string) {
    for (const [key, description] of [
      ["core.audit_log", "Audit log is available"],
      ["core.file_metadata", "File metadata storage is available"],
      ["core.notifications", "Internal notifications are available"],
      ["tms.orders", "Orders module placeholder is visible"],
      ["admin.early_access.integrations", "Early access for integrations module"],
      ["admin.early_access.fuel", "Early access for fuel module"]
    ] as const) {
      this.ensureFeatureFlag(organizationId, key, description, key.startsWith("core.") || key === "tms.orders");
    }
  }

  login(email: string, password: string, options: SessionOptions = { clientType: "web" }): LoginResult | null {
    const user = [...this.users.values()].find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
    if (!user || user.status !== "active" || !verifyPassword(password, user.passwordHash)) return null;
    const organization = this.organizations.get(user.organizationId);
    if (!organization || organization.status !== "active") return null;

    const issued = this.createSession(user, { ...options, clientType: options.clientType ?? "web" });
    const permissions = this.resolveUserPermissions(user);
    this.addAuditLog(user.organizationId, user.id, "auth.login", "session", issued.session.id, {
      clientType: issued.session.clientType,
      clientFamily: clientFamilyForSessionClient(issued.session.clientType),
      deviceId: issued.session.deviceId,
      deviceLabel: issued.session.deviceLabel,
      expiresAt: issued.session.expiresAt,
      refreshExpiresAt: issued.session.refreshExpiresAt
    });

    return this.buildLoginResult(user, organization, permissions, issued);
  }

  loginScoped(email: string, password: string, options: SessionOptions): LoginResult | null {
    const user = [...this.users.values()].find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
    if (!user || user.status !== "active" || !verifyPassword(password, user.passwordHash)) return null;
    const organization = this.organizations.get(user.organizationId);
    if (!organization || organization.status !== "active") return null;

    const issued = this.createSession(user, options);
    const permissions = this.resolveUserPermissions(user);
    this.addAuditLog(user.organizationId, user.id, "auth.login", "session", issued.session.id, {
      clientType: issued.session.clientType,
      clientFamily: clientFamilyForSessionClient(issued.session.clientType),
      deviceId: issued.session.deviceId,
      deviceLabel: issued.session.deviceLabel,
      mobileRoleBundle: issued.session.mobileRoleBundle,
      expiresAt: issued.session.expiresAt,
      refreshExpiresAt: issued.session.refreshExpiresAt
    });

    return this.buildLoginResult(user, organization, permissions, issued);
  }

  verifyUserCredentials(email: string, password: string): PublicUser | null {
    const user = [...this.users.values()].find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
    if (!user || user.status !== "active" || !verifyPassword(password, user.passwordHash)) return null;
    const organization = this.organizations.get(user.organizationId);
    if (!organization || organization.status !== "active") return null;
    return stripPassword(user);
  }

  refresh(refreshToken: string): LoginResult | null {
    const current = this.resolveSessionByRefreshToken(refreshToken);
    if (!current || current.revokedAt || Date.parse(current.refreshExpiresAt) <= Date.now()) return null;
    const user = this.users.get(current.userId);
    if (!user || user.status !== "active") return null;
    current.revokedAt = nowIso();
    this.persist();
    const organization = this.organizations.get(user.organizationId);
    if (!organization || organization.status !== "active") return null;
    const issued = this.createSession(user, {
      clientType: current.clientType ?? "web",
      deviceId: current.deviceId,
      deviceLabel: current.deviceLabel,
      mobileRoleBundle: current.mobileRoleBundle ?? (isMobileClientKind(current.clientType) ? roleBundleForClient(current.clientType) : undefined)
    });
    this.addAuditLog(user.organizationId, user.id, "auth.refresh", "session", issued.session.id, {
      clientType: issued.session.clientType,
      clientFamily: clientFamilyForSessionClient(issued.session.clientType),
      deviceId: issued.session.deviceId,
      deviceLabel: issued.session.deviceLabel,
      mobileRoleBundle: issued.session.mobileRoleBundle,
      expiresAt: issued.session.expiresAt,
      refreshExpiresAt: issued.session.refreshExpiresAt
    });
    return this.buildLoginResult(user, organization, this.resolveUserPermissions(user), issued);
  }

  logout(accessToken: string, actor: Actor) {
    const session = this.resolveSessionByAccessToken(accessToken);
    if (session) session.revokedAt = nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "auth.logout", "session", session?.id, {
      clientType: session?.clientType,
      clientFamily: clientFamilyForSessionClient(session?.clientType),
      deviceId: session?.deviceId,
      deviceLabel: session?.deviceLabel
    });
  }

  createOrganization(input: CreateOrganizationInput): LoginResult {
    const organizationId = createId("org");
    const userId = createId("usr");
    const at = nowIso();
    const organizationName = input.organizationName.trim();
    const legalName = normalizeOptionalString(input.legalName) ?? organizationName;
    const organization: Organization = {
      id: organizationId,
      name: organizationName,
      legalName,
      inn: normalizeOptionalString(input.inn),
      kpp: normalizeOptionalString(input.kpp),
      ogrn: normalizeOptionalString(input.ogrn),
      legalAddress: normalizeOptionalString(input.legalAddress),
      ownerPosition: normalizeOptionalString(input.ownerPosition),
      status: "active",
      timezone: normalizeOptionalString(input.timezone) ?? "Europe/Moscow",
      createdAt: at,
      updatedAt: at
    };
    const user: User = {
      id: userId,
      organizationId,
      email: input.adminEmail.trim().toLowerCase(),
      fullName: input.adminFullName.trim(),
      status: "active",
      passwordHash: hashPassword(input.adminPassword),
      roleCodes: ["organization_admin"],
      createdAt: at,
      updatedAt: at
    };

    this.organizations.set(organization.id, organization);
    this.ensureFixedRoles(organization.id, at);
    this.seedFlags(organization.id);
    this.users.set(user.id, user);
    this.persist();
    this.addAuditLog(organization.id, user.id, "organization.created", "organization", organization.id, {
      name: organization.name,
      legalName: organization.legalName,
      inn: organization.inn
    });

    const issued = this.createSession(user);
    return this.buildLoginResult(user, organization, this.resolveUserPermissions(user), issued);
  }

  createSession(user: User, options: SessionOptions = {}): IssuedSession {
    if (options.clientType && options.clientType !== "web" && options.deviceId) {
      this.revokePreviousDeviceSessions(user.id, options.clientType, options.deviceId);
    }
    const lifetime = sessionLifetimeForClient(options.clientType ?? "web");
    const accessToken = createToken("acc");
    const refreshToken = createToken("ref");
    const session: SessionRecord = {
      id: createId("sess"),
      accessTokenHash: hashToken(accessToken),
      refreshTokenHash: hashToken(refreshToken),
      userId: user.id,
      organizationId: user.organizationId,
      clientType: options.clientType ?? "web",
      deviceId: options.deviceId?.trim() || undefined,
      deviceLabel: options.deviceLabel?.trim() || undefined,
      mobileRoleBundle: options.mobileRoleBundle,
      createdAt: nowIso(),
      expiresAt: minutesFromNow(lifetime.accessMinutes),
      refreshExpiresAt: daysFromNow(lifetime.refreshDays)
    };
    this.sessions.set(session.id, session);
    this.accessTokenIndex.set(session.accessTokenHash, session.id);
    this.refreshTokenIndex.set(session.refreshTokenHash, session.id);
    this.persist();
    return {
      session,
      accessToken,
      refreshToken
    };
  }

  getActor(accessToken: string): Actor | null {
    const session = this.resolveSessionByAccessToken(accessToken);
    if (!session || session.revokedAt || Date.parse(session.expiresAt) <= Date.now()) return null;
    const user = this.users.get(session.userId);
    if (!user || user.status !== "active") return null;
    const organization = this.organizations.get(session.organizationId);
    if (!organization || organization.status !== "active" || user.organizationId !== organization.id) return null;
    return {
      organization,
      user: stripPassword(user),
      permissions: this.resolveUserPermissions(user),
      session
    };
  }

  getActorForUser(organizationId: string, userId: string): Actor | null {
    const organization = this.organizations.get(organizationId);
    const user = this.users.get(userId);
    if (!organization || organization.status !== "active") return null;
    if (!user || user.organizationId !== organization.id || user.status !== "active") return null;
    const at = nowIso();
    return {
      organization,
      user: stripPassword(user),
      permissions: this.resolveUserPermissions(user),
      session: {
        id: `system-${user.id}`,
        accessTokenHash: hashToken(`system-access-${user.id}`),
        refreshTokenHash: hashToken(`system-refresh-${user.id}`),
        userId: user.id,
        organizationId: organization.id,
        clientType: "web",
        createdAt: at,
        expiresAt: at,
        refreshExpiresAt: at
      }
    };
  }

  listUsers(actor: Actor): PublicUser[] {
    return [...this.users.values()]
      .filter((user) => user.organizationId === actor.organization.id)
      .map(stripPassword);
  }

  createUser(actor: Actor, input: CreateUserInput): PublicUser {
    this.assertRoleCodes(input.roleCodes, actor.organization.id);
    const at = nowIso();
    const user: User = {
      id: createId("usr"),
      organizationId: actor.organization.id,
      email: input.email.toLowerCase(),
      phone: input.phone,
      fullName: input.fullName,
      status: "active",
      passwordHash: hashPassword(input.password),
      roleCodes: input.roleCodes,
      createdAt: at,
      updatedAt: at
    };
    this.users.set(user.id, user);
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "user.created", "user", user.id, {
      email: user.email,
      roleCodes: user.roleCodes
    });
    this.createNotification(actor.organization.id, user.id, "welcome", "Добро пожаловать", "Пользователь создан в платформе.");
    return stripPassword(user);
  }

  updateUser(actor: Actor, userId: string, patch: Partial<Pick<User, "fullName" | "phone" | "roleCodes">>): PublicUser | null {
    const user = this.users.get(userId);
    if (!user || user.organizationId !== actor.organization.id) return null;
    if (patch.roleCodes) this.assertRoleCodes(patch.roleCodes, actor.organization.id);
    if (patch.fullName !== undefined) user.fullName = patch.fullName;
    if (patch.phone !== undefined) user.phone = patch.phone;
    if (patch.roleCodes !== undefined) user.roleCodes = patch.roleCodes;
    user.updatedAt = nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "user.updated", "user", user.id, patch as Record<string, unknown>);
    return stripPassword(user);
  }

  disableUser(actor: Actor, userId: string): PublicUser | null {
    const user = this.users.get(userId);
    if (!user || user.organizationId !== actor.organization.id) return null;
    user.status = "disabled";
    user.updatedAt = nowIso();
    for (const session of this.sessions.values()) {
      if (session.userId === user.id) session.revokedAt = nowIso();
    }
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "user.disabled", "user", user.id, {});
    return stripPassword(user);
  }

  setUserPassword(actor: Actor, userId: string, password: string): PublicUser | null {
    const user = this.users.get(userId);
    if (!user || user.organizationId !== actor.organization.id) return null;
    user.passwordHash = hashPassword(password);
    user.updatedAt = nowIso();
    for (const session of this.sessions.values()) {
      if (session.userId === user.id) session.revokedAt = nowIso();
    }
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "user.password_rotated", "user", user.id, {});
    return stripPassword(user);
  }

  listSessions(actor: Actor, userId = actor.user.id): PublicSession[] {
    const canInspect = userId === actor.user.id || hasPermission(actor.permissions, "users.read") || hasPermission(actor.permissions, "support.read");
    if (!canInspect) return [];

    return [...this.sessions.values()]
      .filter((session) => session.organizationId === actor.organization.id && session.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((session) => this.toPublicSession(session));
  }

  revokeSession(actor: Actor, sessionId: string): PublicSession | null {
    const session = [...this.sessions.values()].find((entry) => entry.id === sessionId);
    if (!session || session.organizationId !== actor.organization.id) return null;

    const canRevoke = session.userId === actor.user.id
      || hasPermission(actor.permissions, "users.update")
      || hasPermission(actor.permissions, "users.disable")
      || hasPermission(actor.permissions, "support.read");
    if (!canRevoke) return null;

    session.revokedAt = session.revokedAt ?? nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "session.revoked", "session", session.id, {
      userId: session.userId,
      clientType: session.clientType,
      clientFamily: clientFamilyForSessionClient(session.clientType),
      deviceId: session.deviceId,
      deviceLabel: session.deviceLabel
    });
    return this.toPublicSession(session);
  }

  logoutDeviceSessions(actor: Actor, input: DeviceSessionLogoutInput): PublicSession[] | null {
    const targetUserId = input.userId ?? actor.user.id;
    const canRevoke = targetUserId === actor.user.id
      || hasPermission(actor.permissions, "users.update")
      || hasPermission(actor.permissions, "users.disable")
      || hasPermission(actor.permissions, "support.read");
    if (!canRevoke) return null;

    const deviceId = input.deviceId.trim();
    const at = nowIso();
    const matched: SessionRecord[] = [];
    for (const session of this.sessions.values()) {
      if (session.organizationId !== actor.organization.id) continue;
      if (session.userId !== targetUserId) continue;
      if (session.deviceId !== deviceId) continue;
      if (input.clientType && session.clientType !== input.clientType) continue;
      if (input.clientFamily && clientFamilyForSessionClient(session.clientType) !== input.clientFamily) continue;
      if (!session.revokedAt) session.revokedAt = at;
      matched.push(session);
    }

    if (matched.length > 0) this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "device.sessions_revoked", "device", deviceId, {
      userId: targetUserId,
      clientType: input.clientType,
      clientFamily: input.clientFamily ?? (input.clientType ? clientFamilyForSessionClient(input.clientType) : undefined),
      deviceId,
      revokedSessionIds: matched.map((session) => session.id),
      revokedCount: matched.length
    });
    return matched
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((session) => this.toPublicSession(session));
  }

  requestPasswordReset(email: string) {
    const user = [...this.users.values()].find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
    if (!user || user.status !== "active") {
      recordSecurityEvent("password_reset", "Password reset requested for unknown or inactive account", {
        label: "ignored",
        severity: "info",
        details: {
          email
        }
      });
      return null;
    }

    const at = nowIso();
    for (const reset of this.passwordResetRequests.values()) {
      if (reset.userId === user.id && reset.status === "pending") {
        reset.status = "cancelled";
        reset.updatedAt = at;
      }
    }

    const token = createToken("pwdreset");
    const reset: PasswordResetRequestRecord = {
      id: createId("pwdreset"),
      organizationId: user.organizationId,
      userId: user.id,
      tokenHash: hashToken(token),
      status: "pending",
      requestedAt: at,
      updatedAt: at,
      expiresAt: minutesFromNow(30)
    };
    this.passwordResetRequests.set(reset.id, reset);
    this.passwordResetTokenIndex.set(reset.tokenHash, reset.id);
    this.persist();
    this.addAuditLog(user.organizationId, undefined, "auth.password_reset_requested", "user", user.id, {
      requestId: reset.id
    });
    recordSecurityEvent("password_reset", "Password reset requested", {
      label: "accepted",
      severity: "info",
      organizationId: user.organizationId,
      actorUserId: user.id,
      details: {
        requestId: reset.id
      }
    });
    return this.toPublicPasswordResetRequest(reset, token);
  }

  confirmPasswordReset(token: string, password: string): PublicUser | null {
    const reset = this.resolvePasswordResetRequest(token);
    if (!reset) return null;
    if (Date.parse(reset.expiresAt) <= Date.now() && reset.status === "pending") {
      reset.status = "expired";
      reset.updatedAt = nowIso();
      this.persist();
      return null;
    }
    if (reset.status !== "pending") return null;

    const user = this.users.get(reset.userId);
    if (!user || user.organizationId !== reset.organizationId || user.status !== "active") return null;

    const at = nowIso();
    user.passwordHash = hashPassword(password);
    user.updatedAt = at;
    reset.status = "consumed";
    reset.consumedAt = at;
    reset.updatedAt = at;
    for (const session of this.sessions.values()) {
      if (session.userId === user.id) session.revokedAt = at;
    }
    this.persist();
    this.addAuditLog(user.organizationId, user.id, "auth.password_reset_completed", "user", user.id, {
      requestId: reset.id
    });
    recordSecurityEvent("password_reset", "Password reset completed", {
      label: "completed",
      severity: "info",
      organizationId: user.organizationId,
      actorUserId: user.id,
      details: {
        requestId: reset.id
      }
    });
    return stripPassword(user);
  }

  listPasswordResetRequests(actor: Actor) {
    if (!hasPermission(actor.permissions, "support.read") && !hasPermission(actor.permissions, "users.read")) return [];
    return [...this.passwordResetRequests.values()]
      .filter((reset) => reset.organizationId === actor.organization.id)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .map((reset) => this.toPublicPasswordResetRequest(reset));
  }

  updateOrganization(actor: Actor, patch: Partial<Pick<Organization, "name" | "timezone">>): Organization {
    const organization = this.organizations.get(actor.organization.id);
    if (!organization) throw new Error("organization missing");
    if (patch.name !== undefined) organization.name = patch.name;
    if (patch.timezone !== undefined) organization.timezone = patch.timezone;
    organization.updatedAt = nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "organization.updated", "organization", organization.id, patch as Record<string, unknown>);
    return organization;
  }

  listRoles(actor: Actor): Role[] {
    this.ensureFixedRoles(actor.organization.id);
    return this.listOrganizationRoles(actor.organization.id);
  }

  listPermissions(): CorePermission[] {
    return [...corePermissions];
  }

  listPermissionBlocks(): PermissionBlock[] {
    return structuredClone(permissionBlockCatalog);
  }

  createRole(actor: Actor, input: CreateRoleInput): Role {
    const name = normalizeRequiredString(input.name, "name");
    const at = nowIso();
    const role: Role = {
      id: createId("role"),
      organizationId: actor.organization.id,
      code: `custom_${createId("code").replace(/^code_/, "")}`,
      name,
      description: normalizeOptionalString(input.description),
      kind: "custom",
      status: "active",
      permissions: this.normalizeRolePermissions(actor, input.permissions),
      createdAt: at,
      updatedAt: at
    };
    this.roles.set(role.id, role);
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "role.created", "role", role.id, {
      code: role.code,
      name: role.name,
      permissions: role.permissions
    });
    return structuredClone(role);
  }

  updateRole(actor: Actor, roleCode: RoleCode, patch: UpdateRoleInput): Role | null {
    const role = this.findOrganizationRole(actor.organization.id, roleCode);
    if (!role) return null;
    if (role.kind !== "custom") {
      throw new Error("Fixed roles cannot be edited");
    }

    if (patch.status === "archived" && role.status !== "archived" && this.isRoleAssigned(actor.organization.id, role.code)) {
      throw new Error("Role is assigned to users or pending invitations");
    }
    if (patch.status !== undefined && patch.status !== "active" && patch.status !== "archived") {
      throw new Error("status must be active or archived");
    }
    if (patch.name !== undefined) role.name = normalizeRequiredString(patch.name, "name");
    if (patch.description !== undefined) role.description = normalizeOptionalString(patch.description);
    if (patch.permissions !== undefined) role.permissions = this.normalizeRolePermissions(actor, patch.permissions);
    if (patch.status !== undefined) role.status = patch.status;
    role.updatedAt = nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "role.updated", "role", role.id, {
      code: role.code,
      name: role.name,
      status: role.status,
      permissions: role.permissions
    });
    return structuredClone(role);
  }

  listAuditLogs(actor: Actor): AuditLog[] {
    return this.auditLogs.filter((log) => log.organizationId === actor.organization.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  addAuditLog(organizationId: string, actorUserId: string | undefined, action: string, entityType: string, entityId: string | undefined, payload: Record<string, unknown>) {
    this.auditLogs.push({
      id: createId("aud"),
      organizationId,
      actorUserId,
      action,
      entityType,
      entityId,
      payload: sanitizeSensitivePayload(payload),
      createdAt: nowIso()
    });
    this.persist();
  }

  createInvitation(actor: Actor, email: string, invitedRoleCodes: RoleCode[]): Invitation {
    this.assertRoleCodes(invitedRoleCodes, actor.organization.id);
    const token = createToken("inv");
    const invitation: InvitationRecord = {
      id: createId("inv"),
      organizationId: actor.organization.id,
      email: email.toLowerCase(),
      roleCodes: invitedRoleCodes,
      tokenHash: hashToken(token),
      status: "pending",
      invitedByUserId: actor.user.id,
      expiresAt: daysFromNow(7),
      createdAt: nowIso()
    };
    this.invitations.set(invitation.id, invitation);
    this.invitationTokenIndex.set(invitation.tokenHash, invitation.id);
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "invitation.created", "invitation", invitation.id, { email: invitation.email });
    return this.toPublicInvitation(invitation, token);
  }

  listInvitations(actor: Actor): Invitation[] {
    return [...this.invitations.values()]
      .filter((invitation) => invitation.organizationId === actor.organization.id)
      .map((invitation) => this.toPublicInvitation(invitation));
  }

  revokeInvitation(actor: Actor, invitationId: string): Invitation | null {
    const invitation = [...this.invitations.values()].find((item) =>
      item.organizationId === actor.organization.id && item.id === invitationId
    );
    if (!invitation) return null;
    invitation.status = "revoked";
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "invitation.revoked", "invitation", invitation.id, {
      email: invitation.email
    });
    return this.toPublicInvitation(invitation);
  }

  acceptInvitation(token: string, fullName: string, password: string): LoginResult | null {
    const invitation = this.resolveInvitation(token);
    if (!invitation || invitation.status !== "pending" || Date.parse(invitation.expiresAt) <= Date.now()) return null;
    const organization = this.organizations.get(invitation.organizationId);
    if (!organization) return null;
    const user = this.createUser(
      {
        organization,
        user: {
          id: invitation.invitedByUserId,
          organizationId: invitation.organizationId,
          email: "system@local",
          fullName: "Invitation System",
          status: "active",
          roleCodes: ["organization_admin"],
          createdAt: nowIso(),
          updatedAt: nowIso()
        },
        permissions: rolePermissions.organization_admin,
        session: {
          id: "system",
          accessTokenHash: hashToken("system-access"),
          refreshTokenHash: hashToken("system-refresh"),
          userId: invitation.invitedByUserId,
          organizationId: invitation.organizationId,
          clientType: "web",
          createdAt: nowIso(),
          expiresAt: daysFromNow(1),
          refreshExpiresAt: daysFromNow(1)
        }
      },
      {
        email: invitation.email,
        fullName,
        password,
        roleCodes: invitation.roleCodes
      }
    );
    invitation.status = "accepted";
    invitation.acceptedByUserId = user.id;
    this.persist();
    return this.login(invitation.email, password);
  }

  createFile(actor: Actor, input: Omit<FileRecord, "id" | "organizationId" | "storageKey" | "uploadedByUserId" | "createdAt"> & { base64?: string }): FileRecord {
    const fileId = createId("file");
    const filename = sanitizeFilename(input.filename);
    const storageKey = `${actor.organization.id}/${createId("obj")}`;
    const stored = input.base64
      ? this.fileStorage.put(buildStoredFileObject({
          storageKey,
          contentType: input.contentType,
          base64: input.base64
        }))
      : null;
    const file: FileRecord = {
      id: fileId,
      organizationId: actor.organization.id,
      filename,
      contentType: input.contentType,
      byteSize: stored?.byteSize ?? input.byteSize,
      entityType: input.entityType,
      entityId: input.entityId,
      storageKey,
      uploadedByUserId: actor.user.id,
      createdAt: nowIso()
    };
    this.files.set(file.id, file);
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "file.created", "file", file.id, {
      filename: file.filename,
      entityType: file.entityType,
      entityId: file.entityId
    });
    return file;
  }

  private revokePreviousDeviceSessions(userId: string, clientType: SessionClientType, deviceId: string) {
    const at = nowIso();
    for (const session of this.sessions.values()) {
      if (session.userId !== userId) continue;
      if (session.clientType !== clientType) continue;
      if (session.deviceId !== deviceId) continue;
      if (!session.revokedAt) session.revokedAt = at;
    }
  }

  listFiles(actor: Actor): FileRecord[] {
    return [...this.files.values()].filter((file) => file.organizationId === actor.organization.id);
  }

  readFileContent(actor: Actor, fileId: string): { file: FileRecord; object: StoredFileObject } | null {
    const file = this.files.get(fileId);
    if (!file || file.organizationId !== actor.organization.id || !this.canReadFile(actor, file)) return null;
    const object = this.fileStorage.get(file.storageKey);
    if (!object) return null;
    return { file: structuredClone(file), object };
  }

  createNotification(organizationId: string, userId: string, type: string, title: string, body: string): NotificationRecord {
    const notification: NotificationRecord = {
      id: createId("ntf"),
      organizationId,
      userId,
      type,
      title,
      body,
      createdAt: nowIso()
    };
    this.notifications.set(notification.id, notification);
    this.persist();
    return notification;
  }

  listNotifications(actor: Actor): NotificationRecord[] {
    return [...this.notifications.values()]
      .filter((notification) => notification.organizationId === actor.organization.id && notification.userId === actor.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  markNotificationRead(actor: Actor, notificationId: string): NotificationRecord | null {
    const notification = this.notifications.get(notificationId);
    if (!notification || notification.organizationId !== actor.organization.id || notification.userId !== actor.user.id) return null;
    notification.readAt = nowIso();
    this.persist();
    return notification;
  }

  listFeatureFlags(actor: Actor): FeatureFlag[] {
    return [...this.featureFlags.values()].filter((flag) => flag.organizationId === actor.organization.id);
  }

  ensureFeatureFlag(organizationId: string, key: string, description: string, enabled = false): FeatureFlag {
    const existing = [...this.featureFlags.values()].find((flag) => flag.organizationId === organizationId && flag.key === key);
    if (existing) return existing;
    const flag: FeatureFlag = {
      id: `${organizationId}_${key}`,
      organizationId,
      key,
      enabled,
      description,
      updatedAt: nowIso()
    };
    this.featureFlags.set(flag.id, flag);
    this.persist();
    return flag;
  }

  updateFeatureFlag(actor: Actor, key: string, enabled: boolean): FeatureFlag | null {
    const flag = this.ensureFeatureFlag(actor.organization.id, key, key, false);
    flag.enabled = enabled;
    flag.updatedAt = nowIso();
    this.persist();
    this.addAuditLog(actor.organization.id, actor.user.id, "feature_flag.updated", "feature_flag", flag.id, { key, enabled });
    return flag;
  }

  assertRoleCodes(codes: RoleCode[], organizationId?: string) {
    if (codes.length === 0) throw new Error("At least one role code is required");
    for (const code of codes) {
      if (!normalizeOptionalString(code)) throw new Error("Role code is required");
      if (organizationId) {
        const role = this.findOrganizationRole(organizationId, code);
        if (role?.status === "active") continue;
        if (isFixedRoleCode(code)) continue;
        throw new Error(`Unknown role code: ${code}`);
      }
      if (!isFixedRoleCode(code)) throw new Error(`Unknown role code: ${code}`);
    }
  }

  private ensureFixedRoles(organizationId: string, at = nowIso()) {
    for (const roleCode of roleCodes) {
      const existing = this.findOrganizationRole(organizationId, roleCode);
      if (existing) {
        existing.kind = existing.kind ?? "fixed";
        existing.status = existing.status ?? "active";
        existing.name = fixedRoleLabels[roleCode] ?? existing.name;
        existing.description = existing.description ?? getFixedRoleDescription(roleCode);
        existing.permissions = rolePermissions[roleCode] ?? existing.permissions ?? [];
        existing.createdAt = existing.createdAt ?? at;
        existing.updatedAt = existing.updatedAt ?? at;
        continue;
      }
      const role: Role = {
        id: `${organizationId}_${roleCode}`,
        organizationId,
        code: roleCode,
        name: fixedRoleLabels[roleCode],
        description: getFixedRoleDescription(roleCode),
        kind: "fixed",
        status: "active",
        permissions: rolePermissions[roleCode] ?? [],
        createdAt: at,
        updatedAt: at
      };
      this.roles.set(role.id, role);
    }
  }

  private listOrganizationRoles(organizationId: string): Role[] {
    return [...this.roles.values()]
      .filter((role) => role.organizationId === organizationId)
      .sort((left, right) => {
        const leftFixedIndex = roleCodes.indexOf(left.code as never);
        const rightFixedIndex = roleCodes.indexOf(right.code as never);
        const leftRank = leftFixedIndex >= 0 ? leftFixedIndex : roleCodes.length;
        const rightRank = rightFixedIndex >= 0 ? rightFixedIndex : roleCodes.length;
        if (leftRank !== rightRank) return leftRank - rightRank;
        return left.name.localeCompare(right.name, "ru");
      })
      .map((role) => structuredClone(role));
  }

  private findOrganizationRole(organizationId: string, code: RoleCode): Role | undefined {
    return [...this.roles.values()].find((role) => role.organizationId === organizationId && role.code === code);
  }

  private resolveUserPermissions(user: User): CorePermission[] {
    return mergeRolePermissions(user.roleCodes, this.listOrganizationRoles(user.organizationId));
  }

  private normalizeRolePermissions(actor: Actor, permissions: CorePermission[]): CorePermission[] {
    if (!Array.isArray(permissions)) throw new Error("permissions must be an array");
    const knownPermissions = new Set<CorePermission>(corePermissions);
    const actorPermissions = new Set(actor.permissions);
    const canGrantAny = actor.user.roleCodes.includes("system_admin");
    const normalized = [...new Set(permissions)].sort();
    for (const permission of normalized) {
      if (!knownPermissions.has(permission)) throw new Error(`Unknown permission: ${permission}`);
      if (!canGrantAny && !actorPermissions.has(permission)) {
        throw new Error(`Cannot grant permission: ${permission}`);
      }
    }
    return normalized;
  }

  private isRoleAssigned(organizationId: string, roleCode: RoleCode) {
    const assignedToUser = [...this.users.values()].some((user) =>
      user.organizationId === organizationId && user.status === "active" && user.roleCodes.includes(roleCode)
    );
    if (assignedToUser) return true;
    return [...this.invitations.values()].some((invitation) =>
      invitation.organizationId === organizationId && invitation.status === "pending" && invitation.roleCodes.includes(roleCode)
    );
  }

  private loadSnapshot(snapshot: CoreStoreSnapshot) {
    this.organizations = new Map(snapshot.organizations.map((item) => {
      const organization = normalizeOrganizationRecord(item);
      return [organization.id, organization];
    }));
    this.users = new Map(snapshot.users.map((item) => [item.id, item]));
    this.roles = new Map(snapshot.roles.map((item) => [item.id, item]));
    for (const organization of this.organizations.values()) {
      this.ensureFixedRoles(organization.id);
    }
    this.sessions = new Map();
    this.accessTokenIndex = new Map();
    this.refreshTokenIndex = new Map();
    for (const item of snapshot.sessions) {
      const legacy = item as SessionRecord & { accessToken?: string; refreshToken?: string };
      const accessTokenHash = item.accessTokenHash ?? (legacy.accessToken ? hashToken(legacy.accessToken) : null);
      const refreshTokenHash = item.refreshTokenHash ?? (legacy.refreshToken ? hashToken(legacy.refreshToken) : null);
      if (!accessTokenHash || !refreshTokenHash) continue;
      const session: SessionRecord = {
        ...item,
        id: item.id ?? legacy.accessToken ?? createId("sess"),
        accessTokenHash,
        refreshTokenHash
      };
      this.sessions.set(session.id, session);
      this.accessTokenIndex.set(session.accessTokenHash, session.id);
      this.refreshTokenIndex.set(session.refreshTokenHash, session.id);
    }
    this.auditLogs = snapshot.auditLogs;
    this.invitations = new Map();
    this.invitationTokenIndex = new Map();
    for (const item of snapshot.invitations) {
      const legacy = item as InvitationRecord & { token?: string };
      const tokenHash = item.tokenHash ?? (legacy.token ? hashToken(legacy.token) : null);
      if (!tokenHash) continue;
      const invitation: InvitationRecord = {
        ...item,
        tokenHash
      };
      this.invitations.set(invitation.id, invitation);
      this.invitationTokenIndex.set(invitation.tokenHash, invitation.id);
    }
    this.files = new Map(snapshot.files.map((item) => [item.id, item]));
    this.notifications = new Map(snapshot.notifications.map((item) => [item.id, item]));
    this.featureFlags = new Map(snapshot.featureFlags.map((item) => [item.id, item]));
    this.passwordResetRequests = new Map();
    this.passwordResetTokenIndex = new Map();
    for (const item of snapshot.passwordResetRequests ?? []) {
      const legacy = item as PasswordResetRequestRecord & { token?: string };
      const tokenHash = item.tokenHash ?? (legacy.token ? hashToken(legacy.token) : null);
      if (!tokenHash) continue;
      const reset: PasswordResetRequestRecord = {
        ...item,
        tokenHash
      };
      this.passwordResetRequests.set(reset.id, reset);
      this.passwordResetTokenIndex.set(reset.tokenHash, reset.id);
    }
  }

  private snapshot(): CoreStoreSnapshot {
    return {
      organizations: [...this.organizations.values()],
      users: [...this.users.values()],
      roles: [...this.roles.values()],
      sessions: [...this.sessions.values()],
      auditLogs: this.auditLogs,
      invitations: [...this.invitations.values()],
      files: [...this.files.values()],
      notifications: [...this.notifications.values()],
      featureFlags: [...this.featureFlags.values()],
      passwordResetRequests: [...this.passwordResetRequests.values()]
    };
  }

  private persist() {
    this.persistence.save(this.snapshot());
  }

  private buildLoginResult(user: User, organization: Organization, permissions: CorePermission[], issued: IssuedSession): LoginResult {
    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      expiresAt: issued.session.expiresAt,
      refreshExpiresAt: issued.session.refreshExpiresAt,
      user: stripPassword(user),
      organization,
      permissions
    };
  }

  private resolveSessionByAccessToken(accessToken: string) {
    const sessionId = this.accessTokenIndex.get(hashToken(accessToken));
    return sessionId ? this.sessions.get(sessionId) ?? null : null;
  }

  private resolveSessionByRefreshToken(refreshToken: string) {
    const sessionId = this.refreshTokenIndex.get(hashToken(refreshToken));
    return sessionId ? this.sessions.get(sessionId) ?? null : null;
  }

  private resolveInvitation(token: string) {
    const invitationId = this.invitationTokenIndex.get(hashToken(token));
    return invitationId ? this.invitations.get(invitationId) ?? null : null;
  }

  private resolvePasswordResetRequest(token: string) {
    const resetId = this.passwordResetTokenIndex.get(hashToken(token));
    return resetId ? this.passwordResetRequests.get(resetId) ?? null : null;
  }

  private toPublicSession(session: SessionRecord): PublicSession {
    const isRevoked = Boolean(session.revokedAt);
    const isExpired = Date.parse(session.expiresAt) <= Date.now();
    const { accessTokenHash: _accessTokenHash, refreshTokenHash: _refreshTokenHash, ...safeSession } = session;
    return structuredClone({
      ...safeSession,
      clientFamily: clientFamilyForSessionClient(session.clientType),
      status: isRevoked ? "revoked" : isExpired ? "expired" : "active",
      isExpired,
      isRevoked
    });
  }

  private toPublicInvitation(invitation: InvitationRecord, token?: string): Invitation {
    return structuredClone({
      id: invitation.id,
      organizationId: invitation.organizationId,
      email: invitation.email,
      roleCodes: invitation.roleCodes,
      ...(token ? { token } : {}),
      status: invitation.status,
      invitedByUserId: invitation.invitedByUserId,
      acceptedByUserId: invitation.acceptedByUserId,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt
    });
  }

  private toPublicPasswordResetRequest(reset: PasswordResetRequestRecord, token?: string): PasswordResetRequest {
    return structuredClone({
      id: reset.id,
      organizationId: reset.organizationId,
      userId: reset.userId,
      ...(token ? { token } : {}),
      status: reset.status,
      requestedAt: reset.requestedAt,
      updatedAt: reset.updatedAt,
      expiresAt: reset.expiresAt,
      consumedAt: reset.consumedAt
    });
  }

  private canReadFile(actor: Actor, file: FileRecord) {
    if (file.uploadedByUserId === actor.user.id) return true;
    if (hasPermission(actor.permissions, "support.read") || hasPermission(actor.permissions, "audit.read")) return true;
    if (!file.entityType) return false;

    const entityPermissions = permissionsForFileEntity(file.entityType);
    return entityPermissions.some((permission) => hasPermission(actor.permissions, permission));
  }
}

export const coreStore = new CoreStore();

function permissionsForFileEntity(entityType: string) {
  const normalized = entityType.toLowerCase();
  if (["order", "route", "assignment", "incident"].includes(normalized)) return ["orders.read"] as const;
  if (["vehicle", "trailer", "driver", "counterparty", "address"].includes(normalized)) return ["master_data.read"] as const;
  if (isDocumentManagedFileEntity(normalized)) return ["documents.read"] as const;
  if (["document", "certificate", "etrn", "etrn_title", "legal_signature"].includes(normalized)) return ["documents.read"] as const;
  if (["maintenance_plan", "service_work", "readiness_evidence"].includes(normalized)) return ["fms.read"] as const;
  if (["report", "report_job"].includes(normalized)) return ["reports.read"] as const;
  if (["thread", "message", "communication_message"].includes(normalized)) return ["communications.read"] as const;
  if (["sync_task", "delivery_attempt", "dead_letter", "integration"].includes(normalized)) return ["integrations.manage"] as const;
  return [] as const;
}

export function isDocumentManagedFileEntity(entityType?: string) {
  const normalized = entityType?.trim().toLowerCase();
  return !!normalized && [
    "generated_document",
    "order_document",
    "mobile_document_photo",
    "document",
    "certificate",
    "etrn",
    "etrn_title",
    "legal_signature"
  ].includes(normalized);
}

function getFixedRoleDescription(roleCode: (typeof roleCodes)[number]) {
  const descriptions: Record<(typeof roleCodes)[number], string> = {
    system_admin: "Полный технический доступ ко всем организациям и системным настройкам.",
    organization_admin: "Управляет компанией, сотрудниками, должностями и всеми рабочими блоками.",
    logistician: "Ведёт заявки, маршруты, исполнение, документы и коммуникации по перевозкам.",
    senior_logistician: "Контролирует логистов и рабочие процессы перевозок с расширенным просмотром команды.",
    driver: "Работает с назначенными перевозками, статусами, документами и мобильным приложением.",
    accountant: "Ведёт финансы, документы, платежи, расходы, цены и отчётность.",
    manager: "Просматривает операционные показатели, финансы, отчёты и создаёт базовых сотрудников.",
    integration_user: "Служебная роль для обмена данными через интеграции.",
    support: "Служебная роль поддержки для диагностики и просмотра системных данных."
  };
  return descriptions[roleCode];
}

function sanitizeFilename(value: string) {
  const normalized = value
    .replaceAll("\\", "/")
    .split("/")
    .filter(Boolean)
    .pop()
    ?.replaceAll(/[\u0000-\u001f\u007f]/g, "")
    .trim();

  if (!normalized || normalized === "." || normalized === "..") {
    throw new Error("filename is required");
  }

  return normalized;
}

function normalizeOrganizationRecord(
  organization: Organization | (Omit<Organization, "legalName"> & { legalName?: string })
): Organization {
  const name = normalizeOptionalString(organization.name) ?? organization.name;
  return {
    ...organization,
    name,
    legalName: normalizeOptionalString(organization.legalName) ?? name,
    inn: normalizeOptionalString(organization.inn),
    kpp: normalizeOptionalString(organization.kpp),
    ogrn: normalizeOptionalString(organization.ogrn),
    legalAddress: normalizeOptionalString(organization.legalAddress),
    ownerPosition: normalizeOptionalString(organization.ownerPosition)
  };
}

function normalizeOptionalString(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function normalizeRequiredString(value: unknown, fieldName: string) {
  if (typeof value !== "string") throw new Error(`${fieldName} is required`);
  const normalized = value.trim();
  if (!normalized) throw new Error(`${fieldName} is required`);
  return normalized;
}

function resolveDemoSeedPolicy(env: NodeJS.ProcessEnv): DemoSeedPolicy {
  const envName = (env.CARGORUN_ENV ?? env.NODE_ENV ?? "local").toLowerCase();
  const configured = env.CARGORUN_ENABLE_DEMO_SEED;
  const enabled = configured === "true"
    ? true
    : configured === "false"
      ? false
      : envName === "local" || envName === "test";

  return { enabled, envName };
}

function isProductionEnv(envName: string) {
  return envName === "prod" || envName === "production";
}
