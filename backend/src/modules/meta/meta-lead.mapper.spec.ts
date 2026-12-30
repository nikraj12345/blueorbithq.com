import { LeadSource } from '@prisma/client';
import { mapMetaLead } from './meta-lead.mapper';

describe('mapMetaLead', () => {
  const base = {
    id: '1234567890',
    created_time: '2026-12-10T10:00:00+0000',
    campaign_name: 'Sector 150 – 3BHK Launch',
    ad_name: 'Walkthrough Reel',
    form_id: 'f1',
    form_name: 'Sector 150 Enquiry',
    platform: 'ig',
  };

  it('maps standard Instant Form fields and attribution', () => {
    const m = mapMetaLead({
      ...base,
      field_data: [
        { name: 'full_name', values: ['Rahul Sharma'] },
        { name: 'phone_number', values: ['+91 98765 43210'] },
        { name: 'email', values: ['Rahul@Example.com'] },
        { name: 'city', values: ['Noida'] },
      ],
    });
    expect(m.name).toBe('Rahul Sharma');
    expect(m.phone).toBe('+919876543210');
    expect(m.email).toBe('rahul@example.com');
    expect(m.city).toBe('Noida');
    expect(m.source).toBe(LeadSource.META_INSTAGRAM);
    expect(m.attribution).toMatchObject({
      metaLeadgenId: '1234567890',
      metaCampaignName: 'Sector 150 – 3BHK Launch',
      metaAdName: 'Walkthrough Reel',
      metaFormName: 'Sector 150 Enquiry',
      metaPlatform: 'ig',
    });
  });

  it('matches custom questions by keyword and keeps unknown answers', () => {
    const m = mapMetaLead({
      ...base,
      platform: 'fb',
      field_data: [
        { name: 'first_name', values: ['Anjali'] },
        { name: 'last_name', values: ['Verma'] },
        { name: 'phone_number', values: ['9876543210'] },
        { name: 'What is your budget?', values: ['₹80L - 1Cr'] },
        { name: 'Which BHK are you looking for?', values: ['3 BHK'] },
        { name: 'Preferred location', values: ['Sector 150'] },
        { name: 'When do you plan to buy?', values: ['Within 3 months'] },
      ],
    });
    expect(m.name).toBe('Anjali Verma');
    expect(m.source).toBe(LeadSource.META_FACEBOOK);
    expect(m.budgetText).toBe('₹80L - 1Cr');
    expect(m.configuration).toBe('3 BHK');
    expect(m.location).toBe('Sector 150');
    expect(m.extraAnswers).toEqual({ 'When Do You Plan To Buy': 'Within 3 months' });
  });

  it('flags an invalid phone instead of dropping the lead', () => {
    const m = mapMetaLead({ ...base, field_data: [{ name: 'phone_number', values: ['123'] }] });
    expect(m.phone).toBeNull();
    expect(m.rawPhone).toBe('123');
    expect(m.name).toBe('Meta lead');
  });
});
