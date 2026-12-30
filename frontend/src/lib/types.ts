// API contract types (mirror the NestJS responses).

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'TEAM_LEAD' | 'SALES' | 'ACCOUNTS';
export type LeadStatus =
  'NEW' | 'CONTACTED' | 'QUALIFIED' | 'VISIT_SCHEDULED' | 'VISIT_DONE' | 'NEGOTIATION' | 'WON' | 'LOST';
export type LeadSource =
  | 'META_FACEBOOK'
  | 'META_INSTAGRAM'
  | 'META_WHATSAPP'
  | 'WEBSITE'
  | 'WALK_IN'
  | 'REFERRAL'
  | 'DIRECT_CALL'
  | 'OTHER';
export type LeadTemperature = 'HOT' | 'WARM' | 'COLD';
export type Requirement = 'BUY' | 'RENT' | 'SELL';
export type PropertyType =
  'APARTMENT' | 'INDEPENDENT_HOUSE' | 'VILLA' | 'PLOT' | 'COMMERCIAL_SHOP' | 'OFFICE' | 'WAREHOUSE' | 'OTHER';
export type LeadActivityType =
  | 'CREATED'
  | 'NOTE'
  | 'CALL'
  | 'WHATSAPP'
  | 'EMAIL'
  | 'MEETING'
  | 'STATUS_CHANGED'
  | 'ASSIGNED'
  | 'FOLLOW_UP_SET'
  | 'RE_ENQUIRY'
  | 'CONVERTED'
  | 'UPDATED';
export type CustomerType = 'BUYER' | 'SELLER' | 'TENANT' | 'LANDLORD' | 'INVESTOR';
export type ListingType = 'SALE' | 'RENT';
export type PropertyStatus = 'AVAILABLE' | 'ON_HOLD' | 'BOOKED' | 'SOLD' | 'RENTED' | 'INACTIVE';
export type Furnishing = 'UNFURNISHED' | 'SEMI_FURNISHED' | 'FULLY_FURNISHED';
export type MetaEventStatus = 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'DUPLICATE' | 'FAILED';

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface UserRef {
  id: string;
  name: string;
  role?: Role;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  managerId: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  receivesMetaLeads: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  manager: UserRef | null;
}

export interface TeamUser extends Me {
  activeReports: number;
  openLeads: number;
}

export interface UserDetail extends Me {
  reports: (UserRef & { isActive: boolean })[];
  stats: { openLeads: number; wonLeads: number; customers: number };
}

export interface AssignableUser {
  id: string;
  name: string;
  role: Role;
  managerId: string | null;
  manager: UserRef | null;
}

export interface LeadListItem {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  city: string | null;
  location: string | null;
  requirement: Requirement | null;
  propertyType: PropertyType | null;
  configuration: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  source: LeadSource;
  status: LeadStatus;
  temperature: LeadTemperature | null;
  nextFollowUpAt: string | null;
  firstContactedAt: string | null;
  lastContactedAt: string | null;
  assignedAt: string | null;
  metaLeadgenId: string | null;
  metaPageId: string | null;
  metaFormId: string | null;
  metaFormName: string | null;
  metaCampaignId: string | null;
  metaCampaignName: string | null;
  metaAdsetId: string | null;
  metaAdsetName: string | null;
  metaAdId: string | null;
  metaAdName: string | null;
  metaPlatform: string | null;
  metaIsOrganic: boolean | null;
  metaAnswers: Record<string, string> | null;
  consentAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: UserRef | null;
}

export interface LeadActivity {
  id: string;
  type: LeadActivityType;
  content: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: UserRef | null;
}

export interface LeadDetail extends LeadListItem {
  alternatePhone: string | null;
  lostReason: string | null;
  firstContactedAt: string | null;
  assignedAt: string | null;
  customerId: string | null;
  interestedPropertyId: string | null;
  metaLeadgenId: string | null;
  metaFormName: string | null;
  metaCampaignId: string | null;
  metaAdsetName: string | null;
  metaPlatform: string | null;
  metaIsOrganic: boolean | null;
  metaAnswers: Record<string, string> | null;
  consentAt: string | null;
  owner: (UserRef & { phone: string | null; managerId: string | null }) | null;
  createdBy: UserRef | null;
  customer: UserRef | null;
  interestedProperty: {
    id: string;
    number: number;
    title: string;
    price: number;
    listingType: ListingType;
    locality: string;
    city: string;
  } | null;
  activities: LeadActivity[];
}

