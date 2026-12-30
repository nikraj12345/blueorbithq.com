/** Message building and delivery for new-lead alerts. Plain functions: also used by `npm run notify:test`. */
import nodemailer from 'nodemailer';

export interface LeadAlert {
  name: string;
  phone: string;
  source: string;
  details: string;
  assignedTo: string;
  repeat: boolean;
  link: string;
}

export interface EmailSettings {
  user: string;
  appPassword: string;
  fromName: string;
}

export interface WhatsAppSettings {
  token: string;
  phoneNumberId: string;
  template: string;
  language: string;
  graphVersion: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const rows = (a: LeadAlert): [string, string][] => [
  ['Name', a.name],
  ['Phone', a.phone],
  ['Source', a.source],
  ['Details', a.details],
  ['Assigned to', a.assignedTo],
];

export function buildEmail(a: LeadAlert) {
  const title = a.repeat ? 'Returning enquiry' : 'New lead';
  return {
    subject: `${title}: ${a.name} (${a.source})`.replace(/\s+/g, ' '),
    text: `${title}\n\n${rows(a)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n')}\n\nOpen in CRM: ${a.link}`,
    html: `<h2 style="color:#0a1128">${title}</h2><table cellpadding="6">${rows(a)
      .map(([k, v]) => `<tr><td style="color:#64748b">${k}</td><td><b>${escapeHtml(v)}</b></td></tr>`)
      .join('')}</table><p><a href="${escapeHtml(a.link)}">Open in CRM</a></p>`,
  };
}

export interface Mail {
  subject: string;
  text: string;
  html: string;
}

export const sendEmail = (settings: EmailSettings, to: string[], alert: LeadAlert) =>
  sendMail(settings, to, buildEmail(alert));

export async function sendMail(settings: EmailSettings, to: string[], mail: Mail): Promise<void> {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    // Google shows app passwords in groups of four; the spaces are not part of it.
    auth: { user: settings.user, pass: settings.appPassword.replace(/\s/g, '') },
    connectionTimeout: 15_000,
    socketTimeout: 20_000,
  });
  // One message per person, so staff addresses are not shown to each other.
  for (const recipient of to) {
    await transport.sendMail({
      from: { name: settings.fromName, address: settings.user },
      to: recipient,
      ...mail,
    });
  }
}

/** WhatsApp template variables may not be empty or contain new lines, tabs or long runs of spaces. */
export const templateParam = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 300) || '-';

/** A template message whose body variables are `values`, in order. */
export function templateMessage(template: string, language: string, to: string, values: string[]) {
  return {
    messaging_product: 'whatsapp',
    to: to.replace(/\D/g, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: language },
      components: [
        { type: 'body', parameters: values.map((v) => ({ type: 'text', text: templateParam(v) })) },
      ],
    },
  };
}

export const buildTemplateMessage = (settings: WhatsAppSettings, to: string, a: LeadAlert) =>
  templateMessage(
    settings.template,
    settings.language,
    to,
    rows(a).map(([, v]) => v),
  );

export const sendWhatsApp = (settings: WhatsAppSettings, to: string[], alert: LeadAlert) =>
  sendTemplate(
    settings,
    to,
    rows(alert).map(([, v]) => v),
  );

/** Sends to every number; throws afterwards if any failed, naming Meta's reason. */
export async function sendTemplate(
  settings: WhatsAppSettings,
  to: string[],
  values: string[],
): Promise<void> {
  const failures: string[] = [];
  for (const number of to) {
    const res = await fetch(
      `https://graph.facebook.com/${settings.graphVersion}/${settings.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(templateMessage(settings.template, settings.language, number, values)),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
      failures.push(`…${number.slice(-4)}: ${body.error?.message ?? `HTTP ${res.status}`}`);
    }
  }
  if (failures.length) throw new Error(failures.join('; '));
}
