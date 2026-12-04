import { roles, type Role } from "@lumora/shared-types";

type UserRoleState = {
  role?: unknown;
  roles?: unknown;
};

const validRoles = new Set<string>(roles);

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && validRoles.has(value);
}

export function approvedRolesFor(user: UserRoleState): Role[] {
  if (!Array.isArray(user.roles)) {
    return isRole(user.role) ? [user.role] : [];
  }
  return [...new Set(user.roles.filter(isRole))];
}

export function resolveActiveRole(user: UserRoleState, requestedRole?: unknown): Role | null {
  const approvedRoles = approvedRolesFor(user);
  if (requestedRole !== undefined) {
    return isRole(requestedRole) && approvedRoles.includes(requestedRole)
      ? requestedRole
      : null;
  }
  if (isRole(user.role) && approvedRoles.includes(user.role)) return user.role;
  return approvedRoles[0] ?? null;
}

