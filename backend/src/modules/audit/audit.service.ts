import { Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Write an audit entry. Pass `tx` to make it part of the same transaction as the change. */
  async log(entry: AuditEntry, tx?: Db): Promise<void> {
    const db = tx ?? this.prisma;
    try {
      await db.auditLog.create({
        data: {
          actorId: entry.actorId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          changes: entry.changes,
          ipAddress: entry.ipAddress ?? null,
        },
      });
    } catch (err) {
      if (tx) throw err; // inside a transaction the caller must know
      this.logger.error(
        `Failed to write audit log ${entry.action}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }
}

/** Shallow diff of two plain objects: only changed keys, as { key: { from, to } }. */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    const a = before[key];
    const b = after[key];
    if (b === undefined) continue; // not part of this change
    const same =
      a instanceof Date && b instanceof Date
        ? a.getTime() === b.getTime()
        : JSON.stringify(a) === JSON.stringify(b);
    if (!same) out[key] = { from: a ?? null, to: b ?? null };
  }
  return out;
}
