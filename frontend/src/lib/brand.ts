/** Public brand — aligned with https://blueorbithq.com */
export const BRAND_SITE_URL = 'https://blueorbithq.com';
export const BRAND_LEGAL_NAME = 'BlueOrbit HQ';
export const BRAND_PRODUCT_NAME = 'BlueOrbit HQ CRM';
export const BRAND_TAGLINE = 'People. Performance. Growth.';
export const BRAND_ADDRESS =
  'alt.f Global Business Park, 7th Floor, Tower D, Gurugram, Haryana 122002';

/** Core service lines on the marketing site */
export const SERVICE_LINES = [
  'Business Consulting',
  'HR Consulting',
  'Recruitment',
  'Staffing Solutions',
] as const;

/** UI nouns (API routes unchanged — properties = mandates, customers = clients) */
export const CRM_NOUN = {
  mandate: 'Open mandate',
  mandates: 'Open mandates',
  client: 'Client',
  clients: 'Clients',
  placement: 'Placement',
  placements: 'Placements',
} as const;