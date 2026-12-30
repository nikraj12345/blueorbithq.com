import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Roles } from '../../common/auth/decorators';
import { NotificationsService } from './notifications.service';

class SendLatestLeadsDto {
  @IsOptional() @IsInt() @Min(1) @Max(10) limit?: number;
}

@ApiTags('Notifications')
@Roles(Role.SUPER_ADMIN)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /**
   * Sends the newest leads (up to 10) as WhatsApp template messages to everyone in
   * `NOTIFY_WHATSAPP_TO`. Uses the same template as live new-lead alerts.
   */
  @Post('whatsapp/latest-leads')
  @HttpCode(200)
  sendLatestLeadsWhatsApp(@Body() body: SendLatestLeadsDto) {
    return this.notifications.sendLatestLeadsWhatsApp(body.limit ?? 10);
  }
}