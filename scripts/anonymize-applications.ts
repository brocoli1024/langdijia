import { PrismaClient } from "@prisma/client";
import { purgeExpiredApplications } from "../src/server/adoption/purge";
const db = new PrismaClient();
purgeExpiredApplications(db).finally(() => db.$disconnect());
