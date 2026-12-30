import type {
  CustomerType,
  Furnishing,
  LeadActivityType,
  LeadSource,
  LeadStatus,
  LeadTemperature,
  ListingType,
  PropertyStatus,
  PropertyType,
  Requirement,
  Role,
} from './types';

export type Tone =
  'gray' | 'blue' | 'indigo' | 'violet' | 'amber' | 'orange' | 'green' | 'red' | 'sky' | 'teal' | 'gold';

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  TEAM_LEAD: 'Team Lead',
  SALES: 'Consultant / Recruiter',
  ACCOUNTS: 'Accounts',
};
export const ROLE_TONE: Record<Role, Tone> = {
  SUPER_ADMIN: 'gold',
  ADMIN: 'indigo',
  TEAM_LEAD: 'blue',
  SALES: 'teal',
  ACCOUNTS: 'violet',
};

export const LEAD_STATUSES: LeadStatus[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'VISIT_SCHEDULED',
  'VISIT_DONE',
  'NEGOTIATION',
  'WON',
  'LOST',
];
/** Kanban columns including Won (not Lost). */
export const PIPELINE: LeadStatus[] = LEAD_STATUSES.filter((s) => s !== 'LOST');
/** Active pipeline only — matches the Open tab API filter (excludes Won & Lost). */
export const OPEN_PIPELINE: LeadStatus[] = LEAD_STATUSES.filter((s) => s !== 'LOST' && s !== 'WON');

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: Tone; color: string }> = {
  NEW: { label: 'New enquiry', tone: 'sky', color: '#0ea5e9' },
  CONTACTED: { label: 'Contacted', tone: 'blue', color: '#3b82f6' },
  QUALIFIED: { label: 'Qualified', tone: 'indigo', color: '#6366f1' },
  VISIT_SCHEDULED: { label: 'Interview scheduled', tone: 'violet', color: '#8b5cf6' },
  VISIT_DONE: { label: 'Interview completed', tone: 'amber', color: '#f59e0b' },
  NEGOTIATION: { label: 'Offer / proposal', tone: 'orange', color: '#f97316' },
  WON: { label: 'Won', tone: 'green', color: '#16a34a' },
  LOST: { label: 'Lost', tone: 'red', color: '#dc2626' },
};

export const LEAD_SOURCES: LeadSource[] = [
  'META_FACEBOOK',
  'META_INSTAGRAM',
  'META_WHATSAPP',
  'WEBSITE',
  'WALK_IN',
  'REFERRAL',
  'DIRECT_CALL',
  'OTHER',
];
export const LEAD_SOURCE: Record<LeadSource, { label: string; short: string; color: string }> = {
  META_FACEBOOK: { label: 'Facebook Lead Ad', short: 'Facebook', color: '#1877F2' },
  META_INSTAGRAM: { label: 'Instagram Lead Ad', short: 'Instagram', color: '#E1306C' },
  META_WHATSAPP: { label: 'Click-to-WhatsApp Ad', short: 'WhatsApp', color: '#25D366' },
  WEBSITE: { label: 'blueorbithq.com', short: 'Website', color: '#0f2340' },
  WALK_IN: { label: 'Walk-in / office visit', short: 'Walk-in', color: '#64748b' },
  REFERRAL: { label: 'Referral', short: 'Referral', color: '#c9a24a' },
  DIRECT_CALL: { label: 'Direct call', short: 'Call', color: '#0d9488' },
  OTHER: { label: 'Other', short: 'Other', color: '#94a3b8' },
};
/** Sources a user can pick when adding a lead by hand (Meta leads arrive automatically). */
export const MANUAL_SOURCES: LeadSource[] = [
  'WALK_IN',
  'REFERRAL',
  'DIRECT_CALL',
  'WEBSITE',
  'META_WHATSAPP',
  'OTHER',
];

