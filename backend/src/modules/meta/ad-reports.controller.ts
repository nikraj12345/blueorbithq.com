import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { Equals, IsIn, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqMeta, type RequestMeta } from '../../common/http/request-meta';
import { AdManageService, type AudienceKind, type ObjectType } from './ad-manage.service';
import { AdReportsService, BREAKDOWNS, type BreakdownKey } from './ad-reports.service';
import { DailySummaryService } from './daily-summary.service';

class PeriodQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(180) days: number = 30;
  @IsOptional() @Matches(/^\d{5,30}$/) adId?: string;
}

class BreakdownQuery extends PeriodQuery {
  @IsIn(Object.keys(BREAKDOWNS)) by: BreakdownKey;
}

class StatusDto {
  @IsIn(['campaign', 'adset', 'ad']) type: ObjectType;
  @Matches(/^\d{5,30}$/) id: string;
  @IsIn(['ACTIVE', 'PAUSED']) status: 'ACTIVE' | 'PAUSED';
}

class BudgetDto {
  @IsIn(['campaign', 'adset']) type: 'campaign' | 'adset';
  @Matches(/^\d{5,30}$/) id: string;
  @IsNumber() @Min(100, { message: 'Daily budget must be at least ₹100' }) dailyBudget: number;
}

class AudienceDto {
  @IsIn(['all', 'won']) kind: AudienceKind;
  @Equals(true, { message: 'Confirm that these people agreed to this use of their details' })
  consentConfirmed: boolean;
}

class LookalikeDto extends AudienceDto {
  @IsInt() @Min(1) @Max(10) percent: number;
}

@ApiTags('Integrations: Meta reports')
@Roles(Role.ADMIN, Role.TEAM_LEAD)
@Controller('integrations/meta/reports')
export class AdReportsController {
  constructor(
    private readonly reports: AdReportsService,
    private readonly manage: AdManageService,
    private readonly summary: DailySummaryService,
  ) {}

  @Get('overview')
  overview(@Query() q: PeriodQuery) {
    return this.reports.overview(q.days);
  }

  @Get('daily')
  daily(@Query() q: PeriodQuery) {
    return this.reports.daily(q.days, q.adId);
  }

  @Get('breakdown')
  breakdown(@Query() q: BreakdownQuery) {
    return this.reports.breakdown(q.by, q.days, q.adId);
  }

  @Get('video')
  video(@Query() q: PeriodQuery) {
    return this.reports.video(q.days);
  }

  @Roles(Role.ADMIN)
  @Get('summary')
  preview() {
    return this.summary.build();
  }

  // Everything below changes something outside the CRM: Super Admin only.

  @Roles(Role.SUPER_ADMIN)
  @HttpCode(200)
  @Post('summary/send')
  sendSummary() {
    return this.summary.send();
  }

  @Roles(Role.SUPER_ADMIN)
  @Get('manage')
  state() {
    return this.manage.state();
  }

  @Roles(Role.SUPER_ADMIN)
  @HttpCode(204)
  @Post('manage/status')
  status(@CurrentUser() actor: AuthUser, @Body() dto: StatusDto, @ReqMeta() meta: RequestMeta) {
    return this.manage.setStatus(actor, dto.type, dto.id, dto.status, meta);
  }

  @Roles(Role.SUPER_ADMIN)
  @HttpCode(204)
  @Post('manage/budget')
  budget(@CurrentUser() actor: AuthUser, @Body() dto: BudgetDto, @ReqMeta() meta: RequestMeta) {
    return this.manage.setBudget(actor, dto.type, dto.id, dto.dailyBudget, meta);
  }

  @Roles(Role.SUPER_ADMIN)
  @HttpCode(200)
  @Post('audiences/sync')
  sync(@CurrentUser() actor: AuthUser, @Body() dto: AudienceDto, @ReqMeta() meta: RequestMeta) {
    return this.manage.syncAudience(actor, dto.kind, meta);
  }

  @Roles(Role.SUPER_ADMIN)
  @HttpCode(200)
  @Post('audiences/lookalike')
  lookalike(@CurrentUser() actor: AuthUser, @Body() dto: LookalikeDto, @ReqMeta() meta: RequestMeta) {
    return this.manage.createLookalike(actor, dto.kind, dto.percent, meta);
  }
}
