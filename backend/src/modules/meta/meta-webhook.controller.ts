import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Logger,
  Post,
  Query,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { Public, SkipCsrf } from '../../common/auth/decorators';
import type { Env } from '../../config/env';
import { type LeadgenChange, MetaIngestService } from './meta-ingest.service';

interface WebhookBody {
  object?: string;
  entry?: { id?: string; time?: number; changes?: { field?: string; value?: LeadgenChange }[] }[];
}

/**
 * Endpoint registered in the Meta app: https://api.<domain>/api/v1/webhooks/meta
 * Subscribed field: Page -> leadgen.
 */
@ApiExcludeController()
@Public()
@SkipCsrf()
@SkipThrottle()
@Controller('webhooks/meta')
export class MetaWebhookController {
  private readonly logger = new Logger(MetaWebhookController.name);

  constructor(
    private readonly ingest: MetaIngestService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Verification handshake when the webhook is first configured in the Meta app. */
  @Get()
  @Header('Content-Type', 'text/plain')
  verify(@Query() q: Record<string, string>): string {
    const expected = this.config.get('META_VERIFY_TOKEN', { infer: true });
    if (expected && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === expected) {
      return q['hub.challenge'] ?? '';
    }
    throw new ForbiddenException('Verification failed');
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>): Promise<string> {
    this.assertSignature(req);
    const body = req.body as WebhookBody;

    let accepted = 0;
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== 'leadgen' || !change.value?.leadgen_id) continue;
        const value = { ...change.value, page_id: change.value.page_id ?? entry.id };
        const eventId = await this.ingest.recordEvent(
          value,
          'webhook',
          value as unknown as Prisma.InputJsonValue,
        );
        if (eventId) {
          accepted++;
          this.ingest.kick(eventId); // respond to Meta immediately; process in the background
        }
      }
    }
    if (accepted) this.logger.log(`Accepted ${accepted} Meta lead event(s)`);
    return 'EVENT_RECEIVED';
  }

  private assertSignature(req: RawBodyRequest<Request>): void {
    const secret = this.config.get('META_APP_SECRET', { infer: true });
    const header = req.headers['x-hub-signature-256'];
    if (!secret || typeof header !== 'string' || !header.startsWith('sha256=') || !req.rawBody) {
      throw new ForbiddenException('Invalid signature');
    }
    const expected = createHmac('sha256', secret).update(req.rawBody).digest('hex');
    const given = header.slice(7);
    if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
      throw new ForbiddenException('Invalid signature');
    }
  }
}
