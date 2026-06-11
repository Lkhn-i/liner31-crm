import type { CorePermission, RoleCode } from "../../../../packages/shared/src/contracts.ts";
import type { MobileRoleBundle, SessionClientFamily, SessionClientType } from "./mobile-access.ts";

export type EntityStatus = "active" | "disabled" | "archived";
export type RoleKind = "fixed" | "custom";

export type Organization = {
  id: string;
  name: string;
  legalName: string;
  inn?: string;
  kpp?: string;
  ogrn?: string;
  legalAddress?: string;
  ownerPosition?: string;
  status: EntityStatus;
  timezone: string;
  createdAt: string;
  updatedAt: string;
};

export type User = {
  id: string;
  organizationId: string;
  email: string;
  phone?: string;
  fullName: string;
  status: EntityStatus;
  passwordHash: string;
  roleCodes: RoleCode[];
  createdAt: string;
  updatedAt: string;
};

export type PublicUser = Omit<User, "passwordHash">;

export type IssuedCredentials = {
  email: string;
  password: string;
};

export type CreateUserResult = {
  user: PublicUser;
  issuedCredentials: IssuedCredentials;
};

export type Role = {
  id: string;
  organizationId: string | null;
  code: RoleCode;
  name: string;
  description?: string;
  kind: RoleKind;
  status: "active" | "archived";
  permissions: CorePermission[];
  createdAt: string;
  updatedAt: string;
};

export type SessionRecord = {
  id: string;
  accessTokenHash: string;
  refreshTokenHash: string;
  userId: string;
  organizationId: string;
  clientType?: SessionClientType;
  deviceId?: string;
  deviceLabel?: string;
  mobileRoleBundle?: MobileRoleBundle;
  createdAt: string;
  expiresAt: string;
  refreshExpiresAt: string;
  revokedAt?: string;
};

export type PublicSession = Omit<SessionRecord, "accessTokenHash" | "refreshTokenHash"> & {
  clientFamily: SessionClientFamily;
  status: "active" | "expired" | "revoked";
  isExpired: boolean;
  isRevoked: boolean;
};

export type Actor = {
  organization: Organization;
  user: PublicUser;
  permissions: CorePermission[];
  session: SessionRecord;
};

export type AuditLog = {
  id: string;
  organizationId: string;
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type InvitationRecord = {
  id: string;
  organizationId: string;
  email: string;
  roleCodes: RoleCode[];
  tokenHash: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedByUserId: string;
  acceptedByUserId?: string;
  expiresAt: string;
  createdAt: string;
};

export type Invitation = Omit<InvitationRecord, "tokenHash"> & {
  token?: string;
};

export type FileRecord = {
  id: string;
  organizationId: string;
  filename: string;
  contentType: string;
  byteSize: number;
  entityType?: string;
  entityId?: string;
  storageKey: string;
  uploadedByUserId: string;
  createdAt: string;
};

export type NotificationRecord = {
  id: string;
  organizationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  readAt?: string;
  createdAt: string;
};

export type FeatureFlag = {
  id: string;
  organizationId: string;
  key: string;
  enabled: boolean;
  description: string;
  updatedAt: string;
};

export type PasswordResetRequestRecord = {
  id: string;
  organizationId: string;
  userId: string;
  tokenHash: string;
  status: "pending" | "consumed" | "expired" | "cancelled";
  requestedAt: string;
  updatedAt: string;
  expiresAt: string;
  consumedAt?: string;
};

export type PasswordResetRequest = Omit<PasswordResetRequestRecord, "tokenHash"> & {
  token?: string;
};

export type CreateUserInput = {
  email: string;
  fullName: string;
  password: string;
  phone?: string;
  roleCodes: RoleCode[];
};

export type CreateRoleInput = {
  name: string;
  description?: string;
  permissions: CorePermission[];
};

export type UpdateRoleInput = {
  name?: string;
  description?: string;
  permissions?: CorePermission[];
  status?: "active" | "archived";
};

export type CreateOrganizationInput = {
  organizationName: string;
  legalName?: string;
  inn?: string;
  kpp?: string;
  ogrn?: string;
  legalAddress?: string;
  ownerPosition?: string;
  adminEmail: string;
  adminFullName: string;
  adminPassword: string;
  timezone?: string;
};