export interface LeadCounts {
  open: number;
  new: number;
  followUpToday: number;
  overdue: number;
  unassigned: number;
  won: number;
  lost: number;
}

export type LeadStatusCounts = Record<LeadStatus, number>;

export interface DuplicateInfo {
  id: string | null;
  name: string | null;
  status: LeadStatus;
  ownerName: string;
  createdAt: string;
  visible: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  alternatePhone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  types: CustomerType[];
  budgetMin: number | null;
  budgetMax: number | null;
  preferredLocations: string[];
  preferredPropertyTypes: PropertyType[];
  notes: string | null;
  ownerId: string | null;
  createdAt: string;
  owner: UserRef | null;
  _count?: { leads: number };
}

export interface CustomerDetail extends Customer {
  createdBy: UserRef | null;
  leads: {
    id: string;
    status: LeadStatus;
    source: LeadSource;
    requirement: Requirement | null;
    configuration: string | null;
    createdAt: string;
    owner: UserRef | null;
    interestedProperty: { id: string; number: number; title: string } | null;
  }[];
}

export interface Property {
  id: string;
  number: number;
  code: string;
  title: string;
  description: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  status: PropertyStatus;
  price: number;
  securityDeposit: number | null;
  maintenance: number | null;
  bhk: number | null;
  carpetAreaSqft: number | null;
  builtUpAreaSqft: number | null;
  floor: number | null;
  totalFloors: number | null;
  facing: string | null;
  furnishing: Furnishing | null;
  parking: number | null;
  projectName: string | null;
  address: string | null;
  locality: string;
  city: string;
  pincode: string | null;
  reraNumber: string | null;
  features: string[];
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  assignedToId: string | null;
  createdById: string | null;
  isPublished: boolean;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  assignedTo: UserRef | null;
}

export interface PropertyDetail extends Property {
  createdBy: UserRef | null;
  priceHistory: {
    id: string;
    oldPrice: number | null;
    newPrice: number;
    createdAt: string;
    changedBy: UserRef | null;
  }[];
  interestedLeads: number;
  canEdit: boolean;
}

export interface DashboardSummary {
  generatedAt: string;
  properties: { forSale: number; forRent: number; totalSale: number; totalRent: number; booked: number };
  leads: {
    activeLeads: number;
    newToday: number;
    newThisMonth: number;
    followUpsToday: number;
    overdue: number;
    unassigned: number;
    wonThisMonth: number;
    byStatus: { status: LeadStatus; count: number }[];
    bySource: { source: LeadSource; count: number }[];
    trend: { date: string; count: number }[];
    dueToday: {
      id: string;
      name: string;
      phone: string;
      status: LeadStatus;
      nextFollowUpAt: string;
      owner: UserRef | null;
    }[];
    recentActivities: (LeadActivity & { lead: { id: string; name: string } })[];
    team:
      | {
          user: { id: string; name: string; role: Role; teamLead: string | null };
          open: number;
          visits: number;
          won: number;
          lost: number;
          newThisMonth: number;
          overdue: number;
        }[]
      | null;
  } | null;
}

export interface MetaStatus {
  configured: boolean;
  webhookVerifyTokenSet: boolean;
  pageIds: string[];
  graphVersion: string;
  reconciliationEnabled: boolean;
  simulationAllowed: boolean;
  lastEventAt: string | null;
  counts: Partial<Record<MetaEventStatus, number>>;
  rotation: { id: string; name: string; lastLeadAssignedAt: string | null }[];
}

export interface MetaAdDuplicateEvent {
  id: string;
  leadgenId: string;
  receivedAt: string;
  /** When this contact first enquired in the CRM (before this duplicate submission). */
  previousEnquiredAt: string | null;
  leadId: string | null;
  leadName: string | null;
  phone: string | null;
}

export interface MetaAdLeadInstance {
  id: string;
  name: string;
  phone: string;
  source: LeadSource;
  status: LeadStatus;
  temperature: LeadTemperature | null;
  configuration: string | null;
  location: string | null;
  city: string | null;
  createdAt: string;
  consentAt: string | null;
  firstContactedAt: string | null;
  nextFollowUpAt: string | null;
  metaLeadgenId: string | null;
  metaAnswers: Record<string, string> | null;
  owner: { id: string; name: string } | null;
}

