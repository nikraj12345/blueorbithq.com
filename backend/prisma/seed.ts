/**
 * Seed: `npm run db:seed` (also runs after `npm run db:reset`).
 * Super Admin from backend/.env; optional demo dataset when SEED_DEMO_DATA=true.
 */
import { PrismaClient, Role } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { seedDemoData } from './seed-demo';

const prisma = new PrismaClient();
const hashPassword = (p: string) => hash(p, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

const demoEnabled = () =>
  ['true', '1', 'yes'].includes((process.env.SEED_DEMO_DATA ?? '').trim().toLowerCase());

async function ensureSuperAdmin() {
  const email = (process.env.SEED_SUPERADMIN_EMAIL ?? 'superadmin@blueorbithq.com').toLowerCase();
  const password = process.env.SEED_SUPERADMIN_PASSWORD ?? 'ChangeMe@12345';
  const name = process.env.SEED_SUPERADMIN_NAME ?? 'Manoj';

  const passwordHash = await hashPassword(password);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { name, role: Role.SUPER_ADMIN, isActive: true },
    });
    console.log(`✔ Super Admin updated: ${email} (${name})`);
    return email;
  }

  await prisma.user.create({
    data: {
      name,
      email,
      role: Role.SUPER_ADMIN,
      passwordHash,
      mustChangePassword: false,
      receivesMetaLeads: false,
    },
  });
  console.log(`✔ Super Admin created: ${email} (${name})`);
  return email;
}

async function main() {
  const superAdminEmail = await ensureSuperAdmin();
  if (demoEnabled()) {
    await seedDemoData(prisma, superAdminEmail);
  } else {
    console.log('ℹ Set SEED_DEMO_DATA=true to seed demo team, leads, properties and chats.');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());