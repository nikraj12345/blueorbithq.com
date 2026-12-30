#!/usr/bin/env node
/**
 * Migration drift check: fails (exit 2) if prisma/schema.prisma has changes
 * that are not captured in prisma/migrations. Run in CI and before every PR.
 *
 *   npm run db:check
 *
 * Fix a failure with:  npm run db:migrate -- --name <describe_the_change>
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';

const shadow = process.env.SHADOW_DATABASE_URL;
if (!shadow) {
  console.error('SHADOW_DATABASE_URL is not set (see .env.example).');
  process.exit(1);
}

const result = spawnSync(
  'npx',
  [
    'prisma',
    'migrate',
    'diff',
    '--from-migrations',
    'prisma/migrations',
    '--to-schema-datamodel',
    'prisma/schema.prisma',
    '--shadow-database-url',
    shadow,
    '--exit-code',
  ],
  { stdio: 'inherit' },
);

if (result.status === 0) {
  console.log('OK: schema.prisma and migrations are in sync');
} else if (result.status === 2) {
  console.error(
    '\nDRIFT: schema.prisma has changes with no migration.\n' +
      'Create one with:  npm run db:migrate -- --name <describe_the_change>',
  );
}
process.exit(result.status ?? 1);
