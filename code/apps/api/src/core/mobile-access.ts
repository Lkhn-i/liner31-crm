import type { CorePermission, RoleCode } from "../../../../packages/shared/src/contracts.ts";

export const mobileClientKinds = ["mobile_driver", "mobile_logist", "mobile_manager"] as const;
export type MobileClientKind = typeof mobileClientKinds[number];
export type SessionClientType = "web" | "desktop" | MobileClientKind;
export type SessionClientFamily = "web" | "desktop" | "mobile";

export const mobileRoleBundles = ["driver", "logist", "manager"] as const;
export type MobileRoleBundle = typeof mobileRoleBundles[number];

type SessionLifetime = {
  accessMinutes: number;
  refreshDays: number;
};

const bundleRoles: Record<MobileRoleBundle, RoleCode[]> = {
  driver: ["driver", "organization_admin", "system_admin"],
  logist: ["logistician", "senior_logistician", "organization_admin", "system_admin"],
  manager: ["manager", "organization_admin", "system_admin"]
};

const bundlePermissions: Record<MobileRoleBundle, CorePermission> = {
  driver: "mobile_driver.read",
  logist: "mobile_logist.read",
  manager: "mobile_manager.read"
};

const clientBundleMap: Record<MobileClientKind, MobileRoleBundle> = {
  mobile_driver: "driver",
  mobile_logist: "logist",
  mobile_manager: "manager"
};

const lifetimes: Record<SessionClientType, SessionLifetime> = {
  web: { accessMinutes: 30, refreshDays: 14 },
  desktop: { accessMinutes: 8 * 60, refreshDays: 14 },
  mobile_driver: { accessMinutes: 12 * 60, refreshDays: 30 },
  mobile_logist: { accessMinutes: 10 * 60, refreshDays: 21 },
  mobile_manager: { accessMinutes: 8 * 60, refreshDays: 14 }
};

export function isMobileClientKind(value?: string): value is MobileClientKind {
  return mobileClientKinds.includes(value as MobileClientKind);
}

export function roleBundleForClient(clientType: MobileClientKind) {
  return clientBundleMap[clientType];
}

export function sessionLifetimeForClient(clientType?: SessionClientType): SessionLifetime {
  return lifetimes[clientType ?? "web"];
}

export function clientFamilyForSessionClient(clientType?: SessionClientType): SessionClientFamily {
  if (clientType === "desktop") return "desktop";
  if (isMobileClientKind(clientType)) return "mobile";
  return "web";
}

export function requiredPermissionForMobileBundle(bundle: MobileRoleBundle) {
  return bundlePermissions[bundle];
}

export function canUseMobileBundle(roleCodes: RoleCode[], bundle: MobileRoleBundle) {
  return roleCodes.some((roleCode) => bundleRoles[bundle].includes(roleCode));
}
