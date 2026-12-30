# Render: copy these commands exactly

Open **blueorbit-crm-api** → **Settings** → scroll to **Build & Deploy**.

## Start Command (runtime only)

```bash
node dist/main.js
```

**Delete** anything that includes `prisma migrate` or `prisma db seed` from Start Command.

## Pre-Deploy Command (once per deploy)

```bash
npx prisma migrate deploy && SEED_DEMO_DATA=true npx prisma db seed
```

If there is no Pre-Deploy field, use Start Command = `node dist/main.js` only, then run migrate/seed **once** in **Shell**:

```bash
npx prisma migrate deploy
SEED_DEMO_DATA=true npx prisma db seed
```

## Environment

- `DATABASE_URL` — pooled or direct
- `DIRECT_DATABASE_URL` — Neon **direct** (no `-pooler`)
- `PRISMA_MIGRATE_ADVISORY_LOCK_TIMEOUT` = `120000` (optional)

Save → **Manual Deploy** (one deploy at a time).