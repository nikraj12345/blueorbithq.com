import { ForbiddenException } from '@nestjs/common';
import { AdManageService } from './ad-manage.service';
import { dateRange, istDate, leadCostFromMetaInsights, rowMetrics } from './ad-metrics';
import { hashContact } from './audience-hash';

describe('ad reporting', () => {
  it('counts a lead once and works out cost per lead', () => {
    const m = rowMetrics({
      spend: '1000',
      impressions: '2000',
      clicks: '40',
      actions: [
        { action_type: 'onsite_conversion.lead_grouped', value: '4' },
        { action_type: 'lead', value: '4' },
      ],
    });
    expect(m).toMatchObject({ leads: 4, costPerLead: 250, ctr: 2 });
    expect(rowMetrics(undefined)).toMatchObject({ spend: 0, costPerLead: null });
  });

  it('uses Meta cost_per_action_type before spend÷CRM leads', () => {
    const fromCpa = leadCostFromMetaInsights({
      spend: '1120.6',
      actions: [{ action_type: 'lead', value: '14' }],
      cost_per_action_type: [{ action_type: 'lead', value: '80.04' }],
    });
    expect(fromCpa).toEqual({ costPerLead: 80.04, metaLeads: 14 });

    const fallback = leadCostFromMetaInsights({
      spend: '1000',
      actions: [{ action_type: 'lead', value: '4' }],
    });
    expect(fallback).toEqual({ costPerLead: 250, metaLeads: 4 });
  });

  it('fills every day and uses the Indian calendar date', () => {
    expect(dateRange('2026-11-29', '2026-12-02')).toHaveLength(4);
    expect(istDate(0, new Date('2026-12-10T20:00:00Z'))).toBe('2026-12-11');
  });

  it('sends only hashes of contacts to Meta', () => {
    const row = hashContact('+91 99999 99999', ' A@B.com ')!;
    expect(row.every((v) => /^[0-9a-f]{64}$/.test(v))).toBe(true);
    expect(hashContact('9999999999', null)![0]).toBe(row[0]);
    expect(hashContact('12', 'nope')).toBeNull();
  });

  it('writes nothing to Meta while the switches are off', async () => {
    const graph = { post: jest.fn(), get: jest.fn() };
    const service = new AdManageService(
      graph as never,
      {} as never,
      {} as never,
      {} as never,
      { get: () => false } as never,
    );
    const actor = { id: '1' } as never;
    await expect(service.setStatus(actor, 'ad', '1', 'PAUSED', {} as never)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.setBudget(actor, 'campaign', '1', 500, {} as never)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.syncAudience(actor, 'all', {} as never)).rejects.toThrow(ForbiddenException);
    await expect(service.createLookalike(actor, 'all', 1, {} as never)).rejects.toThrow(ForbiddenException);
    expect(graph.post).not.toHaveBeenCalled();
  });
});
