import type { Role } from './types';

/**
 * UI permissions: mirror the API's access policy so users only see what they can use.
 * The API enforces every rule again; this file only decides what to show.
 */
const isAdmin = (r: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN';

export const can = {
  viewLeads: (r: Role) => r !== 'ACCOUNTS',
  /** Leads come only from Meta Lead Ads; no manual create in the UI. */
  createLeads: (_r: Role) => false,
  assignLeads: (r: Role) => isAdmin(r) || r === 'TEAM_LEAD',
  exportLeads: (r: Role) => isAdmin(r) || r === 'TEAM_LEAD',
  deleteRecords: (r: Role) => isAdmin(r),
  seeUnassigned: (r: Role) => isAdmin(r),
  editCustomers: (r: Role) => r !== 'ACCOUNTS',
  createProperties: (r: Role) => r !== 'ACCOUNTS',
  publishProperties: (r: Role) => isAdmin(r),
  viewTeam: (r: Role) => isAdmin(r) || r === 'TEAM_LEAD',
  viewMetaAds: (r: Role) => isAdmin(r) || r === 'TEAM_LEAD',
  manageUsers: (r: Role) => isAdmin(r),
  manageIntegrations: (r: Role) => isAdmin(r),
  viewAudit: (r: Role) => isAdmin(r),
  viewOrgChart: (r: Role) => r === 'SUPER_ADMIN',
  sendWhatsAppLeadBulk: (r: Role) => r === 'SUPER_ADMIN',
  viewMailInbox: (r: Role) => r === 'SUPER_ADMIN',
};

/** Roles the current user may create/edit (same rule as the API). */
export function manageableRoles(r: Role): Role[] {
  if (r === 'SUPER_ADMIN') return ['ADMIN', 'TEAM_LEAD', 'SALES', 'ACCOUNTS'];
  if (r === 'ADMIN') return ['TEAM_LEAD', 'SALES', 'ACCOUNTS'];
  return [];
}
