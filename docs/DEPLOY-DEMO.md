# Deploy demo (Neon + Render + Vercel)

HR/stakeholder demo with sample data (`DEMO_MODE=true`, demo seed on API start).

## Local demo env files

| File | Use |
|------|-----|
| `backend/.env.demo.example` | Copy to `backend/.env` — demo seed + banner + Meta/alerts off |
| `frontend/.env.demo.example` | Copy to `frontend/.env.local` — `API_URL` for the API |

```bash
cp backend/.env.demo.example backend/.env
cp frontend/.env.demo.example frontend/.env.local
docker compose up -d
cd backend && npm run db:deploy && npm run db:seed:demo && npm run dev
# new terminal: cd frontend && npm run dev
```

## 1. Neon — Postgres (free)

1. [console.neon.tech](https://console.neon.tech) → New project → name e.g. `blueorbit-crm-demo`.
2. In Neon → **Connection details**, copy:
   - **Pooled** → Render `DATABASE_URL` (app runtime)
   - **Direct** (no `-pooler` in host) → Render `DIRECT_DATABASE_URL` (migrations & seed)  
   Both need `?sslmode=require`.
3. Keep it for step 2.

## 2. Render — API (free)

1. [dashboard.render.com/blueprint](https://dashboard.render.com/blueprint) → **New Blueprint Instance**.
2. Connect GitHub repo `nikraj12345/blueorbithq.com` (branch `main`).
3. Render reads root `render.yaml`.
4. When asked for **DATABASE_URL**, paste the Neon string.
5. Leave **APP_URL** and **CORS_ORIGINS** empty for now (or use a placeholder); update after step 3.
6. Apply blueprint. Wait for deploy; note API URL, e.g. `https://blueorbit-crm-api.onrender.com`.

First start runs migrations + demo seed (`SEED_DEMO_DATA=true`). Check logs for errors.

**Demo logins:** see [README](../README.md#demo-logins-only-when-seed_demo_datatrue) (`admin@blueorbithq.com` / `Password@123`).

## 3. Vercel — Frontend (free)

1. [vercel.com/new](https://vercel.com/new) → Import `nikraj12345/blueorbithq.com`.
2. **Root Directory:** `frontend`.
3. **Environment variable:** `API_URL` = `https://blueorbit-crm-api.onrender.com` (your Render URL, no trailing slash).
4. Deploy. Note URL, e.g. `https://blueorbithq-com.vercel.app`.

## 4. Wire URLs back to Render

In Render → `blueorbit-crm-api` → **Environment**:

| Variable       | Value                          |
|----------------|--------------------------------|
| `APP_URL`      | `https://blueorbithq.com` (or your Vercel URL until DNS is wired) |
| `CORS_ORIGINS` | Same as `APP_URL`                |

Redeploy API (or wait for automatic restart).

## 5. Before the HR meeting

- Open the Vercel URL **2–3 minutes early** (free Render sleeps when idle).
- Confirm amber **Demo mode** banner at the top.
- Test login: `admin@blueorbithq.com` / `Password@123`.

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Login fails / 502 on first load | Wake API: visit `https://<api>/api/v1/health`, wait, retry |
| Empty leads | Render logs → seed errors; run shell: `SEED_DEMO_DATA=true npx prisma db seed` |
| Re-seed demo data | Render shell: `SEED_DEMO_DATA=true SEED_DEMO_RESET=true npx prisma db seed` |