import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Roles } from '../../common/auth/decorators';
import { Type } from 'class-transformer';
import { decodeOutboundAttachments } from './mail-attachment.util';
import { parseMailFolder } from './mail-folder.util';
import { ComposeDto, ReplyDto } from './mail.dto';
import { MAIL_PAGE_SIZE_DEFAULT, MAIL_PAGE_SIZE_MAX } from './mail-imap.service';
import { MailService } from './mail.service';

class MailListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAIL_PAGE_SIZE_MAX)
  pageSize = MAIL_PAGE_SIZE_DEFAULT;

  @IsOptional()
  @IsString()
  @IsIn(['INBOX', 'SENT', 'SPAM'])
  folder?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

@ApiTags('Mail')
@Roles(Role.SUPER_ADMIN)
@Controller('mail')
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get('accounts')
  listAccounts() {
    return this.mail.listAccounts();
  }

  @Get('accounts/:email/messages')
  listMessages(@Param('email') email: string, @Query() query: MailListQuery) {
    return this.mail.listMessages(
      decodeURIComponent(email),
      parseMailFolder(query.folder),
      query.page ?? 1,
      query.pageSize ?? MAIL_PAGE_SIZE_DEFAULT,
      query.q,
    );
  }

  @Get('accounts/:email/messages/:uid')
  getMessage(
    @Param('email') email: string,
    @Param('uid', ParseIntPipe) uid: number,
    @Query('folder') folderQuery: string | undefined,
  ) {
    return this.mail.getMessage(decodeURIComponent(email), uid, parseMailFolder(folderQuery));
  }

  @Delete('accounts/:email/messages/:uid')
  @HttpCode(200)
  deleteMessage(
    @Param('email') email: string,
    @Param('uid', ParseIntPipe) uid: number,
    @Query('folder') folderQuery: string | undefined,
  ) {
    return this.mail.deleteMessage(
      decodeURIComponent(email),
      parseMailFolder(folderQuery),
      uid,
    );
  }

  @Post('accounts/:email/messages/:uid/reply')
  @HttpCode(200)
  reply(
    @Param('email') email: string,
    @Param('uid', ParseIntPipe) uid: number,
    @Body() body: ReplyDto,
  ) {
    const attachments = decodeOutboundAttachments(body.attachments);
    return this.mail.reply(
      decodeURIComponent(email),
      uid,
      body.body ?? '',
      attachments,
    );
  }

  @Post('accounts/:email/compose')
  @HttpCode(200)
  compose(@Param('email') email: string, @Body() body: ComposeDto) {
    const attachments = decodeOutboundAttachments(body.attachments);
    return this.mail.compose(
      decodeURIComponent(email),
      body.to,
      body.subject,
      body.body ?? '',
      attachments,
    );
  }

  @Get('accounts/:email/messages/:uid/attachments/:index')
  async downloadAttachment(
    @Param('email') email: string,
    @Param('uid', ParseIntPipe) uid: number,
    @Param('index', ParseIntPipe) index: number,
    @Query('folder') folderQuery: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.mail.getAttachment(
      decodeURIComponent(email),
      parseMailFolder(folderQuery),
      uid,
      index,
    );
    const safe = file.filename.replace(/[\r\n"]/g, '_').trim() || 'download';
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    );
    res.send(file.content);
  }
}