import prisma from "../app/db.server.js";

const DEV_SHOP_MATCH = "spotlightoralcaredev";

async function main() {
  const devWhere = {
    shopId: {
      contains: DEV_SHOP_MATCH,
      mode: "insensitive",
    },
  };

  const [devPixelEvents, nullPixelEvents, devSessions] = await Promise.all([
    prisma.pixelEvent.count({ where: devWhere }),
    prisma.pixelEvent.count({ where: { shopId: null } }),
    prisma.session.count({
      where: { shop: { contains: DEV_SHOP_MATCH, mode: "insensitive" } },
    }),
  ]);

  console.log("Planned deletes:");
  console.log(`- PixelEvent (dev match): ${devPixelEvents}`);
  console.log(`- PixelEvent (shopId null): ${nullPixelEvents}`);
  console.log(`- Session (dev match): ${devSessions}`);

  if (process.argv.includes("--apply")) {
    const [deletedDevPixels, deletedNullPixels, deletedSessions] =
      await Promise.all([
        prisma.pixelEvent.deleteMany({ where: devWhere }),
        prisma.pixelEvent.deleteMany({ where: { shopId: null } }),
        prisma.session.deleteMany({
          where: { shop: { contains: DEV_SHOP_MATCH, mode: "insensitive" } },
        }),
      ]);

    console.log("Deleted:");
    console.log(`- PixelEvent (dev match): ${deletedDevPixels.count}`);
    console.log(`- PixelEvent (shopId null): ${deletedNullPixels.count}`);
    console.log(`- Session (dev match): ${deletedSessions.count}`);
  } else {
    console.log("Dry run only. Re-run with --apply to delete.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
