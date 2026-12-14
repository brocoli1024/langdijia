import { readFileSync, writeFileSync } from "node:fs";
const schema = readFileSync("prisma/schema.prisma", "utf8");
if (!schema.includes('provider = "sqlite"'))
  throw new Error("Unexpected datasource");
writeFileSync(
  "prisma/postgres/schema.prisma",
  schema.replace('provider = "sqlite"', 'provider = "postgresql"'),
);
