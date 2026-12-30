import { buildEmail, buildTemplateMessage, type LeadAlert } from './channels';
import { NotificationsService } from './notifications.service';

const alert: LeadAlert = {
  name: '<b>Asha</b>\nKumar',
  phone: '+919999999999',
  source: 'Facebook ad',
  details: '100 sq. yard',
  assignedTo: 'Nobody yet',
  repeat: false,
  link: 'http://localhost:3100/leads/1',
};

describe('lead alerts', () => {
  it('keeps form input from injecting HTML or breaking the subject', () => {
    const mail = buildEmail(alert);
    expect(mail.html).not.toContain('<b>Asha</b>');
    expect(mail.subject).not.toContain('\n');
  });

  it('builds WhatsApp variables without new lines, in the template order', () => {
    const body = buildTemplateMessage(
      { token: 't', phoneNumberId: '1', template: 'new_lead_alert', language: 'en', graphVersion: 'v27.0' },
      '+91 99999-99999',
      alert,
    );
    expect(body.to).toBe('919999999999');
    const values = body.template.components[0]!.parameters.map((p) => p.text);
    expect(values).toHaveLength(5);
    expect(values[0]).toBe('<b>Asha</b> Kumar');
  });

  it('sends nothing for old imported leads or when both channels are off', async () => {
    const findUnique = jest.fn();
    const make = (enabled: boolean) =>
      new NotificationsService(
        { lead: { findUnique } } as never,
        {
          get: (k: string) =>
            ({
              NOTIFY_EMAIL_ENABLED: enabled,
              NOTIFY_WHATSAPP_ENABLED: false,
              NOTIFY_MAX_LEAD_AGE_MINUTES: 60,
            })[k],
        } as never,
      );
    await make(false).deliver('1', new Date(), false);
    await make(true).deliver('1', new Date(Date.now() - 3 * 3_600_000), false);
    expect(findUnique).not.toHaveBeenCalled();
  });
});
