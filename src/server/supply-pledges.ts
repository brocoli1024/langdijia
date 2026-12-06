import { z } from "zod";
import type { Prisma, SupplyPledge } from "@prisma/client";
import {
  actor,
  audit,
  check,
  lock,
  quantity,
  text,
  totals,
  transaction,
  type Actor,
} from "./supply-needs";
import { seal } from "./adoption/private-data";
import { notify } from "./adoption/mail";
const titles: Record<string, string> = {
  RESERVED: "已認購物資 / Supplies pledged",
  SHIPPED: "物資已寄出 / Supplies shipped",
  RECEIVED: "物資已收貨 / Supplies received",
  CANCELLED: "物資認購已取消 / Pledge cancelled",
};
async function announce(
  tx: Prisma.TransactionClient,
  a: Actor,
  p: SupplyPledge,
  n: { shelterId: string; item: string },
) {
  await audit(tx, a.id, "SupplyPledge", p.id, p.status);
  const staff = await tx.user.findMany({
    where: { shelterId: n.shelterId, role: "SHELTER_STAFF" },
    select: { id: true },
  });
  for (const id of new Set([...staff.map((u) => u.id), p.userId]))
    if (id) await notify(tx, id, titles[p.status], n.item);
}
const schema = z.object({
  needId: text(128),
  requestKey: z.uuid(),
  company: text(100),
  contact: text(180),
  publicName: z.boolean().default(false),
  quantity,
  confirmed: z.literal(true),
  version: z.coerce.number().int().nonnegative().optional(),
});
export function reserve(a: Actor, input: unknown) {
  return transaction(async (tx) => {
    const { contact, confirmed, version, ...data } = schema.parse(input);
    const n = await lock(tx, data.needId);
    const u = await actor(tx, a);
    check(confirmed && u.role === "ADOPTER");
    const previous = await tx.supplyPledge.findUnique({
      where: {
        userId_requestKey: { userId: u.id, requestKey: data.requestKey },
      },
    });
    if (previous) {
      check(previous.needId === n.id);
      await tx.supplyNeed.update({
        where: { id: n.id },
        data: { version: { decrement: 1 } },
      });
      return previous;
    }
    const t = totals(n);
    check(
      (version === undefined || version === n.version - 1) &&
        t.available &&
        data.quantity <= t.remaining,
    );
    const p = await tx.supplyPledge.create({
      data: {
        ...data,
        userId: u.id,
        contactCipher: seal(contact),
        delivery: n.delivery,
      },
    });
    await announce(tx, a, p, n);
    return p;
  });
}
export function transition(
  a: Actor,
  id: string,
  action: string,
  reason?: string,
) {
  return transaction(async (tx) => {
    const key = text(128).parse(id);
    const first = await tx.supplyPledge.findUniqueOrThrow({
      where: { id: key },
      select: { needId: true },
    });
    const n = await lock(tx, first.needId);
    const p = await tx.supplyPledge.findUniqueOrThrow({ where: { id: key } });
    const u = await actor(tx, a);
    const staff = u.role === "SHELTER_STAFF" && u.shelterId === n.shelterId;
    const owner =
      u.role === "ADOPTER" && u.id === p.userId && p.status === "RESERVED";
    check(["RESERVED", "SHIPPED"].includes(p.status));
    check(
      (action === "SHIPPED" && owner) ||
        (action === "RECEIVED" && staff) ||
        (action === "CANCELLED" && (owner || staff)),
    );
    const updated = await tx.supplyPledge.update({
      where: { id: key, status: p.status },
      data: {
        status: action,
        reason:
          staff && action === "CANCELLED" ? text(300).parse(reason) : null,
      },
    });
    await announce(tx, a, updated, n);
    return updated;
  });
}
