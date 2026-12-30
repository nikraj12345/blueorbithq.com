# Database migrations

The database schema is owned by **Prisma Migrate**. `backend/prisma/schema.prisma` is the
source of truth, and every change to it ships as a versioned SQL file in
`backend/prisma/migrations/`, committed to git and applied in the same order in every
environment.

```
backend/prisma/
├── schema.prisma                     ← you edit this
├── migrations/
│   ├── migration_lock.toml           ← provider lock (do not edit)
│   └── 20261210122737_init_core_schema/
│       └── migration.sql             ← generated, reviewed, committed, never edited after merge
└── seed.ts                           ← idempotent seed (super admin + optional demo data)
```

All commands run from `backend/`.

## Everyday workflow: changing the schema

1. **Edit `prisma/schema.prisma`.**
2. **Generate the migration** with a name that says what changed:

   ```bash
   npm run db:migrate -- --name add_site_visits
   ```

   This diffs your schema against the migration history, writes
   `prisma/migrations/<timestamp>_add_site_visits/migration.sql`, applies it to your local
   database, and regenerates the Prisma client.

3. **Read the generated SQL.** Look for `DROP`, `ALTER COLUMN ... TYPE`, `SET NOT NULL`, and
   new unique indexes: any of these can lose data or fail on a populated table (see the rules
   below).
4. **Commit the schema change and the migration folder together** in the same PR.
5. CI runs `npm run db:check`. It fails if `schema.prisma` has changes without a migration.

## Commands

| Command | What it does | Where |
| --- | --- | --- |
| `npm run db:migrate -- --name <name>` | Create a migration from schema changes and apply it | Local only |
| `npm run db:migrate:create -- --name <name>` | Create the migration file **without applying it**, so you can edit it (data migrations) | Local only |
| `npm run db:deploy` | Apply pending migrations. Never creates or resets anything | CI, staging, production |
| `npm run db:status` | Show applied and pending migrations | Anywhere |
| `npm run db:check` | Drift check: exit 0 = in sync, 2 = schema has unmigrated changes | CI, pre-PR |
| `npm run db:reset` | Drop the local DB, re-apply all migrations, run the seed | Local only |
| `npm run db:seed` | Run `prisma/seed.ts` (safe to re-run) | Local, first deploy |
| `npm run db:validate` / `db:format` | Validate and format `schema.prisma` | Anywhere |
| `npm run db:studio` | Browse data in Prisma Studio | Local only |

`db:check` diffs the migration history against `schema.prisma` using the shadow database
`earthempire_crm_shadow`. Docker compose creates it, and `SHADOW_DATABASE_URL` points to it.

## Rules

1. **Never edit or delete a migration that has been merged.** Other databases have already
   applied it, and Prisma checksums every file. To fix a mistake, write a new migration.
2. **Never run `migrate dev` or `db:reset` against staging or production.** Those
   environments only ever run `npm run db:deploy`.
3. **One logical change per migration**, named in snake_case after what it does:
   `add_bookings`, `lead_add_budget_currency`, `backfill_customer_owner`.
4. **Schema and migration go in the same PR.** CI rejects a schema change that has no migration.
5. **Resolve migration conflicts by regenerating.** If two branches both add migrations,
   rebase, delete *your* unmerged migration folder, and run `db:migrate` again so your
   migration sorts after the merged one.

## Changes that need care (expand → migrate → contract)

The app runs continuously, so a migration must work with **both the old and the new
code** while a deploy is in progress. Split risky changes across releases:

| Change | Safe way |
| --- | --- |
| Rename a column | Release 1: add the new column, write to both, backfill. Release 2: read the new column. Release 3: drop the old one. (Prisma generates a rename as `DROP` + `ADD`, which loses data.) |
| Add a required column to a table with rows | Add it with a `@default(...)`, or add it nullable, backfill, then make it required in a later migration. |
| Change a column type | Add a new column, backfill, switch the code, drop the old column later. |
| Add a unique index | Clean the duplicates first in a data migration, then add the index. |
| Drop a column or table | First ship code that no longer uses it, then drop it in the next release. |
| Add a value to an enum | Safe. **Removing** an enum value needs the data migrated off it first. |
| Large index on a big table | Use `--create-only` and change it to `CREATE INDEX CONCURRENTLY`, which must not run in a transaction: keep it alone in its own migration. |

## Data migrations (backfills)

Use `--create-only`, then add SQL below the generated statements:

```bash
npm run db:migrate:create -- --name backfill_lead_city
# edit prisma/migrations/<ts>_backfill_lead_city/migration.sql
npm run db:migrate          # applies it locally
```

```sql
-- generated
ALTER TABLE "leads" ADD COLUMN "city_normalized" TEXT;
-- hand-written backfill
UPDATE "leads" SET "city_normalized" = initcap(trim("city")) WHERE "city" IS NOT NULL;
```

Keep backfills idempotent where you can (use `WHERE ... IS NULL` guards) and in batches if a
table has millions of rows.

## Deploying

The pipeline runs, in order:

1. `npm ci && npx prisma generate`
2. `npm run db:deploy` (as a one-off task before new containers start; see `ARCHITECTURE.md`)
3. Start the new API containers.

If `db:deploy` fails, the deploy stops and the old version keeps running. Prisma records a
failed migration in `_prisma_migrations`. Fix it by shipping a corrective migration, or after
manually repairing the database, mark it with
`npx prisma migrate resolve --rolled-back <migration_name>` (or `--applied`). Take an RDS
snapshot before any migration that drops or rewrites data.

## First-time setup on a fresh environment

```bash
npm run db:deploy      # creates every table from the migration history
npm run db:seed        # creates the super admin (SEED_DEMO_DATA must be false in production)
```
