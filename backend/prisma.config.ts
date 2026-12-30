import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma CLI configuration. With a config file Prisma no longer auto-loads .env,
// so dotenv is imported above.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
    // Neon / concurrent Render restarts can be slow to acquire the migration lock.
    advisoryLockTimeout: 120_000,
  },
});
