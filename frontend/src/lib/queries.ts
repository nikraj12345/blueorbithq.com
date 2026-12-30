'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type QueryParams } from './api';
import { MAIL_PAGE_SIZE, MAIL_REFRESH_INTERVAL_MS } from './types';
import type {
  AssignableUser,
  AuditLogEntry,
  Customer,
  CustomerDetail,
  DashboardSummary,
  LeadCounts,
  LeadStatusCounts,
  LeadDetail,
  LeadListItem,
  MailAccountsResponse,
  MailFolder,
  MailListItem,
  MailMessageDetail,
  MetaAdsResponse,
  MetaEvent,
  MetaStatus,
  Paginated,
  Property,
  PropertyDetail,
  Role,
  TeamUser,
  UserDetail,
} from './types';

/** Central query keys so mutations can invalidate precisely. */
export const qk = {
  dashboard: ['dashboard'] as const,
  leads: ['leads'] as const,
  leadList: (p: QueryParams) => ['leads', 'list', p] as const,
  leadCounts: ['leads', 'counts'] as const,
  leadStatusCounts: (p: QueryParams) => ['leads', 'status-counts', p] as const,
  lead: (id: string) => ['leads', 'detail', id] as const,
  customers: ['customers'] as const,
  customerList: (p: QueryParams) => ['customers', 'list', p] as const,
  customer: (id: string) => ['customers', 'detail', id] as const,
  properties: ['properties'] as const,
  propertyList: (p: QueryParams) => ['properties', 'list', p] as const,
  property: (id: string) => ['properties', 'detail', id] as const,
  cities: ['properties', 'cities'] as const,
  users: ['users'] as const,
  userList: (p: QueryParams) => ['users', 'list', p] as const,
  user: (id: string) => ['users', 'detail', id] as const,
  assignable: ['users', 'assignable'] as const,
  managerOptions: (role: Role) => ['users', 'manager-options', role] as const,
  meta: ['meta'] as const,
  audit: (p: QueryParams) => ['audit', p] as const,
  mail: ['mail'] as const,
  mailMessages: (email: string, folder: string, page: number, search: string) =>
    ['mail', 'messages', email, folder, page, search] as const,
  mailMessage: (email: string, folder: string, uid: number) =>
    ['mail', 'message', email, folder, uid] as const,
};

export const useDashboard = () =>
  useQuery({
    queryKey: qk.dashboard,
    queryFn: () => api<DashboardSummary>('/dashboard/summary'),
    refetchInterval: 60_000,
  });

export const LEADS_PAGE_SIZE = 20;

export const useLeads = (params: QueryParams, enabled = true) =>
  useQuery({
    enabled,
    queryKey: qk.leadList(params),
    queryFn: () => api<Paginated<LeadListItem>>('/leads', { query: params }),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });

