import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import {
  CreateGroupDto,
  DirectChatDto,
  MembersDto,
  MessagesQuery,
  ReadDto,
  RenameGroupDto,
  SendMessageDto,
} from './chat.dto';
import { ChatService } from './chat.service';

/**
 * Open to every signed-in role; membership is checked in the service.
 * Reads are polled every few seconds, so they are exempt from the per-IP rate limit
 * (a whole office usually shares one IP).
 */
@ApiTags('Chat')
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('people')
  people(@CurrentUser() actor: AuthUser) {
    return this.chat.people(actor);
  }

  @SkipThrottle()
  @Get('conversations')
  conversations(@CurrentUser() actor: AuthUser) {
    return this.chat.conversations(actor);
  }

  @HttpCode(200)
  @Post('direct')
  direct(@CurrentUser() actor: AuthUser, @Body() dto: DirectChatDto) {
    return this.chat.openDirect(actor, dto.userId);
  }

  @Post('groups')
  createGroup(@CurrentUser() actor: AuthUser, @Body() dto: CreateGroupDto) {
    return this.chat.createGroup(actor, dto.name, dto.userIds);
  }

  @HttpCode(204)
  @Patch('conversations/:id')
  rename(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameGroupDto,
  ) {
    return this.chat.rename(actor, id, dto.name);
  }

  @HttpCode(204)
  @Post('conversations/:id/members')
  addMembers(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MembersDto,
  ) {
    return this.chat.addMembers(actor, id, dto.userIds);
  }

  @HttpCode(204)
  @Delete('conversations/:id/members/:userId')
  removeMember(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.chat.removeMember(actor, id, userId);
  }

  @SkipThrottle()
  @Get('conversations/:id/messages')
  messages(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: MessagesQuery,
  ) {
    return this.chat.messages(actor, id, q.before);
  }

  @Post('conversations/:id/messages')
  send(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendMessageDto) {
    return this.chat.send(actor, id, dto.body);
  }

  @HttpCode(204)
  @Post('conversations/:id/read')
  read(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReadDto) {
    return this.chat.markRead(actor, id, dto.messageId);
  }
}
