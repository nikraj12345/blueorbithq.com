import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { AdManageService } from './ad-manage.service';
import { AdReportsController } from './ad-reports.controller';
import { AdReportsService } from './ad-reports.service';
import { DailySummaryService } from './daily-summary.service';
import { AiInsightsController } from './ai-insights.controller';
import { AiInsightsService } from './ai-insights.service';
import { MetaAdminController } from './meta-admin.controller';
import { MetaGraphClient } from './meta-graph.client';
import { MetaIngestService } from './meta-ingest.service';
import { MetaWebhookController } from './meta-webhook.controller';

@Module({
  imports: [LeadsModule],
  controllers: [MetaWebhookController, MetaAdminController, AiInsightsController, AdReportsController],
  providers: [
    MetaIngestService,
    MetaGraphClient,
    AiInsightsService,
    AdReportsService,
    AdManageService,
    DailySummaryService,
  ],
})
export class MetaModule {}
