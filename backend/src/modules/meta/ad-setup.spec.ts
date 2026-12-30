import { mapAdSetup } from './ad-setup';

const value = (list: { label: string; value: string }[], label: string) =>
  list.find((r) => r.label === label)?.value;

describe('mapAdSetup', () => {
  const setup = mapAdSetup(
    {
      campaign: { objective: 'OUTCOME_LEADS', daily_budget: '200000' },
      adset: {
        targeting: {
          age_min: 25,
          age_max: 65,
          age_range: [28, 60],
          targeting_automation: { advantage_audience: 1 },
          geo_locations: { cities: [{ name: 'Noida', radius: 25, distance_unit: 'kilometer' }] },
          flexible_spec: [{ interests: [{ name: 'Property investing' }] }],
        },
      },
    },
    [],
    'INR',
    'Asia/Kolkata',
  );

  it('converts the budget from paise and says where it is set', () => {
    expect(value(setup.campaign, 'Budget')).toContain('₹2,000');
    expect(value(setup.adSet, 'Budget')).toBe('Set on the campaign');
  });

  it('separates the hard age limit from the Advantage+ suggestion', () => {
    expect(value(setup.audience, 'Age')).toBe('25+ (limit)');
    expect(value(setup.audience, 'Suggested age')).toBe('28 to 60');
    expect(value(setup.audience, 'Locations')).toBe('Noida + 25 km');
    expect(setup.interestGroups).toEqual([['Property investing']]);
  });

  it('reports phone OTP only as Meta states it', () => {
    const forms = mapAdSetup(
      {},
      [{ id: '1', phone_otp_verification_type: 'OTP_REQUIRED' }, { id: '2' }],
      'INR',
      'Asia/Kolkata',
    ).forms;
    expect(forms[0]!.otpRequired).toBe(true);
    expect(forms[1]!.otp).toContain('Not reported');
  });

  it('answers OTP from the form attached to the ad now, not an earlier one', () => {
    const result = mapAdSetup(
      { creative: { asset_feed_spec: { call_to_actions: [{ value: { lead_gen_form_id: 'new' } }] } } },
      [{ id: 'old' }, { id: 'new', phone_otp_verification_type: 'OTP_REQUIRED' }],
      'INR',
      'Asia/Kolkata',
    );
    expect(result.otpState).toBe('ENABLED');
    expect(result.forms.map((f) => [f.id, f.current])).toEqual([
      ['new', true],
      ['old', false],
    ]);
  });

  it('reports automatic placements when none are chosen', () => {
    expect(value(setup.placements, 'Placements')).toContain('Advantage+');
  });

});
