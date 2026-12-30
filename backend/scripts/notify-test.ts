/** `npm run notify:test`: sends a clearly marked test alert using the settings in .env. */
import 'dotenv/config';
import { validateEnv } from '../src/config/env';
import { type LeadAlert, sendEmail, sendWhatsApp } from '../src/modules/notifications/channels';

async function main() {
  const env = validateEnv(process.env);
  const alert: LeadAlert = {
    name: 'TEST - not a real lead',
    phone: '+910000000000',
    source: 'Test message',
    details: 'If you can read this, alerts work',
    assignedTo: 'Nobody',
    repeat: false,
    link: env.APP_URL,
  };
  let failed = false;
  const run = async (name: string, enabled: boolean, to: string[], send: () => Promise<void>) => {
    if (!enabled) return console.log(`- ${name}: off (set its flag to yes in .env)`);
    if (!to.length) return console.log(`✖ ${name}: no recipients set`);
    try {
      await send();
      console.log(`✔ ${name}: accepted for ${to.length} recipient(s)`);
    } catch (err) {
      failed = true;
      console.log(`✖ ${name}: ${(err as Error).message}`);
    }
  };

  await run('Email', env.NOTIFY_EMAIL_ENABLED, env.NOTIFY_EMAIL_TO, () =>
    sendEmail(
      { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: env.NOTIFY_FROM_NAME },
      env.NOTIFY_EMAIL_TO,
      alert,
    ),
  );
  await run('WhatsApp', env.NOTIFY_WHATSAPP_ENABLED, env.NOTIFY_WHATSAPP_TO, () =>
    sendWhatsApp(
      {
        token: env.WHATSAPP_ACCESS_TOKEN,
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        template: env.WHATSAPP_TEMPLATE_NAME,
        language: env.WHATSAPP_TEMPLATE_LANGUAGE,
        graphVersion: env.META_GRAPH_VERSION,
      },
      env.NOTIFY_WHATSAPP_TO,
      alert,
    ),
  );
  process.exitCode = failed ? 1 : 0;
}

void main();
