import { Module } from '@nestjs/common';
import { MailController } from './mail.controller';
import { MailImapService } from './mail-imap.service';
import { MailService } from './mail.service';

@Module({
  controllers: [MailController],
  providers: [MailService, MailImapService],
})
export class MailModule {}