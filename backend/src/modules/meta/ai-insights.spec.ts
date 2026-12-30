import { summariseAnswers } from './ai-insights.service';

describe('summariseAnswers', () => {
  it('never passes personal or free-text answers to the model', () => {
    const out = summariseAnswers([
      {
        full_name: 'Test Person',
        phone_number: '+919999999999',
        whatsapp_number: '+918888888888',
        email: 'a@b.com',
        what_is_your_location: 'My street',
        what_is_your_budget: '1-3_cr.',
        other: 'call me on 9999999999',
      },
      { what_is_your_budget: '1-3_cr.' },
    ]);
    expect(out).toEqual({ what_is_your_budget: { '1-3_cr.': 2 } });
  });
});
