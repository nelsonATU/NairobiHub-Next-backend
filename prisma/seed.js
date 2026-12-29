const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const services = [
  "Dinner Date",
  "Travel Companion",
  "BJ",
  "Girlfriend Experience",
  "Boyfriend Experience",
  "Cum on Body",
  "Cum in Mouth",
  "Threesome",
  "Massage",
  "Anal",
  "Rimming",
  "Lesbian Show",
  "Pegging",
  "Kissing",
  "Video Calls",
];

function slugify(value) {
  return value.toLowerCase().normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function seedSuperAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email && !password) return;
  if (!email || !password || password.length < 16) {
    throw new Error("SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are both required; password must be at least 16 characters.");
  }
  const { hash } = require("bcryptjs");
  const passwordHash = await hash(password, 12);
  await prisma.user.upsert({
    where: { email },
    create: {
      email,
      displayName: "NairobiHub Super Admin",
      passwordHash,
      role: "SUPER_ADMIN",
      isActive: true,
    },
    update: {
      role: "SUPER_ADMIN",
      isActive: true,
    },
  });
  console.log("Ensured configured NairobiHub super-admin account exists.");
}

async function main() {
  await seedSuperAdmin();
  for (const [index, name] of services.entries()) {
    const slug = slugify(name);
    const bySlug = await prisma.service.findUnique({ where: { slug } });
    const byName = await prisma.service.findUnique({ where: { name } });

    if (bySlug) {
      if (byName && byName.id !== bySlug.id) {
        await prisma.service.update({
          where: { id: byName.id },
          data: { isActive: false },
        });
      }
      await prisma.service.update({
        where: { id: bySlug.id },
        data: { name, isActive: true, sortOrder: index + 1 },
      });
    } else if (byName) {
      await prisma.service.update({
        where: { id: byName.id },
        data: { slug, isActive: true, sortOrder: index + 1 },
      });
    } else {
      await prisma.service.create({
        data: { name, slug, isActive: true, sortOrder: index + 1 },
      });
    }
  }

  await prisma.service.updateMany({
    where: { name: { notIn: services } },
    data: { isActive: false },
  });

  // Starter catalogue: create defaults only when missing. Admin-edited prices and
  // limits are deliberately preserved on subsequent deployments/seeds.
  const plans = [
    {
      name: "Starter", slug: "starter", description: "Entry-level advert visibility for one listing.",
      priceKsh: 500, durationDays: 30, maxActiveAdverts: 1,
      maxGalleryImages: 5, maxVideos: 1, featuredPlacement: false,
      priority: 0, sortOrder: 1,
      features: ["30-day subscription", "1 active advert", "5 gallery photos", "1 video"],
    },
    {
      name: "Standard", slug: "standard", description: "More media capacity for a growing advert.",
      priceKsh: 1000, durationDays: 30, maxActiveAdverts: 1,
      maxGalleryImages: 10, maxVideos: 3, featuredPlacement: false,
      priority: 1, sortOrder: 2,
      features: ["30-day subscription", "1 active advert", "10 gallery photos", "3 videos"],
    },
    {
      name: "Premium", slug: "premium", description: "Higher media limits and featured placement.",
      priceKsh: 2000, durationDays: 30, maxActiveAdverts: 3,
      maxGalleryImages: 20, maxVideos: 5, featuredPlacement: true,
      priority: 2, sortOrder: 3,
      features: ["30-day subscription", "Up to 3 active adverts", "20 gallery photos", "5 videos", "Featured placement"],
    },
  ];

  // Agency plans are seeded separately from individual plans. Existing admin
  // edits are preserved by the empty update object in the upsert below.
  const agencyPlans = [
    {
      name: "Agency Starter", slug: "agency-starter",
      description: "For agencies managing a small team of listings.",
      priceKsh: 3000, durationDays: 30, maxActiveAdverts: 5,
      maxGalleryImages: 10, maxVideos: 3, featuredPlacement: false, agencyOnly: true,
      priority: 0, sortOrder: 10,
      features: ["30-day agency subscription", "Up to 5 active member adverts", "10 gallery photos per advert", "3 videos per advert", "Agency manages member adverts"],
    },
    {
      name: "Agency Growth", slug: "agency-growth",
      description: "More capacity for growing agencies.",
      priceKsh: 7500, durationDays: 30, maxActiveAdverts: 15,
      maxGalleryImages: 15, maxVideos: 5, featuredPlacement: true, agencyOnly: true,
      priority: 1, sortOrder: 11,
      features: ["30-day agency subscription", "Up to 15 active member adverts", "15 gallery photos per advert", "5 videos per advert", "Featured agency placement"],
    },
    {
      name: "Agency Enterprise", slug: "agency-enterprise",
      description: "High-capacity plan for established agencies.",
      priceKsh: 15000, durationDays: 30, maxActiveAdverts: 30,
      maxGalleryImages: 20, maxVideos: 10, featuredPlacement: true, agencyOnly: true,
      priority: 2, sortOrder: 12,
      features: ["30-day agency subscription", "Up to 30 active member adverts", "20 gallery photos per advert", "10 videos per advert", "Priority agency placement"],
    },
  ];
\n  for (const plan of [...plans, ...agencyPlans]) {
    await prisma.advertPlan.upsert({
      where: { slug: plan.slug },
      create: { ...plan, isActive: true, agencyOnly: plan.agencyOnly || false },
      update: {},
    });
  }
  console.log(`Ensured ${plans.length} individual and ${agencyPlans.length} agency subscription plans exist.`);

  console.log(`Seeded/reconciled ${services.length} NairobiHub services and disabled legacy options.`);
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
