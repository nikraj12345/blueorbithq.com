import { LeadSource, type Prisma } from '@prisma/client';

/** Leads ingested from Meta Lead Ads (Facebook, Instagram, Click-to-WhatsApp). */
export const metaLeadWhere: Prisma.LeadWhereInput = {
  OR: [
    { source: { in: [LeadSource.META_FACEBOOK, LeadSource.META_INSTAGRAM, LeadSource.META_WHATSAPP] } },
    { metaLeadgenId: { not: null } },
  ],
};