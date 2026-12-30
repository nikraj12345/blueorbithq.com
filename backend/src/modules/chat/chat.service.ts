import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';

const PAGE = 40;
const PERSON = { select: { id: true, name: true, role: true, isActive: true } } as const;

/**
 * Internal chat. The only access rule is membership: you can read and write a conversation
 * you belong to, and nothing else (this includes Super Admin).
 */
@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everyone you can start a chat with. Deliberately no phone or email. */
  people(actor: AuthUser) {
    return this.prisma.user.findMany({
      where: { isActive: true, id: { not: actor.id } },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  async conversations(actor: AuthUser) {
    const [rows, unread] = await Promise.all([
      this.prisma.chatConversation.findMany({
        where: {
          members: { some: { userId: actor.id } },
          // An opened-but-unused direct chat stays invisible to the other person.
          OR: [{ isGroup: true }, { lastMessageAt: { not: null } }, { createdById: actor.id }],
        },
        include: {
          members: { include: { user: PERSON }, orderBy: { joinedAt: 'asc' } },
          messages: {
            take: 1,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            include: { sender: { select: { id: true, name: true } } },
          },
        },
      }),
      this.prisma.$queryRaw<{ id: string; count: number }[]>(Prisma.sql`
        SELECT m.conversation_id AS id, COUNT(*)::int AS count
        FROM chat_messages m
        JOIN chat_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ${actor.id}::uuid
        WHERE m.sender_id <> ${actor.id}::uuid
          AND m.created_at > cm.last_read_at
          AND m.created_at >= cm.joined_at
        GROUP BY m.conversation_id`),
    ]);
    const counts = new Map(unread.map((u) => [u.id, u.count]));

    return rows
      .map((c) => {
        const mine = c.members.find((m) => m.userId === actor.id)!;
        const other = c.members.find((m) => m.userId !== actor.id)?.user;
        const last = c.messages[0];
        return {
          id: c.id,
          isGroup: c.isGroup,
          name: c.isGroup ? (c.name ?? 'Group') : (other?.name ?? 'Unknown'),
          isAdmin: mine.isAdmin,
          members: c.members.map((m) => ({ ...m.user, isAdmin: m.isAdmin, lastReadAt: m.lastReadAt })),
          lastMessage:
            last && last.createdAt >= mine.joinedAt
              ? { id: last.id, body: last.body, createdAt: last.createdAt, sender: last.sender }
              : null,
          activityAt: c.lastMessageAt ?? c.createdAt,
          unread: counts.get(c.id) ?? 0,
        };
      })
      .sort((a, b) => b.activityAt.getTime() - a.activityAt.getTime());
  }

  async openDirect(actor: AuthUser, userId: string) {
    if (userId === actor.id) throw new BadRequestException('You cannot chat with yourself');
    await this.assertActive([userId]);
    const directKey = [actor.id, userId].sort().join(':');
    return this.prisma.chatConversation.upsert({
      where: { directKey },
      update: {},
      create: {
        directKey,
        createdById: actor.id,
        members: { create: [{ userId: actor.id }, { userId }] },
      },
      select: { id: true },
    });
  }

  async createGroup(actor: AuthUser, name: string, userIds: string[]) {
    const others = userIds.filter((id) => id !== actor.id);
    if (!others.length) throw new BadRequestException('Add at least one other person');
    await this.assertActive(others);
    return this.prisma.chatConversation.create({
      data: {
        isGroup: true,
        name,
        createdById: actor.id,
        members: { create: [{ userId: actor.id, isAdmin: true }, ...others.map((userId) => ({ userId }))] },
      },
      select: { id: true },
    });
  }

  async rename(actor: AuthUser, id: string, name: string) {
    await this.assertGroupAdmin(actor, id);
    await this.prisma.chatConversation.update({ where: { id }, data: { name } });
  }

  async addMembers(actor: AuthUser, id: string, userIds: string[]) {
    await this.assertGroupAdmin(actor, id);
    await this.assertActive(userIds);
    await this.prisma.chatMember.createMany({
      data: userIds.map((userId) => ({ conversationId: id, userId })),
      skipDuplicates: true,
    });
  }

  /** Admins can remove anyone; anyone can remove themselves (leave). */
  async removeMember(actor: AuthUser, id: string, userId: string) {
    if (userId === actor.id) {
      const member = await this.membership(actor, id);
      if (!member.conversation.isGroup) throw new BadRequestException('You cannot leave a direct chat');
    } else {
      await this.assertGroupAdmin(actor, id);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.chatMember.deleteMany({ where: { conversationId: id, userId } });
      const rest = await tx.chatMember.findMany({
        where: { conversationId: id },
        orderBy: { joinedAt: 'asc' },
      });
      if (!rest.length) await tx.chatConversation.delete({ where: { id } });
      else if (!rest.some((m) => m.isAdmin)) {
        await tx.chatMember.update({
          where: { conversationId_userId: { conversationId: id, userId: rest[0]!.userId } },
          data: { isAdmin: true },
        });
      }
    });
  }

  async messages(actor: AuthUser, id: string, before?: string) {
    const { joinedAt } = await this.membership(actor, id);
    if (before) {
      const known = await this.prisma.chatMessage.count({ where: { id: before, conversationId: id } });
      if (!known) throw new NotFoundException('Message not found');
    }
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId: id, createdAt: { gte: joinedAt } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      select: { id: true, body: true, createdAt: true, sender: { select: { id: true, name: true } } },
    });
    const items = rows.slice(0, PAGE);
    return {
      items: items.reverse(),
      nextCursor: rows.length > PAGE ? items[0]!.id : null,
    };
  }

  async send(actor: AuthUser, id: string, body: string) {
    const { conversation } = await this.membership(actor, id);
    if (!conversation.isGroup) {
      const active = await this.prisma.chatMember.count({
        where: { conversationId: id, userId: { not: actor.id }, user: { isActive: true } },
      });
      if (!active) throw new ForbiddenException('This person’s account is no longer active');
    }
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.chatMessage.create({
        data: { conversationId: id, senderId: actor.id, body },
        select: { id: true, body: true, createdAt: true, sender: { select: { id: true, name: true } } },
      });
      await tx.chatConversation.update({ where: { id }, data: { lastMessageAt: message.createdAt } });
      await tx.chatMember.update({
        where: { conversationId_userId: { conversationId: id, userId: actor.id } },
        data: { lastReadAt: message.createdAt },
      });
      return message;
    });
  }

  /** Marks everything up to the given message as read. Never moves backwards. */
  async markRead(actor: AuthUser, id: string, messageId: string) {
    await this.membership(actor, id);
    const message = await this.prisma.chatMessage.findFirst({
      where: { id: messageId, conversationId: id },
      select: { createdAt: true },
    });
    if (!message) throw new NotFoundException('Message not found');
    await this.prisma.chatMember.updateMany({
      where: { conversationId: id, userId: actor.id, lastReadAt: { lt: message.createdAt } },
      data: { lastReadAt: message.createdAt },
    });
  }

  private async membership(actor: AuthUser, conversationId: string) {
    const member = await this.prisma.chatMember.findUnique({
      where: { conversationId_userId: { conversationId, userId: actor.id } },
      include: { conversation: { select: { isGroup: true } } },
    });
    // 404, not 403: outsiders should not learn that a conversation exists.
    if (!member) throw new NotFoundException('Chat not found');
    return member;
  }

  private async assertGroupAdmin(actor: AuthUser, id: string) {
    const member = await this.membership(actor, id);
    if (!member.conversation.isGroup) throw new BadRequestException('This is not a group');
    if (!member.isAdmin) throw new ForbiddenException('Only a group admin can do this');
  }

  private async assertActive(userIds: string[]) {
    const found = await this.prisma.user.count({ where: { id: { in: userIds }, isActive: true } });
    if (found !== userIds.length) throw new BadRequestException('One of these people is not available');
  }
}
