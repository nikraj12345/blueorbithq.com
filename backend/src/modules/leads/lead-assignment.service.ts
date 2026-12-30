import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/**
 * Round-robin assignment of incoming (Meta) leads across active sales persons who are
 * in the rotation (users.receives_meta_leads). Row locking makes it safe when several
 * leads arrive at the same moment or several API instances run.
 */
@Injectable()
export class LeadAssignmentService {
  async pickNextOwner(tx: Prisma.TransactionClient): Promise<{ id: string; name: string } | null> {
    const rows = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT id, name FROM users
      WHERE is_active = true AND receives_meta_leads = true AND role = 'SALES'
      ORDER BY last_lead_assigned_at ASC NULLS FIRST, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED`;
    const next = rows[0];
    if (!next) return null;
    await tx.user.update({ where: { id: next.id }, data: { lastLeadAssignedAt: new Date() } });
    return next;
  }
}
