import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import {
  allowedManagerRoles,
  canAssignLeadTo,
  customerScope,
  leadScope,
  manageableRoles,
} from './access-policy';

const user = (role: Role, id = 'me'): AuthUser => ({
  id,
  role,
  name: 'Test',
  email: 't@example.com',
  managerId: null,
  mustChangePassword: false,
});

describe('leadScope', () => {
  it('gives admins everything', () => {
    expect(leadScope(user(Role.SUPER_ADMIN))).toEqual({});
    expect(leadScope(user(Role.ADMIN))).toEqual({});
  });
  it('limits team leads to their own and their team members leads', () => {
    expect(leadScope(user(Role.TEAM_LEAD))).toEqual({
      OR: [{ ownerId: 'me' }, { owner: { managerId: 'me' } }],
    });
  });
  it('limits sales persons to their own leads', () => {
    expect(leadScope(user(Role.SALES))).toEqual({ ownerId: 'me' });
  });
  it('gives accounts no leads', () => {
    expect(leadScope(user(Role.ACCOUNTS))).toEqual({ id: { in: [] } });
  });
});

describe('customerScope', () => {
  it('lets accounts read all customers', () => {
    expect(customerScope(user(Role.ACCOUNTS))).toEqual({});
  });
});

describe('manageableRoles', () => {
  it('super admin manages everyone, admin cannot manage admins', () => {
    expect(manageableRoles(user(Role.SUPER_ADMIN))).toContain(Role.ADMIN);
    expect(manageableRoles(user(Role.ADMIN))).toEqual([Role.TEAM_LEAD, Role.SALES, Role.ACCOUNTS]);
    expect(manageableRoles(user(Role.TEAM_LEAD))).toEqual([]);
  });
});

describe('allowedManagerRoles (reporting line)', () => {
  it('sales report to team leads, team leads and accounts to admins', () => {
    expect(allowedManagerRoles(Role.SALES)).toEqual([Role.TEAM_LEAD]);
    expect(allowedManagerRoles(Role.TEAM_LEAD)).toEqual([Role.ADMIN, Role.SUPER_ADMIN]);
    expect(allowedManagerRoles(Role.ACCOUNTS)).toEqual([Role.ADMIN, Role.SUPER_ADMIN]);
    expect(allowedManagerRoles(Role.SUPER_ADMIN)).toEqual([]);
  });
});

describe('canAssignLeadTo', () => {
  const salesInTeam = { id: 's1', role: Role.SALES, managerId: 'tl' };
  const salesOtherTeam = { id: 's2', role: Role.SALES, managerId: 'other-tl' };
  const accounts = { id: 'a1', role: Role.ACCOUNTS, managerId: null };

  it('admin can assign to any sales person, never to accounts', () => {
    expect(canAssignLeadTo(user(Role.ADMIN), salesOtherTeam)).toBe(true);
    expect(canAssignLeadTo(user(Role.ADMIN), accounts)).toBe(false);
  });
  it('team lead can assign only within their team', () => {
    const tl = user(Role.TEAM_LEAD, 'tl');
    expect(canAssignLeadTo(tl, salesInTeam)).toBe(true);
    expect(canAssignLeadTo(tl, salesOtherTeam)).toBe(false);
    expect(canAssignLeadTo(tl, { id: 'tl', role: Role.TEAM_LEAD, managerId: 'adm' })).toBe(true);
  });
  it('sales can only keep leads for themselves', () => {
    expect(canAssignLeadTo(user(Role.SALES, 's1'), salesInTeam)).toBe(true);
    expect(canAssignLeadTo(user(Role.SALES, 's1'), salesOtherTeam)).toBe(false);
  });
});
