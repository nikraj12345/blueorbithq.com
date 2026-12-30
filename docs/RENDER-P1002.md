# Fix Render deploy error P1002 (advisory lock)

Logs show:

```text
Timed out trying to acquire a postgres advisory lock ... Timeout: 10000ms
```

and **still** running:

```text
npx prisma migrate deploy && SEED_DEMO_DATA=true npx prisma db seed && node dist/main.js
```

That old **Start Command** runs migrate on **every restart**. Two instances at once fight for the lock → P1002.

## Fix (Render dashboard — required once)

Open **blueorbit-crm-api** → **Settings**:

| Field | Set to |
|--------|--------|
| **Start Command** | `node dist/main.js` |
| **Pre-Deploy Command** | `npx prisma migrate deploy && SEED_DEMO_DATA=true npx prisma db seed` |

Save → **Manual Deploy** (only one deploy; wait until Live).

## Neon env vars

| Variable | Neon connection |
|----------|------------------|
| `DATABASE_URL` | **Pooled** (or direct for demo) |
| `DIRECT_DATABASE_URL` | **Direct** (hostname **without** `-pooler`) |

Demo shortcut: set **both** to the same **Direct** URL.

Optional: `PRISMA_MIGRATE_ADVISORY_LOCK_TIMEOUT` = `120000` (already in `render.yaml` for new blueprints).

## Verify

1. **Logs** on deploy: pre-deploy runs migrate/seed; start logs only `Nest application successfully started`.
2. `https://blueorbit-crm-api.onrender.com/api/v1/health` → `"status":"ok"`.

Blueprint sync does **not** always change Start Command on an existing service — set it manually as above.