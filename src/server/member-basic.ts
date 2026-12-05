import { db } from "./db";
import { open } from "./adoption/private-data";
export async function basicFor(
  userId: string,
): Promise<Record<string, string>> {
  const p = await db.memberBasic.findUnique({ where: { userId } });
  return p ? open(p.encrypted) : {};
}