export const TEMPERATURE: Record<LeadTemperature, { label: string; tone: Tone }> = {
  HOT: { label: 'Hot', tone: 'red' },
  WARM: { label: 'Warm', tone: 'amber' },
  COLD: { label: 'Cold', tone: 'sky' },
};

export const REQUIREMENT: Record<Requirement, string> = {
  BUY: 'Permanent hire (FTE)',
  RENT: 'Contract staffing',
  SELL: 'Consulting / HR advisory',
};

/** Mandate category (stored as propertyType in API) */
export const PROPERTY_TYPE: Record<PropertyType, string> = {
  APARTMENT: 'Individual contributor',
  INDEPENDENT_HOUSE: 'Mid-level professional',
  VILLA: 'Leadership / specialist',
  PLOT: 'Volume hiring program',
  COMMERCIAL_SHOP: 'Frontline / field roles',
  OFFICE: 'Corporate / HQ roles',
  WAREHOUSE: 'Operations & logistics',
  OTHER: 'Other mandate type',
};

export const LISTING_TYPE: Record<ListingType, string> = {
  SALE: 'Permanent hiring',
  RENT: 'Contract staffing',
};

export const PROPERTY_STATUS: Record<PropertyStatus, { label: string; tone: Tone }> = {
  AVAILABLE: { label: 'Open', tone: 'green' },
  ON_HOLD: { label: 'On hold', tone: 'amber' },
  BOOKED: { label: 'Shortlist / offer', tone: 'violet' },
  SOLD: { label: 'Filled', tone: 'gray' },
  RENTED: { label: 'Deployed', tone: 'gray' },
  INACTIVE: { label: 'Closed', tone: 'gray' },
};

export const FURNISHING: Record<Furnishing, string> = {
  UNFURNISHED: 'On-site',
  SEMI_FURNISHED: 'Hybrid',
  FULLY_FURNISHED: 'Remote-first',
};

export const CUSTOMER_TYPE: Record<CustomerType, { label: string; tone: Tone }> = {
  BUYER: { label: 'Hiring client', tone: 'blue' },
  SELLER: { label: 'Channel partner', tone: 'gold' },
  TENANT: { label: 'Contract client', tone: 'teal' },
  LANDLORD: { label: 'Vendor', tone: 'violet' },
  INVESTOR: { label: 'Strategic account', tone: 'green' },
};

export const LOST_REASONS = [
  'Budget / CTC mismatch',
  'Hired elsewhere',
  'Location / shift not suitable',
  'Not responding',
  'Hiring freeze',
  'Wrong contact / spam',
  'Not interested',
  'Other',
];

export const CALL_OUTCOMES: Record<string, string> = {
  CONNECTED: 'Connected',
  NO_ANSWER: 'No answer',
  BUSY: 'Busy',
  NOT_REACHABLE: 'Not reachable',
  CALL_BACK_LATER: 'Call back later',
  WRONG_NUMBER: 'Wrong number',
};

export const ACTIVITY_LABEL: Record<LeadActivityType, string> = {
  CREATED: 'Enquiry created',
  NOTE: 'Note',
  CALL: 'Call',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Email',
  MEETING: 'Meeting',
  STATUS_CHANGED: 'Status changed',
  ASSIGNED: 'Assigned',
  FOLLOW_UP_SET: 'Follow-up',
  RE_ENQUIRY: 'Re-enquiry',
  CONVERTED: 'Converted to client',
  UPDATED: 'Details updated',
};

export const PROPERTY_FEATURES = [
  'Pan-India sourcing',
  'PF & ESIC compliant',
  'Fast joiners (7-day SLA)',
  'Interview panel support',
  'Background verification',
  'Offer negotiation support',
  'Contract roll-outs',
  'Volume hiring desk',
  'Leadership search',
  'HR policy advisory',
  'Gurugram on-site support',
  'Bilingual candidates',
  'Night shift staffing',
  'Campus / fresher pipeline',
];