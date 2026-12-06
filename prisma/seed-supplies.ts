import { db } from "../src/server/db";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
export async function seedSupplies() {
  if (process.env.NODE_ENV === "production")
    throw Error("Production demo seeding is disabled");
  const shelters = await db.shelter.findMany({
    where: { isDemo: true },
    orderBy: { id: "asc" },
  });
  const examples = [
    ["FOOD", "成貓乾糧 / Adult cat food", "2 kg", "袋 / bags"],
    ["CARE", "棉毛巾 / Cotton towels", "60 × 120 cm", "條 / towels"],
    ["CLEANING", "垃圾袋 / Bin bags", "45 L", "卷 / rolls"],
  ];
  for (const [i, s] of shelters.entries()) {
    const [category, item, specification, unit] = examples[i % examples.length];
    const id = "demo-supply-" + s.id;
    await db.supplyNeed.upsert({
      where: { id },
      update: {},
      create: {
        id,
        shelterId: s.id,
        category,
        item,
        specification,
        unit,
        quantity: 24 + i * 4,
        status: "PUBLISHED",
        purpose: "示範｜收容所日常照護 / Demo shelter care",
        delivery: "示範資料，請勿寄送 / Demo only, do not ship.",
        deadline: new Date(
          new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10) +
            "T16:00:00Z",
        ),
      },
    });
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
)
  seedSupplies()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
