/**
 * Rich demo dataset for local/staging previews. Enable with SEED_DEMO_DATA=true.
 * Tagged data: demo users (@blueorbithq.com team), leads (+9199000xxxx / demo-seed-* meta ids),
 * properties (owner phone +919910xxxxx), customers (+919920xxxxx).
 */
import {
  CustomerType,
  Furnishing,
  LeadActivityType,
  LeadSource,
  LeadStatus,
  LeadTemperature,
  ListingType,
  MetaEventStatus,
  Prisma,
  PrismaClient,
  PropertyStatus,
  PropertyType,
  Requirement,
  Role,
} from '@prisma/client';
import { hash } from '@node-rs/argon2';

const DEMO_PASSWORD = 'Password@123';
const DEMO_LEAD_PHONE = (n: number) => `+9199000${String(n).padStart(5, '0')}`;
const DEMO_CUSTOMER_PHONE = (n: number) => `+9199200${String(n).padStart(4, '0')}`;
const DEMO_PROPERTY_OWNER_PHONE = (n: number) => `+9199100${String(n).padStart(4, '0')}`;

const hashPassword = (p: string) => hash(p, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

const pick = <T>(arr: readonly T[], i: number) => arr[i % arr.length]!;
const rand = (seed: number, max: number) => (seed * 9301 + 49297) % max;

const INDIAN_FIRST = [
  'Aarav',
  'Vihaan',
  'Aditya',
  'Arjun',
  'Rohan',
  'Kabir',
  'Ishaan',
  'Vivaan',
  'Ananya',
  'Diya',
  'Saanvi',
  'Priya',
  'Neha',
  'Kavya',
  'Riya',
  'Pooja',
  'Sneha',
  'Meera',
  'Lakshmi',
  'Divya',
] as const;

const INDIAN_LAST = [
  'Sharma',
  'Verma',
  'Gupta',
  'Singh',
  'Patel',
  'Kumar',
  'Yadav',
  'Mishra',
  'Joshi',
  'Reddy',
  'Kapoor',
  'Malhotra',
  'Chauhan',
  'Agarwal',
  'Saxena',
] as const;

const LOCALITIES = [
  'Sector 150',
  'Sector 143',
  'YEIDA Phase 2',
  'Techzone IV',
  'Greater Noida West',
  'Chi V',
  'Noida Extension',
  'Sector 62',
  'Golf Course Road',
  'Sohna Road',
] as const;

const CITIES = ['Greater Noida', 'Noida', 'Yamuna Expressway', 'Gurugram', 'Delhi'] as const;

const LEAD_STATUSES = Object.values(LeadStatus);
const LEAD_SOURCES = Object.values(LeadSource);
const PROPERTY_TYPES = Object.values(PropertyType);
const TEMPERATURES = Object.values(LeadTemperature);

const META_CAMPAIGNS = [
  { id: '120501', name: 'YEIDA Plots — Lead Gen' },
  { id: '120502', name: '3 BHK Noida Ext — Instant Form' },
  { id: '120503', name: 'Investor Villas — Retargeting' },
] as const;

const NOTE_SAMPLES = [
  'Shared payment plan brochure on WhatsApp.',
  'Requested site visit this Saturday 11 AM.',
  'Budget flexible if corner plot available.',
  'Comparing with ATS & Godrej projects nearby.',
  'Wants loan assistance — referred to HDFC RM.',
  'Follow up after home loan pre-approval.',
  'Not reachable twice; try evening slot.',
  'Interested in 200 sq yd; asked for inventory list.',
] as const;

const CHAT_SNIPPETS = [
  'Any update on the Sector 150 lead?',
  'Site visit confirmed for tomorrow.',
  'Please assign the new Meta lead to Aman.',
  'Inventory for EP-00012 is still available.',
  'Client wants to negotiate 2L on the quote.',
  'Great work closing the Yamuna plot deal!',
  'Who is handling the walk-in from yesterday?',
  'Uploading the brochure in the group drive.',
] as const;

function directKey(a: string, b: string) {
  return [a, b].sort().join(':');
}

function demoTeamSpec() {
  const admin = { email: 'admin@blueorbithq.com', name: 'Rahul Sharma', role: Role.ADMIN };
  const accounts = { email: 'accounts@blueorbithq.com', name: 'Meera Joshi', role: Role.ACCOUNTS };
  const teamLeads = [
    { email: 'priya.tl@blueorbithq.com', name: 'Priya Verma' },
    { email: 'vikram.tl@blueorbithq.com', name: 'Vikram Singh' },
    { email: 'anita.tl@blueorbithq.com', name: 'Anita Kapoor' },
  ];
  const sales: { email: string; name: string; tlIndex: number }[] = [
    { email: 'aman@blueorbithq.com', name: 'Aman Gupta', tlIndex: 0 },
    { email: 'neha@blueorbithq.com', name: 'Neha Rao', tlIndex: 0 },
    { email: 'karan@blueorbithq.com', name: 'Karan Mehta', tlIndex: 1 },
    { email: 'sneha@blueorbithq.com', name: 'Sneha Iyer', tlIndex: 1 },
    { email: 'rohit@blueorbithq.com', name: 'Rohit Das', tlIndex: 0 },
    { email: 'kiran@blueorbithq.com', name: 'Kiran Nair', tlIndex: 0 },
    { email: 'dev@blueorbithq.com', name: 'Dev Khanna', tlIndex: 0 },
    { email: 'nisha@blueorbithq.com', name: 'Nisha Bansal', tlIndex: 0 },
    { email: 'tarun@blueorbithq.com', name: 'Tarun Arora', tlIndex: 1 },
    { email: 'pallavi@blueorbithq.com', name: 'Pallavi Shah', tlIndex: 1 },
    { email: 'ashish@blueorbithq.com', name: 'Ashish Tiwari', tlIndex: 1 },
    { email: 'simran@blueorbithq.com', name: 'Simran Gill', tlIndex: 1 },
    { email: 'harsh@blueorbithq.com', name: 'Harsh Pandey', tlIndex: 1 },
    { email: 'riya.sales@blueorbithq.com', name: 'Riya Malhotra', tlIndex: 2 },
    { email: 'mohit@blueorbithq.com', name: 'Mohit Jain', tlIndex: 2 },
    { email: 'sonal@blueorbithq.com', name: 'Sonal Chopra', tlIndex: 2 },
    { email: 'vivek@blueorbithq.com', name: 'Vivek Anand', tlIndex: 2 },
    { email: 'deepak@blueorbithq.com', name: 'Deepak Rawat', tlIndex: 2 },
    { email: 'anjali@blueorbithq.com', name: 'Anjali Sinha', tlIndex: 2 },
  ];
  return { admin, accounts, teamLeads, sales };
}

const isReset = () =>
  ['true', '1', 'yes'].includes((process.env.SEED_DEMO_RESET ?? '').trim().toLowerCase());

async function wipeDemoData(prisma: PrismaClient, superAdminEmail: string) {
  const demoUsers = await prisma.user.findMany({
    where: {
      email: { endsWith: '@blueorbithq.com' },
      NOT: { email: superAdminEmail.toLowerCase() },
    },
    select: { id: true },
  });
  const demoUserIds = demoUsers.map((u) => u.id);

  const demoLeadIds = (
    await prisma.lead.findMany({
      where: { OR: [{ phone: { startsWith: '+9199000' } }, { metaLeadgenId: { startsWith: 'demo-seed-' } }] },
      select: { id: true },
    })
  ).map((l) => l.id);

  const demoPropertyIds = (
    await prisma.property.findMany({
      where: { ownerPhone: { startsWith: '+9199100' } },
      select: { id: true },
    })
  ).map((p) => p.id);

  if (demoUserIds.length) {
    const convoIds = (
      await prisma.chatConversation.findMany({
        where: { members: { some: { userId: { in: demoUserIds } } } },
        select: { id: true },
      })
    ).map((c) => c.id);
    if (convoIds.length) {
      await prisma.chatMessage.deleteMany({ where: { conversationId: { in: convoIds } } });
      await prisma.chatMember.deleteMany({ where: { conversationId: { in: convoIds } } });
      await prisma.chatConversation.deleteMany({ where: { id: { in: convoIds } } });
    }
  }

  await prisma.metaLeadEvent.deleteMany({ where: { leadgenId: { startsWith: 'demo-seed-' } } });
  await prisma.leadActivity.deleteMany({ where: { leadId: { in: demoLeadIds } } });
  await prisma.lead.deleteMany({ where: { id: { in: demoLeadIds } } });

  await prisma.propertyPriceHistory.deleteMany({ where: { propertyId: { in: demoPropertyIds } } });
  await prisma.property.deleteMany({ where: { id: { in: demoPropertyIds } } });

  await prisma.customer.deleteMany({ where: { phone: { startsWith: '+9199200' } } });
  await prisma.adInsightReport.deleteMany({ where: { adId: { startsWith: 'demo-ad-' } } });

  if (demoUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: demoUserIds } } });
  }
}