export interface MetaAdInsights {
  impressions: number | null;
  reach: number | null;
  clicks: number | null;
  uniqueClicks: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  spend: number | null;
  frequency: number | null;
  costPerLead: number | null;
  /** Leads Meta attributed to this ad for the same period as spend/CPL. */
  metaLeads: number | null;
  dateStart: string | null;
  dateStop: string | null;
  error: string | null;
}

export interface MetaAdItem {
  platforms: { name: string; count: number }[];
  forms: { name: string; count: number }[];
  key: string;
  adId: string | null;
  adName: string;
  adsetId: string | null;
  adsetName: string | null;
  campaignId: string | null;
  campaignName: string | null;
  formId: string | null;
  formName: string | null;
  formStatus: string | null;
  platform: 'fb' | 'ig' | 'wa';
  isOrganic: boolean | null;
  runStatus: 'RUNNING' | 'DONE';
  effectiveStatus: string | null;
  /** When the ad was created on Meta; null when Meta hasn't told us. */
  createdTime: string | null;
  /** Form submissions received from Meta (matches Ads Manager when all events are synced). */
  totalLeads: number;
  /** Unique lead records in the CRM (re-enquiries on the same phone count once). */
  crmLeads: number;
  /** Form submissions where the phone already existed in the CRM (logged as re-enquiry). */
  duplicateSubmissions: number;
  duplicateEvents: MetaAdDuplicateEvent[];
  openLeads: number;
  wonLeads: number;
  lostLeads: number;
  conversionRate: number;
  avgResponseMinutes: number | null;
  insights: MetaAdInsights | null;
  byStatus: Record<LeadStatus, number>;
  byTemp: Record<LeadTemperature, number>;
  /** null for an ad that has produced no lead yet */
  firstLeadAt: string | null;
  lastLeadAt: string | null;
  leads: MetaAdLeadInstance[];
}

export interface MailAccount {
  email: string;
  label: string;
  messageCount: number | null;
  lastError: string | null;
}

export interface MailAccountsResponse {
  imapHost: string;
  smtpHost: string;
  accounts: MailAccount[];
}

export type MailFolder = 'INBOX' | 'SPAM' | 'SENT';

export interface MailListItem {
  uid: number;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  subject: string;
  sentAt: string;
  preview: string;
  hasAttachments: boolean;
}

export interface MailAttachmentMeta {
  index: number;
  filename: string;
  contentType: string;
  size: number;
}

export interface MailAttachmentUpload {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

export interface MailThreadItem {
  uid: number;
  folder: MailFolder;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  toAddresses: { name?: string | null; address?: string }[];
  subject: string;
  bodyText: string | null;
  bodyHtml: string | null;
  sentAt: string;
  messageId: string | null;
  attachments: MailAttachmentMeta[];
}

export interface MailMessageDetail {
  uid: number;
  mailboxEmail: string;
  listFolder: MailFolder;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  toAddresses: { name?: string | null; address?: string }[];
  ccAddresses: { name?: string | null; address?: string }[];
  subject: string;
  bodyText: string | null;
  bodyHtml: string | null;
  sentAt: string;
  messageId: string | null;
  thread: MailThreadItem[];
}

export const MAIL_PAGE_SIZE = 50;
/** Auto-refetch live IMAP inbox while Mail is open */
export const MAIL_REFRESH_INTERVAL_MS = 3 * 60_000;

export interface MetaAdsResponse {
  summary: {
    totalAds: number;
    runningAds: number;
    doneAds: number;
    totalMetaLeads: number;
    totalDuplicateSubmissions: number;
    totalWon: number;
    avgResponseMinutes: number | null;
    totalImpressions: number;
    totalClicks: number;
    avgCtr: number | null;
    totalSpend: number | null;
    dateFrom?: string | null;
    dateTo?: string | null;
  };
  items: MetaAdItem[];
}

export interface MetaEvent {
  id: string;
  leadgenId: string;
  formId: string | null;
  origin: string;
  status: MetaEventStatus;
  attempts: number;
  lastError: string | null;
  receivedAt: string;
  processedAt: string | null;
  lead: { id: string; name: string; owner: { name: string } | null } | null;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  changes: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actor: UserRef | null;
}
