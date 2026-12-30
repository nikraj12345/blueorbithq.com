import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Every number is scoped to what the signed-in user is allowed to see. */
  @Get('summary')
  summary(@CurrentUser() actor: AuthUser) {
    return this.dashboard.summary(actor);
  }
}