async function demoAlreadySeeded(prisma: PrismaClient) {
  const count = await prisma.lead.count({ where: { phone: { startsWith: '+9199000' } } });
  return count >= 100;
}

export async function seedDemoData(prisma: PrismaClient, superAdminEmail: string) {
  if (isReset()) {
    console.log('↺ SEED_DEMO_RESET: clearing previous demo data…');
    await wipeDemoData(prisma, superAdminEmail);
  } else if (await demoAlreadySeeded(prisma)) {
    console.log('↷ Demo data already present (100+ demo leads). Set SEED_DEMO_RESET=true to re-seed.');
    return;
  }

  const superAdmin = await prisma.user.findUnique({
    where: { email: superAdminEmail.toLowerCase() },
    select: { id: true },
  });
  if (!superAdmin) throw new Error('Super Admin must exist before seeding demo data');

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const spec = demoTeamSpec();
  const now = Date.now();

  const admin = await prisma.user.upsert({
    where: { email: spec.admin.email },
    create: {
      name: spec.admin.name,
      email: spec.admin.email,
      role: spec.admin.role,
      passwordHash,
      managerId: superAdmin.id,
      receivesMetaLeads: false,
    },
    update: { name: spec.admin.name, role: spec.admin.role, managerId: superAdmin.id, isActive: true },
  });

  const accounts = await prisma.user.upsert({
    where: { email: spec.accounts.email },
    create: {
      name: spec.accounts.name,
      email: spec.accounts.email,
      role: spec.accounts.role,
      passwordHash,
      managerId: admin.id,
      receivesMetaLeads: false,
    },
    update: { name: spec.accounts.name, role: spec.accounts.role, managerId: admin.id, isActive: true },
  });

  const teamLeadUsers = [];
  for (const tl of spec.teamLeads) {
    teamLeadUsers.push(
      await prisma.user.upsert({
        where: { email: tl.email },
        create: {
          name: tl.name,
          email: tl.email,
          role: Role.TEAM_LEAD,
          passwordHash,
          managerId: admin.id,
          receivesMetaLeads: true,
        },
        update: { name: tl.name, role: Role.TEAM_LEAD, managerId: admin.id, isActive: true },
      }),
    );
  }

  const salesUsers = [];
  for (const s of spec.sales) {
    salesUsers.push(
      await prisma.user.upsert({
        where: { email: s.email },
        create: {
          name: s.name,
          email: s.email,
          role: Role.SALES,
          passwordHash,
          managerId: teamLeadUsers[s.tlIndex]!.id,
          receivesMetaLeads: true,
        },
        update: {
          name: s.name,
          role: Role.SALES,
          managerId: teamLeadUsers[s.tlIndex]!.id,
          isActive: true,
        },
      }),
    );
  }

  const allSales = salesUsers;
  const propertyRows: Prisma.PropertyCreateManyInput[] = [];
  const PROPERTY_COUNT = 42;
  for (let i = 0; i < PROPERTY_COUNT; i++) {
    const city = pick(CITIES, i);
    const locality = pick(LOCALITIES, i + 3);
    const listingType = i % 5 === 0 ? ListingType.RENT : ListingType.SALE;
    const propertyType = pick(PROPERTY_TYPES, i);
    const bhk =
      propertyType === PropertyType.PLOT || propertyType === PropertyType.WAREHOUSE
        ? null
        : (rand(i, 3) + 1) * 1 + (rand(i + 1, 2) === 0 ? 1 : 0);
    const basePrice =
      listingType === ListingType.RENT
        ? 15_000 + rand(i, 25) * 1000
        : propertyType === PropertyType.PLOT
          ? 35_00_000 + rand(i, 80) * 50_000
          : 55_00_000 + rand(i, 120) * 1_00_000;
    const statuses = [
      PropertyStatus.AVAILABLE,
      PropertyStatus.AVAILABLE,
      PropertyStatus.ON_HOLD,
      PropertyStatus.BOOKED,
      PropertyStatus.SOLD,
      PropertyStatus.RENTED,
    ];
    propertyRows.push({
      title: `[Demo] ${bhk ? `${bhk} BHK` : propertyType.replace(/_/g, ' ')} — ${locality}`,
      description: `Demo listing for CRM preview. ${locality}, ${city}. RERA compliant project corridor.`,
      listingType,
      propertyType,
      status: pick(statuses, i),
      price: basePrice,
      securityDeposit: listingType === ListingType.RENT ? basePrice * 2 : null,
      maintenance: listingType === ListingType.RENT ? 3000 + rand(i, 5) * 500 : rand(i, 3) * 2000,
      bhk,
      carpetAreaSqft: bhk ? 850 + rand(i, 12) * 50 : null,
      builtUpAreaSqft: bhk ? 1050 + rand(i, 12) * 60 : null,
      floor: bhk ? rand(i, 12) + 1 : null,
      totalFloors: 14,
      facing: pick(['East', 'North', 'North-East', 'West'], i),
      furnishing: pick([Furnishing.UNFURNISHED, Furnishing.SEMI_FURNISHED, Furnishing.FULLY_FURNISHED], i),
      parking: rand(i, 3),
      projectName: pick(['Blue Orbit Greens', 'YEIDA Heights', 'Noida Skyline', 'Expressway Enclave'], i),
      address: `Plot ${100 + i}, ${locality}`,
      locality,
      city,
      pincode: `20${1100 + rand(i, 89)}`,
      reraNumber: `UPRERAPRJ${100000 + i}`,
      features: pick(
        [
          ['Clubhouse', 'Pool', '24x7 Security'],
          ['Metro connectivity', 'Park facing'],
          ['Vastu compliant', 'Corner unit'],
          ['Power backup', 'Kids play area', 'Gym'],
        ],
        i,
      ),
      ownerName: `${pick(INDIAN_FIRST, i)} ${pick(INDIAN_LAST, i + 2)}`,
      ownerPhone: DEMO_PROPERTY_OWNER_PHONE(i + 1),
      ownerEmail: `owner${i + 1}@demo-landowner.test`,
      assignedToId: pick(allSales, i).id,
      createdById: admin.id,
      isPublished: i % 3 !== 0,
      isFeatured: i % 7 === 0,
    });
  }

  await prisma.property.createMany({ data: propertyRows });
  const properties = await prisma.property.findMany({
    where: { ownerPhone: { startsWith: '+9199100' } },
    orderBy: { number: 'asc' },
    select: { id: true, price: true, title: true },
  });

  const priceHistory: Prisma.PropertyPriceHistoryCreateManyInput[] = [];
  for (let i = 0; i < 12; i++) {
    const p = properties[i]!;
    priceHistory.push({
      propertyId: p.id,
      oldPrice: Math.round(p.price * 1.05),
      newPrice: p.price,
      changedById: admin.id,
      createdAt: new Date(now - (i + 10) * 86_400_000),
    });
  }
  await prisma.propertyPriceHistory.createMany({ data: priceHistory });

  const customerRows: Prisma.CustomerCreateManyInput[] = [];
  for (let i = 0; i < 28; i++) {
    customerRows.push({
      name: `${pick(INDIAN_FIRST, i + 5)} ${pick(INDIAN_LAST, i)}`,
      phone: DEMO_CUSTOMER_PHONE(i + 1),
      email: i % 2 === 0 ? `customer${i + 1}@example.test` : null,
      city: pick(CITIES, i),
      types: pick(
        [
          [CustomerType.BUYER],
          [CustomerType.INVESTOR],
          [CustomerType.SELLER],
          [CustomerType.TENANT, CustomerType.BUYER],
        ],
        i,
      ),
      budgetMin: 40_00_000 + rand(i, 30) * 1_00_000,
      budgetMax: 90_00_000 + rand(i + 2, 50) * 1_00_000,
      preferredLocations: [pick(LOCALITIES, i), pick(LOCALITIES, i + 1)],
      preferredPropertyTypes: [pick(PROPERTY_TYPES, i), pick(PROPERTY_TYPES, i + 2)],
      notes: i % 4 === 0 ? 'Demo customer — prefers ready-to-move inventory.' : null,
      ownerId: pick(allSales, i).id,
      createdById: pick(teamLeadUsers, i).id,
    });
  }
  await prisma.customer.createMany({ data: customerRows });
  const customers = await prisma.customer.findMany({
    where: { phone: { startsWith: '+9199200' } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });

  const leadCreates: Prisma.LeadCreateManyInput[] = [];
  const LEAD_COUNT = 100;
  for (let i = 0; i < LEAD_COUNT; i++) {
    const status = pick(LEAD_STATUSES, i);
    const source = pick(LEAD_SOURCES, i + 1);
    const isMeta = source.startsWith('META_') || i % 4 === 0;
    const owner = pick(allSales, i);
    const campaign = pick(META_CAMPAIGNS, i);
    const createdAt = new Date(now - rand(i, 45) * 86_400_000 - rand(i + 3, 8) * 3_600_000);
    const contacted = status !== LeadStatus.NEW;
    leadCreates.push({
      name: `${pick(INDIAN_FIRST, i)} ${pick(INDIAN_LAST, i + 4)}`,
      phone: DEMO_LEAD_PHONE(i + 1),
      alternatePhone: i % 6 === 0 ? `+9198${String(10000000 + i)}` : null,
      email: i % 3 === 0 ? `lead${i + 1}@inbox.test` : null,
      city: pick(CITIES, i),
      location: pick(LOCALITIES, i),
      requirement: pick([Requirement.BUY, Requirement.RENT, Requirement.SELL], i),
      propertyType: pick(PROPERTY_TYPES, i),
      configuration: pick(['2 BHK', '3 BHK', '200 sq yd plot', '150 sq yd plot', 'Shop 400 sqft'], i),
      budgetMin: 30_00_000 + rand(i, 20) * 1_00_000,
      budgetMax: 75_00_000 + rand(i + 1, 40) * 1_00_000,
      source: isMeta ? pick([LeadSource.META_FACEBOOK, LeadSource.META_INSTAGRAM, LeadSource.META_WHATSAPP], i) : source,
      status,
      temperature: status === LeadStatus.LOST ? LeadTemperature.COLD : pick(TEMPERATURES, i),
      lostReason: status === LeadStatus.LOST ? pick(['Budget mismatch', 'Chose competitor', 'Not responding'], i) : null,
      ownerId: owner.id,
      createdById: pick([admin.id, ...teamLeadUsers.map((t) => t.id)], i),
      customerId: i < customers.length && status === LeadStatus.WON ? customers[i]!.id : i % 9 === 0 ? pick(customers, i).id : null,
      interestedPropertyId: pick(properties, i).id,
      nextFollowUpAt:
        status === LeadStatus.WON || status === LeadStatus.LOST
          ? null
          : new Date(now + rand(i, 14) * 86_400_000),
      firstContactedAt: contacted ? new Date(createdAt.getTime() + 3600_000) : null,
      lastContactedAt: contacted ? new Date(now - rand(i, 5) * 86_400_000) : null,
      assignedAt: new Date(createdAt.getTime() + 1200_000),
      metaLeadgenId: isMeta ? `demo-seed-${String(i + 1).padStart(3, '0')}` : null,
      metaCampaignId: isMeta ? campaign.id : null,
      metaCampaignName: isMeta ? campaign.name : null,
      metaFormName: isMeta ? 'Plot interest — Instant Form' : null,
      metaPlatform: isMeta ? pick(['facebook', 'instagram'], i) : null,
      metaIsOrganic: isMeta ? i % 11 === 0 : null,
      ...(isMeta
        ? {
            metaAnswers: {
              full_name: `Lead ${i + 1}`,
              phone_number: DEMO_LEAD_PHONE(i + 1),
              budget: '50-80 Lakh',
            },
          }
        : {}),
      consentAt: isMeta ? createdAt : null,
      createdAt,
    });
  }

  await prisma.lead.createMany({ data: leadCreates });
  const leads = await prisma.lead.findMany({
    where: { phone: { startsWith: '+9199000' } },
    select: { id: true, status: true, ownerId: true, createdAt: true },
    orderBy: { phone: 'asc' },
  });

  const activityRows: Prisma.LeadActivityCreateManyInput[] = [];
  const activityTypes = [
    LeadActivityType.CREATED,
    LeadActivityType.NOTE,
    LeadActivityType.CALL,
    LeadActivityType.WHATSAPP,
    LeadActivityType.STATUS_CHANGED,
    LeadActivityType.FOLLOW_UP_SET,
  ] as const;

  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i]!;
    const actorId = lead.ownerId ?? admin.id;
    const base = lead.createdAt.getTime();
    activityRows.push({
      leadId: lead.id,
      type: LeadActivityType.CREATED,
      content: 'Lead created',
      actorId,
      createdAt: new Date(base),
    });
    const extra = 2 + rand(i, 4);
    for (let j = 0; j < extra; j++) {
      const type = pick(activityTypes, i + j);
      activityRows.push({
        leadId: lead.id,
        type,
        content: type === LeadActivityType.NOTE ? pick(NOTE_SAMPLES, i + j) : null,
        metadata:
          type === LeadActivityType.STATUS_CHANGED ? { from: 'NEW', to: lead.status } : type === LeadActivityType.CALL ? { durationSec: 120 + rand(i, 300) } : undefined,
        actorId,
        createdAt: new Date(base + (j + 1) * 7200_000),
      });
    }
  }
  await prisma.leadActivity.createMany({ data: activityRows });

  const metaLeads = await prisma.lead.findMany({
    where: { metaLeadgenId: { startsWith: 'demo-seed-' } },
    select: { id: true, metaLeadgenId: true },
  });
  await prisma.metaLeadEvent.createMany({
    data: metaLeads.map((l, idx) => ({
      leadgenId: l.metaLeadgenId!,
      pageId: 'demo-page-001',
      formId: 'demo-form-001',
      adId: `demo-ad-${(idx % 5) + 1}`,
      origin: 'simulation',
      payload: { demo: true, leadgen_id: l.metaLeadgenId },
      status: MetaEventStatus.PROCESSED,
      leadId: l.id,
      processedAt: new Date(now - idx * 60_000),
    })),
    skipDuplicates: true,
  });

  await prisma.adInsightReport.createMany({
    data: [1, 2, 3, 4].map((n) => ({
      adId: `demo-ad-${n}`,
      adName: `Demo creative #${n} — YEIDA plots`,
      metrics: { spend: 12000 + n * 800, leads: 18 + n * 3, cpl: 640 - n * 20, impressions: 45000 + n * 5000 },
      advice: {
        verdict: pick(['SCALE', 'KEEP', 'FIX', 'PAUSE'] as const, n),
        score: 55 + n * 8,
        headline: 'Demo AI insight (seed data)',
        summary: 'Sample advice row for UI preview without calling Gemini.',
        whatsWorking: ['Form completion rate is healthy for this corridor'],
        problems: [],
        actions: [],
        creativeIdeas: [],
        watchNext: ['Cost per lead after weekend'],
      },
      model: 'seed-demo',
      createdAt: new Date(now - n * 3_600_000),
    })),
  });

  async function seedConversation(
    opts:
      | { kind: 'direct'; a: string; b: string }
      | { kind: 'group'; name: string; creator: string; memberIds: string[] },
    messageCount: number,
  ) {
    let conversationId: string;
    if (opts.kind === 'direct') {
      const key = directKey(opts.a, opts.b);
      const conv = await prisma.chatConversation.upsert({
        where: { directKey: key },
        create: {
          directKey: key,
          createdById: opts.a,
          members: { create: [{ userId: opts.a }, { userId: opts.b }] },
        },
        update: {},
        select: { id: true },
      });
      conversationId = conv.id;
    } else {
      const conv = await prisma.chatConversation.create({
        data: {
          isGroup: true,
          name: opts.name,
          createdById: opts.creator,
          members: {
            create: [{ userId: opts.creator, isAdmin: true }, ...opts.memberIds.map((userId) => ({ userId }))],
          },
        },
        select: { id: true },
      });
      conversationId = conv.id;
    }

    const memberIds =
      opts.kind === 'direct' ? [opts.a, opts.b] : [opts.creator, ...opts.memberIds];
    const messages: Prisma.ChatMessageCreateManyInput[] = [];
    for (let m = 0; m < messageCount; m++) {
      const senderId = pick(memberIds, m);
      messages.push({
        conversationId,
        senderId,
        body: pick(CHAT_SNIPPETS, m + messageCount),
        createdAt: new Date(now - (messageCount - m) * 45 * 60_000),
      });
    }
    await prisma.chatMessage.createMany({ data: messages });
    const last = messages[messages.length - 1]!;
    await prisma.chatConversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: last.createdAt },
    });
  }

  await seedConversation({ kind: 'direct', a: admin.id, b: teamLeadUsers[0]!.id }, 8);
  await seedConversation({ kind: 'direct', a: teamLeadUsers[0]!.id, b: salesUsers[0]!.id }, 12);
  await seedConversation({ kind: 'direct', a: teamLeadUsers[1]!.id, b: salesUsers[3]!.id }, 6);
  await seedConversation({ kind: 'direct', a: salesUsers[1]!.id, b: salesUsers[2]!.id }, 5);

  await seedConversation(
    {
      kind: 'group',
      name: 'Sales — Greater Noida',
      creator: teamLeadUsers[0]!.id,
      memberIds: [admin.id, ...salesUsers.slice(0, 7).map((u) => u.id)],
    },
    14,
  );
  await seedConversation(
    {
      kind: 'group',
      name: 'Lead ops',
      creator: admin.id,
      memberIds: [...teamLeadUsers.map((t) => t.id), accounts.id],
    },
    10,
  );

  await prisma.auditLog.createMany({
    data: [
      {
        actorId: admin.id,
        action: 'lead.assign',
        entityType: 'lead',
        changes: { demo: true },
        createdAt: new Date(now - 2 * 86_400_000),
      },
      {
        actorId: superAdmin.id,
        action: 'user.create',
        entityType: 'user',
        changes: { demo: true, email: spec.admin.email },
        createdAt: new Date(now - 30 * 86_400_000),
      },
    ],
  });

  const teamCount = 24;
  console.log(`✔ Demo team: ${teamCount} users (password ${DEMO_PASSWORD})`);
  console.log(`✔ Demo properties: ${properties.length}`);
  console.log(`✔ Demo customers: ${customers.length}`);
  console.log(`✔ Demo leads: ${leads.length} with activities & Meta events`);
  console.log('✔ Demo chats: direct + group conversations with messages');
}