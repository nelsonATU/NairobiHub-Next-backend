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

async function main() {
  for (const [index, name] of services.entries()) {
    await prisma.service.upsert({
      where: { name },
      update: { isActive: true, sortOrder: index + 1 },
      create: { name, slug: slugify(name), isActive: true, sortOrder: index + 1 },
    });
  }
  console.log(`Seeded ${services.length} NairobiHub services.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
