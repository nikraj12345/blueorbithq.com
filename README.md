# BlueOrbit HQ CRM

Pipeline CRM for **[BlueOrbit HQ](https://blueorbithq.com)** — *People. Performance. Growth.*  
Leads come from **Meta Lead Ads**
(Facebook and Instagram Instant Forms), plus manual entries for walk-ins, calls and referrals.

This repository contains **Phase 1**: dashboard, leads (with the Meta integration),
properties and customers, plus the team hierarchy, authentication and audit log that every
later phase builds on. The PRD and architecture documents are in `../blueorbit-crm-docs/`.

```
blueorbit-crm/
├── backend/            NestJS 11 API · Prisma 6 · PostgreSQL 16      → http://localhost:4000
├── frontend/           Next.js 16 (App Router) · React 19 · Tailwind 4 → http://localhost:3100
├── docs/               DATABASE-MIGRATIONS.md
├── docker/             Postgres init (creates the shadow DB used by the migration drift check)
├── docker-compose.yml  Local Postgres on port 5440
└── .github/workflows/  CI: lint, typecheck, test, migration drift check, build
```

`backend/` and `frontend/` are separate npm projects, each with its own dependencies,
scripts, lint config and Dockerfile, so they can be developed, deployed and scaled
independently.

## Quick start

Requires Node 22+ and Docker.

```bash
# 1. Database
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env            # then set JWT_ACCESS_SECRET:  openssl rand -base64 48
npm install
npm run db:deploy               # create the tables from the migrations
npm run db:seed                 # super admin (+ demo team/data when SEED_DEMO_DATA=true)
# or: npm run db:seed:demo     # same with demo data; npm run db:seed:demo:reset to wipe & re-seed
npm run dev                     # http://localhost:4000 · API docs at /api/docs

# 3. Frontend (new terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                     # http://localhost:3100
```

The frontend proxies `/api/v1/*` to the backend, so the browser only talks to one origin
and the auth cookies stay first-party.

### Demo logins (only when `SEED_DEMO_DATA=true`)

Seeds **~43 team accounts** (super admin + admin, accounts, 5 team leads, 35 sales), **400 leads**, **120 properties**, **90 customers**, rich **chats**, Meta simulation rows, and sample AI insight reports. Set `DEMO_MODE=true` in `backend/.env` to show a banner in the UI.  
After upgrading seed size on Render, run once with `SEED_DEMO_RESET=true` then set it back to `false`.

| Role | Email | Password |
| --- | --- | --- |
| Super Admin | superadmin@blueorbithq.com | `ChangeMe@12345` (from `.env`) |
| Admin | admin@blueorbithq.com | `Password@123` |
| Team Lead | priya.tl@, vikram.tl@, anita.tl@blueorbithq.com | `Password@123` |
| Sales | aman@, neha@, rohit@, … (19 reps under the three leads) | `Password@123` |
| Accounts | accounts@blueorbithq.com | `Password@123` |

Re-seed demo rows: `npm run db:seed:demo:reset` (or `SEED_DEMO_RESET=true`).

## Roles and access

```
Super Admin ── full access, manages admins
   └── Admin ── manages team leads, sales and accounts; Meta settings; audit log
         ├── Team Lead ── own leads + their sales persons' leads; can assign within the team
         │     └── Sales Person ── only their own leads and customers
         └── Accounts ── customers and properties (read only, owner phone masked); no leads
```

| | Super Admin | Admin | Team Lead | Sales | Accounts |
| --- | :-: | :-: | :-: | :-: | :-: |
| Leads: see | All | All | Own + team | Own | — |
| Leads: create / update / log activity | ✓ | ✓ | ✓ | ✓ (own) | — |
| Leads: assign / bulk assign / export | ✓ | ✓ | Within team | — | — |
| Leads: delete | ✓ | ✓ | — | — | — |
| Customers | All | All | Own + team | Own | Read all |
| Properties: view | ✓ | ✓ | ✓ | ✓ | ✓ (owner phone masked) |
| Properties: create / edit | ✓ | ✓ | ✓ | ✓ (own) | — |
| Properties: publish / delete | ✓ | ✓ | — | — | — |
| Team: manage users | Everyone | TL, Sales, Accounts | View team | — | — |
| Meta Lead Ads settings, audit log | ✓ | ✓ | — | — | — |

The backend enforces every rule (`backend/src/common/access/access-policy.ts`). The frontend
only hides what a role can't use.

## Meta Lead Ads flow

1. Meta sends a webhook to `POST /api/v1/webhooks/meta`. The signature
   (`X-Hub-Signature-256`) is verified against the raw body.
2. The event is **stored first** in `meta_lead_events`, then processed: lead details are
   fetched from the Graph API, form answers are mapped to CRM fields, and the phone is
   normalised to E.164.
3. **Deduplication:** a phone number that is already a lead becomes a "re-enquiry" on that
   lead (and a lost lead is reopened) instead of a new lead.
4. **Round-robin:** the new lead goes to the active sales person in the rotation who has
   waited longest. Row locks make this safe under concurrency.
5. Failed events retry every minute with back-off. An hourly reconciliation job pulls
   leads from the Graph API so none are lost if a webhook is missed.

Outside production, **Meta Lead Ads → Send test lead** pushes a simulated lead through the
same pipeline. Setting up the real Meta app is covered in `ARCHITECTURE.md` (Meta integration).

## Scripts

| Backend (`cd backend`) | |
| --- | --- |
| `npm run dev` | API with hot reload |
| `npm run lint` · `typecheck` · `test` | Quality checks |
| `npm run build` · `start:prod` | Production build and run |
| `npm run db:migrate -- --name <change>` | **Create a migration after editing `schema.prisma`** |
| `npm run db:deploy` · `db:status` · `db:check` | Apply, inspect, drift check |
| `npm run db:seed` · `db:reset` · `db:studio` | Seed, reset local DB, browse data |

| Frontend (`cd frontend`) | |
| --- | --- |
| `npm run dev` | Dev server on port 3100 |
| `npm run lint` · `typecheck` · `build` | Quality checks and production build |

**Changing the database?** Read [docs/DATABASE-MIGRATIONS.md](docs/DATABASE-MIGRATIONS.md)
first. In short: edit `schema.prisma`, run `npm run db:migrate -- --name what_changed`,
review the SQL, and commit both together. Never edit a merged migration.

## Engineering notes

- **Layering (backend):** controller (HTTP, validation via DTOs) → service (business rules,
  access scoping, transactions, audit) → Prisma. Shared concerns live in `src/common`.
- **Security:** argon2id password hashes; httpOnly cookies (15-minute access JWT, rotating
  7-day refresh token with reuse detection); account lockout; CSRF guard
  (`x-ee-client` header); helmet; rate limiting; every mutation written to the audit log.
- **Data:** money stored as whole rupees, phones as E.164, times in UTC and shown in IST,
  soft deletes for business records.
- **Errors:** every API error has the shape `{ statusCode, code, message, details }`.
- **Frontend:** TanStack Query for server state, filters kept in the URL (shareable links),
  react-hook-form + zod for forms, Radix primitives for accessible dialogs and menus.
- **Background jobs** (Meta retries and reconciliation) run inside the API process in
  Phase 1. Move them to a separate worker when the API runs more than one instance
  (the row locks already make concurrent runs safe).