/** Leads list with 20-item pages; call `fetchNextPage` when the user scrolls near the bottom. */
export const useLeadsInfinite = (params: QueryParams, enabled = true) => {
  const pageSize = LEADS_PAGE_SIZE;
  const { page: _page, pageSize: _ps, ...filters } = params;
  const query = { ...filters, pageSize };

  return useInfiniteQuery({
    enabled,
    queryKey: ['leads', 'infinite', query] as const,
    queryFn: ({ pageParam }) =>
      api<Paginated<LeadListItem>>('/leads', { query: { ...query, page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    refetchInterval: 60_000,
  });
};

export const useLeadCounts = (enabled = true) =>
  useQuery({
    queryKey: qk.leadCounts,
    queryFn: () => api<LeadCounts>('/leads/counts'),
    enabled,
    refetchInterval: 60_000,
  });

/** Pipeline column totals for the current filters (not limited to loaded scroll pages). */
export const useLeadsStatusCounts = (params: QueryParams, enabled = true) => {
  const { page: _page, pageSize: _ps, ...filters } = params;
  return useQuery({
    enabled,
    queryKey: qk.leadStatusCounts(filters),
    queryFn: () => api<LeadStatusCounts>('/leads/status-counts', { query: filters }),
    refetchInterval: 60_000,
  });
};

export const useLead = (id: string) =>
  useQuery({ queryKey: qk.lead(id), queryFn: () => api<LeadDetail>(`/leads/${id}`) });

export const useCustomers = (params: QueryParams) =>
  useQuery({
    queryKey: qk.customerList(params),
    queryFn: () => api<Paginated<Customer>>('/customers', { query: params }),
    placeholderData: keepPreviousData,
  });

export const useCustomer = (id: string) =>
  useQuery({ queryKey: qk.customer(id), queryFn: () => api<CustomerDetail>(`/customers/${id}`) });

export const useProperties = (params: QueryParams) =>
  useQuery({
    queryKey: qk.propertyList(params),
    queryFn: () => api<Paginated<Property>>('/properties', { query: params }),
    placeholderData: keepPreviousData,
  });

export const useProperty = (id: string) =>
  useQuery({ queryKey: qk.property(id), queryFn: () => api<PropertyDetail>(`/properties/${id}`) });

export const useCities = () =>
  useQuery({
    queryKey: qk.cities,
    queryFn: () => api<string[]>('/properties/cities'),
    staleTime: 5 * 60_000,
  });

export const useUsers = (params: QueryParams, enabled = true) =>
  useQuery({
    queryKey: qk.userList(params),
    queryFn: () => api<Paginated<TeamUser>>('/users', { query: params }),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useUserDetail = (id: string | null) =>
  useQuery({ queryKey: qk.user(id ?? ''), queryFn: () => api<UserDetail>(`/users/${id}`), enabled: !!id });

export const useAssignable = (enabled = true) =>
  useQuery({
    queryKey: qk.assignable,
    queryFn: () => api<AssignableUser[]>('/users/assignable'),
    enabled,
    staleTime: 5 * 60_000,
  });

export const useManagerOptions = (role: Role, enabled = true) =>
  useQuery({
    queryKey: qk.managerOptions(role),
    queryFn: () =>
      api<{ id: string; name: string; role: Role }[]>('/users/manager-options', { query: { role } }),
    enabled,
  });

export const useMetaStatus = () =>
  useQuery({ queryKey: [...qk.meta, 'status'], queryFn: () => api<MetaStatus>('/integrations/meta/status') });

export const useMetaAds = (range?: { from?: string; to?: string }) =>
  useQuery({
    queryKey: [...qk.meta, 'ads', range?.from ?? '', range?.to ?? ''],
    queryFn: () =>
      api<MetaAdsResponse>('/integrations/meta/ads', {
        query: { from: range?.from, to: range?.to },
      }),
    staleTime: 55_000,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });

export const useMetaAdInstances = (
  key: string | null,
  ids: { adId?: string | null; formId?: string | null },
  range?: { from?: string; to?: string },
) =>
  useQuery({
    queryKey: [...qk.meta, 'instances', key ?? '', ids.adId ?? '', ids.formId ?? '', range?.from ?? '', range?.to ?? ''],
    queryFn: () =>
      api<{ leads: MetaAdsResponse['items'][0]['leads']; duplicateEvents: MetaAdsResponse['items'][0]['duplicateEvents'] }>(
        '/integrations/meta/ads/instances',
        {
          query: {
            key: key!,
            adId: ids.adId ?? undefined,
            formId: ids.formId ?? undefined,
            from: range?.from,
            to: range?.to,
          },
        },
      ),
    enabled: !!key,
    staleTime: 30_000,
  });

export const useMetaEvents = (params: QueryParams) =>
  useQuery({
    queryKey: [...qk.meta, 'events', params],
    queryFn: () => api<Paginated<MetaEvent>>('/integrations/meta/events', { query: params }),
    placeholderData: keepPreviousData,
  });

export const useMailAccounts = (enabled: boolean) =>
  useQuery({
    queryKey: qk.mail,
    queryFn: () => api<MailAccountsResponse>('/mail/accounts'),
    enabled,
    refetchInterval: MAIL_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

export const useMailMessages = (
  email: string | undefined,
  folder: MailFolder,
  page: number,
  search: string,
  enabled: boolean,
) =>
  useQuery({
    queryKey: qk.mailMessages(email ?? '', folder, page, search),
    queryFn: () =>
      api<{ items: MailListItem[]; total: number; page: number; pageSize: number; folder: MailFolder }>(
        `/mail/accounts/${encodeURIComponent(email!)}/messages`,
        { query: { page, pageSize: MAIL_PAGE_SIZE, folder, q: search || undefined } },
      ),
    enabled: enabled && !!email,
    staleTime: MAIL_REFRESH_INTERVAL_MS,
    refetchInterval: MAIL_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
  });

export const useMailMessage = (
  email: string | undefined,
  folder: MailFolder,
  uid: number | undefined,
) =>
  useQuery({
    queryKey: qk.mailMessage(email ?? '', folder, uid ?? 0),
    queryFn: () =>
      api<MailMessageDetail>(
        `/mail/accounts/${encodeURIComponent(email!)}/messages/${uid}`,
        { query: { folder } },
      ),
    enabled: !!email && uid != null && uid > 0,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

export const useAuditLogs = (params: QueryParams) =>
  useQuery({
    queryKey: qk.audit(params),
    queryFn: () => api<Paginated<AuditLogEntry>>('/audit-logs', { query: params }),
    placeholderData: keepPreviousData,
  });
