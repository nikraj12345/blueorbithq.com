import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/auth/decorators';
import { AiInsightsService } from './ai-insights.service';

@ApiTags('Integrations: Meta')
@Roles(Role.ADMIN)
@Controller('integrations/meta/ai-insights')
export class AiInsightsController {
  constructor(private readonly insights: AiInsightsService) {}

  @Get()
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  overview() {
    return this.insights.overview();
  }

  /** Starts a run now. Ads analysed within the interval are still skipped. */
  @Post('run')
  @HttpCode(202)
  run() {
    void this.insights.run();
    return { started: this.insights.isConfigured };
  }

  @Get('ad/:adId')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  forAd(@Param('adId') adId: string) {
    return this.insights.forAd(adId);
  }

  @Post('ad/:adId/run')
  @HttpCode(202)
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  runForAd(
    @Param('adId') adId: string,
    @Query('adName') adName: string,
    @Query('force') force?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.insights.runForAd(adId, adName || adId, {
      force: force === 'true' || force === '1',
      from,
      to,
    });
  }
}
