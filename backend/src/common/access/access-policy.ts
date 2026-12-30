import { type Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';

/**
 * Central data-access rules. All services build their WHERE clauses from here,
 * so visibility is enforced in one place (never only hidden in the UI).
 *
 *   SUPER_ADMIN  everything
 *   ADMIN        everything except managing SUPER_ADMIN / other ADMIN accounts
 *   TEAM_LEAD    own records + records of sales persons who report to them
 *   SALES        own records only
 *   ACCOUNTS     finance; read-only customers & properties; no leads
 */

export const isAdminLike = (u: Pick<AuthUser, 'role'>): boolean =>
  u.role === Role.SUPER_ADMIN || u.role === Role.ADMIN;

/** Leads the user is allowed to see. */
export function leadScope(user: AuthUser): Prisma.LeadWhereInput {
  switch (user.role) {
    case Role.SUPER_ADMIN:
    case Role.ADMIN:
      return {};
    case Role.TEAM_LEAD:
      return { OR: [{ ownerId: user.id }, { owner: { managerId: user.id } }] };
    case Role.SALES:
      return { ownerId: user.id };
    default:
      return { id: { in: [] } }; // ACCOUNTS: no lead access
  }
}

/** Customers the user is allowed to see. */
export function customerScope(user: AuthUser): Prisma.CustomerWhereInput {
  switch (user.role) {
    case Role.SUPER_ADMIN:
    case Role.ADMIN:
    case Role.ACCOUNTS:
      return {};
    case Role.TEAM_LEAD:
      return { OR: [{ ownerId: user.id }, { owner: { managerId: user.id } }] };
    case Role.SALES:
      return { ownerId: user.id };
    default:
      return { id: { in: [] } };
  }
}

/** Which roles an actor may create/edit/deactivate. */
export function manageableRoles(actor: Pick<AuthUser, 'role'>): Role[] {
  if (actor.role === Role.SUPER_ADMIN)
    return [Role.SUPER_ADMIN, Role.ADMIN, Role.TEAM_LEAD, Role.SALES, Role.ACCOUNTS];
  if (actor.role === Role.ADMIN) return [Role.TEAM_LEAD, Role.SALES, Role.ACCOUNTS];
  return [];
}

/** Which manager roles are valid for a given role (reporting line). */
export function allowedManagerRoles(role: Role): Role[] {
  switch (role) {
    case Role.SALES:
      return [Role.TEAM_LEAD];
    case Role.TEAM_LEAD:
    case Role.ACCOUNTS:
      return [Role.ADMIN, Role.SUPER_ADMIN];
    case Role.ADMIN:
      return [Role.SUPER_ADMIN];
    default:
      return [];
  }
}

/** Roles that can own leads. */
export const LEAD_OWNER_ROLES: Role[] = [Role.SALES, Role.TEAM_LEAD];

/**
 * Can `actor` hand a lead to `target`?
 * Admins: any active sales person / team lead. Team lead: self or own team. Sales: only self.
 */
export function canAssignLeadTo(
  actor: Pick<AuthUser, 'id' | 'role'>,
  target: { id: string; role: Role; managerId: string | null },
): boolean {
  if (!LEAD_OWNER_ROLES.includes(target.role)) return false;
  if (isAdminLike(actor)) return true;
  if (actor.role === Role.TEAM_LEAD) return target.id === actor.id || target.managerId === actor.id;
  if (actor.role === Role.SALES) return target.id === actor.id;
  return false;
}
