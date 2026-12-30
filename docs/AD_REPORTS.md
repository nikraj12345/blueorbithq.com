# Ad reports, controls, audiences and daily summary

## Reports (work with `ads_read`)
Ad Reports > Daily trends, Breakdowns, Video, Compare. Figures come from Meta and refresh every minute.
Meta may revise recent days. The period is counted in India dates.

## Controls and audiences (need `ads_management`)
Both are **off** until you switch them on. Only a Super Admin can use them and every change is in the audit log.

1. Meta Business Settings > Users > System users > your system user > make sure the ad account is assigned
   with **Manage campaigns** access.
2. **Generate new token** with your current permissions **plus `ads_management`**.
3. Put it in `META_ACCESS_TOKEN` in `backend/.env`. Meta may require App Review / Advanced Access for
   `ads_management` if the app is used beyond your own business.
4. Set what you want:

```
META_MANAGEMENT_ENABLED=yes      # pause, resume, daily budget
META_MAX_DAILY_BUDGET=10000      # the CRM refuses anything higher
META_AUDIENCES_ENABLED=yes       # upload hashed contacts, create lookalikes
```
5. Restart the API.

For audiences, an admin of the ad account must also accept Meta's Custom Audience terms
(Meta's error message includes the link). Only phone and email of leads with recorded consent are sent,
SHA-256 hashed. Lookalikes need about 100 contacts and take their country from the ad set that uses them.
Uploading adds people; it does not remove someone deleted from the CRM later (remove them in Ads Manager).

## Daily summary
```
DAILY_SUMMARY_ENABLED=yes
DAILY_SUMMARY_HOUR=9            # India time
```
It uses the email / WhatsApp switches and recipient lists from [NOTIFICATIONS.md](NOTIFICATIONS.md).
The API must be running; if it starts after the hour, the summary is sent then.

For WhatsApp create a second **Utility** template named `daily_ad_summary`, language English:

```
Daily summary for {{1}}.
Ad spend: {{2}}
Leads: {{3}}
Cost per lead: {{4}}
Waiting for first call: {{5}}
Open the CRM for details.
```
