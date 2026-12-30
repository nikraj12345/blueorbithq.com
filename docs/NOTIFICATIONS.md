# New-lead alerts: Gmail and WhatsApp

An alert goes out when a lead arrives (Meta ad or added by hand), and when an existing
lead enquires again. All settings are in `backend/.env`. **Restart the API after editing it.**

Who receives it:

| Who | Email | WhatsApp |
|---|---|---|
| Everyone in `NOTIFY_EMAIL_TO` / `NOTIFY_WHATSAPP_TO` | yes | yes |
| Assigned sales rep and their team lead (`NOTIFY_OWNER_AND_TEAM_LEAD=yes`) | their login email | the phone number on their profile |

Enquiries older than `NOTIFY_MAX_LEAD_AGE_MINUTES` send nothing, so imports do not flood you.

## 1. Email (Gmail SMTP)

1. Pick the Gmail or Google Workspace account that will send the alerts.
2. Turn on 2-Step Verification: <https://myaccount.google.com/security>.
3. Create an App Password: <https://myaccount.google.com/apppasswords>. Copy the 16 characters.
4. In `backend/.env`:

```
NOTIFY_EMAIL_ENABLED=yes
GMAIL_USER=alerts@yourcompany.com
GMAIL_APP_PASSWORD=abcd efgh ijkl mnop
NOTIFY_EMAIL_TO=you@yourcompany.com,sales@yourcompany.com
```

If the App Passwords page is unavailable, 2-Step Verification is off or your Workspace admin
has blocked app passwords. Gmail limits daily sending (about 500 a day on free accounts).

## 2. WhatsApp (Meta WhatsApp Cloud API)

WhatsApp only lets a business start a chat with an **approved template**.

1. Go to <https://developers.facebook.com/apps>, open your app and add the **WhatsApp** product.
2. Under WhatsApp > API Setup, copy the **Phone number ID** (not the phone number).
   Meta gives a free test number that can message a few numbers you verify on that screen.
   For real use, add your own business number. A number already used in the WhatsApp app
   usually cannot be used here at the same time, so a spare SIM is simplest.
3. In WhatsApp Manager > Message templates, create:
   - Name: `new_lead_alert`
   - Category: **Utility**
   - Language: English (code `en`)
   - Body, exactly with these five variables in this order:

```
New lead alert.
Name: {{1}}
Phone: {{2}}
Source: {{3}}
Details: {{4}}
Assigned to: {{5}}
Please call them soon.
```

   Give sample values when asked, submit, and wait for **Approved**.
4. Create a permanent token: Business Settings > Users > System users > your system user >
   Assign assets (the app and the WhatsApp account) > Generate token with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
   (The token on the API Setup screen expires after about a day.)
5. For your own number, add a payment method in WhatsApp Manager. Meta charges per template message.
6. In `backend/.env`:

```
NOTIFY_WHATSAPP_ENABLED=yes
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_TEMPLATE_NAME=new_lead_alert
WHATSAPP_TEMPLATE_LANGUAGE=en
NOTIFY_WHATSAPP_TO=919812345678,919898989898
```

## 3. Test

```
cd backend
npm run notify:test
```

It sends a message marked TEST to the numbers and addresses in the `_TO` lists.
"Accepted" means Gmail or Meta took the message; check the inbox and phone to confirm arrival.
Real alerts are logged by the API as `Email alert sent` / `WhatsApp alert sent`, or with the reason they failed.
A failed alert is not retried; the lead itself is always saved.

## Common errors

| Message | Fix |
|---|---|
| `535 Username and Password not accepted` | Use an App Password, and check `GMAIL_USER`. |
| `Template name does not exist in the translation` (132001) | Name or language code differs from the approved template. |
| `Number of parameters does not match` (132000) | The template body needs exactly the five variables above. |
| `Recipient phone number not in allowed list` (131030) | With the test number, verify the recipient first. |
| `(#200)` / `(#10)` permissions | The token lacks the WhatsApp permissions or the account is not assigned to the system user. |
