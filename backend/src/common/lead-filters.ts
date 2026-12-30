import { LeadSource, type Prisma } from '@prisma/client';

/** Meta Lead Ads only — use on Meta Ads screens, not the main Enquiries list. */
export const metaLeadWhere: Prisma.LeadWhereInput = {
  OR: [
    { source: { in: [LeadSource.META_FACEBOOK, LeadSource.META_INSTAGRAM, LeadSource.META_WHATSAPP] } },
    { metaLeadgenId: { not: null } },
  ],
};