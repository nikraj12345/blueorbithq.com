# Render: commands (no Shell / no Pre-Deploy)

Use this when **Pre-Deploy** cannot be edited and **Shell** is unavailable (typical on **free** tier).

## Build Command (includes migrate + seed — once per deploy)

```bash
npm ci --include=dev && npx prisma generate && npm run build && npx prisma migrate deploy && SEED_DEMO_DATA=true npx prisma db seed
```

## Start Command (runtime only — no Prisma)

```bash
node dist/main.js
```

**Do not** put `prisma migrate` in Start Command (causes P1002 on restart).

## Environment

- `DATABASE_URL` — Neon pooled or direct
- `DIRECT_DATABASE_URL` — Neon **direct** (required for migrations)
- `PRISMA_MIGRATE_ADVISORY_LOCK_TIMEOUT` = `120000` (optional)

## If P1002 during build

Neon → **SQL Editor**:

```sql
SELECT pg_advisory_unlock_all();
```

Redeploy once (only one deploy at a time).

## Paid tier with Pre-Deploy available

Prefer:

- **Pre-Deploy:** `npx prisma migrate deploy && SEED_DEMO_DATA=true npx prisma db seed`
- **Build:** `npm ci --include=dev && npx prisma generate && npm run build`
- **Start:** `node dist/main.js`