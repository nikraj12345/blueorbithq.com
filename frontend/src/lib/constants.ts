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
  SALES: 'Sales Representative',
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
export const PIPELINE: LeadStatus[] = LEAD_STATUSES.filter((s) => s !== 'LOST');

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: Tone; color: string }> = {
  NEW: { label: 'New', tone: 'sky', color: '#0ea5e9' },
  CONTACTED: { label: 'Contacted', tone: 'blue', color: '#3b82f6' },
  QUALIFIED: { label: 'Qualified', tone: 'indigo', color: '#6366f1' },
  VISIT_SCHEDULED: { label: 'Visit scheduled', tone: 'violet', color: '#8b5cf6' },
  VISIT_DONE: { label: 'Visit done', tone: 'amber', color: '#f59e0b' },
  NEGOTIATION: { label: 'Negotiation', tone: 'orange', color: '#f97316' },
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
  WEBSITE: { label: 'Website', short: 'Website', color: '#0f2340' },
  WALK_IN: { label: 'Walk-in', short: 'Walk-in', color: '#64748b' },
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

export const REQUIREMENT: Record<Requirement, string> = { BUY: 'Buy', RENT: 'Rent', SELL: 'Sell' };

export const PROPERTY_TYPE: Record<PropertyType, string> = {
  APARTMENT: 'Apartment / Flat',
  INDEPENDENT_HOUSE: 'Independent house',
  VILLA: 'Villa',
  PLOT: 'Plot',
  COMMERCIAL_SHOP: 'Shop / Showroom',
  OFFICE: 'Office space',
  WAREHOUSE: 'Warehouse',
  OTHER: 'Other',
};

export const LISTING_TYPE: Record<ListingType, string> = { SALE: 'For sale', RENT: 'For rent' };

export const PROPERTY_STATUS: Record<PropertyStatus, { label: string; tone: Tone }> = {
  AVAILABLE: { label: 'Available', tone: 'green' },
  ON_HOLD: { label: 'On hold', tone: 'amber' },
  BOOKED: { label: 'Booked', tone: 'violet' },
  SOLD: { label: 'Sold', tone: 'gray' },
  RENTED: { label: 'Rented', tone: 'gray' },
  INACTIVE: { label: 'Inactive', tone: 'gray' },
};

export const FURNISHING: Record<Furnishing, string> = {
  UNFURNISHED: 'Unfurnished',
  SEMI_FURNISHED: 'Semi-furnished',
  FULLY_FURNISHED: 'Fully furnished',
};

export const CUSTOMER_TYPE: Record<CustomerType, { label: string; tone: Tone }> = {
  BUYER: { label: 'Buyer', tone: 'blue' },
  SELLER: { label: 'Seller', tone: 'gold' },
  TENANT: { label: 'Tenant', tone: 'teal' },
  LANDLORD: { label: 'Landlord', tone: 'violet' },
  INVESTOR: { label: 'Investor', tone: 'green' },
};

export const LOST_REASONS = [
  'Budget mismatch',
  'Bought / rented elsewhere',
  'Location not suitable',
  'Not responding',
  'Plan postponed',
  'Wrong number / fake lead',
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
  CREATED: 'Lead created',
  NOTE: 'Note',
  CALL: 'Call',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Email',
  MEETING: 'Meeting',
  STATUS_CHANGED: 'Status changed',
  ASSIGNED: 'Assigned',
  FOLLOW_UP_SET: 'Follow-up',
  RE_ENQUIRY: 'Re-enquiry',
  CONVERTED: 'Converted to customer',
  UPDATED: 'Details updated',
};

export const PROPERTY_FEATURES = [
  'Lift',
  'Power backup',
  'Gym',
  'Swimming pool',
  'Club house',
  'Gated society',
  '24x7 security',
  'Park facing',
  'Covered parking',
  'Kids play area',
  'Vastu compliant',
  'Corner unit',
  'Metro nearby',
  'Modular kitchen',
];
