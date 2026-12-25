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
  console.log(`Seeded/reconciled ${services.length} NairobiHub services and disabled legacy options.`);
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
