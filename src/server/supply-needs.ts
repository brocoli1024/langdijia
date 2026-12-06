import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
export type Actor = { id: string };
export const categories = ["FOOD", "CARE", "CLEANING", "OTHER"] as const;
export const text = (max: number) => z.string().trim().min(1).max(max);
export const quantity = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number),
  ])
  .pipe(z.number().int().positive().max(1000000));
export function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid supply operation");
}
export function deadline(day: string) {
  return new Date(
    Date.parse(z.iso.date().parse(day) + "T00:00:00+08:00") + 86400000,
  );
}
export function lastDay(end: Date) {
  return new Date(+end - 86400000 + 28800000).toISOString().slice(0, 10);
}
export async function transaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let i = 0; ; i++)
    try {
      return await db.$transaction(fn, { timeout: 12000 });
    } catch (e) {
      if (
        i >= 2 ||
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        !["P1008", "P2028", "P2034"].includes(e.code)
      )
        throw e;
    }
}
export async function actor(tx: Prisma.TransactionClient, a: Actor) {
  return tx.user.findUniqueOrThrow({
    where: { id: text(128).parse(a?.id) },
    select: { id: true, role: true, shelterId: true },
  });
}
export async function organization(tx: Prisma.TransactionClient, a: Actor) {
  const u = await actor(tx, a);
  check(u.role === "SHELTER_STAFF" && u.shelterId);
  return u.shelterId;
}
export const counts = { select: { quantity: true, status: true } };
export function totals(n: {
  quantity: number;
  status: string;
  deadline: Date;
  pledges: { quantity: number; status: string }[];
}) {
  let committed = 0,
    received = 0;
  for (const p of n.pledges) {
    if (p.status !== "CANCELLED") committed += p.quantity;
    if (p.status === "RECEIVED") received += p.quantity;
  }
  const remaining = n.quantity - committed;
  const expired = +n.deadline <= Date.now();
  return {
    committed,
    received,
    remaining,
    expired,
    available: n.status === "PUBLISHED" && !expired && remaining > 0,
  };
}
export async function lock(
  tx: Prisma.TransactionClient,
  id: string,
  version?: number,
) {
  const result = await tx.supplyNeed.updateMany({
    where: { id, version },
    data: { version: { increment: 1 } },
  });
  check(result.count === 1);
  return tx.supplyNeed.findUniqueOrThrow({
    where: { id },
    include: { pledges: counts },
  });
}
export const audit = (
  tx: Prisma.TransactionClient,
  actorId: string,
  entity: string,
  entityId: string,
  action: string,
) => tx.auditLog.create({ data: { actorId, entity, entityId, action } });
const schema = z.object({
  id: text(128).optional(),
  version: z.coerce.number().int().nonnegative().optional(),
  item: text(80),
  category: z.enum(categories),
  specification: text(240),
  unit: text(16),
  quantity,
  purpose: text(500),
  deadline: z.iso.date().transform(deadline),
  delivery: text(600),
  status: z.enum(["DRAFT", "PUBLISHED"]),
});
export function saveNeed(a: Actor, input: unknown) {
  return transaction(async (tx) => {
    const { id, version, ...data } = schema.parse(input);
    const old = id ? await lock(tx, id, version) : null;
    const shelterId = await organization(tx, a);
    check(+data.deadline > Date.now());
    if (old) {
      check(
        version !== undefined &&
          old.shelterId === shelterId &&
          old.status !== "CLOSED" &&
          (old.status === "DRAFT" || data.status === "PUBLISHED"),
      );
      check(data.quantity >= totals(old).committed);
      if (old.pledges.length)
        check(
          old.item === data.item &&
            old.unit === data.unit &&
            old.specification === data.specification,
        );
    }
    const n = id
      ? await tx.supplyNeed.update({ where: { id }, data })
      : await tx.supplyNeed.create({ data: { ...data, shelterId } });
    await audit(
      tx,
      a.id,
      "SupplyNeed",
      n.id,
      id ? "EDIT_" + data.status : "CREATE_" + data.status,
    );
    return n;
  });
}
export function closeNeed(a: Actor, id: string) {
  return transaction(async (tx) => {
    const n = await lock(tx, text(128).parse(id));
    check(
      n.shelterId === (await organization(tx, a)) && n.status === "PUBLISHED",
    );
    await tx.supplyNeed.update({ where: { id }, data: { status: "CLOSED" } });
    await audit(tx, a.id, "SupplyNeed", id, "CLOSE");
  });
}
export function staffNeeds(a: Actor) {
  return transaction(async (tx) =>
    tx.supplyNeed.findMany({
      where: { shelterId: await organization(tx, a) },
      include: { pledges: { orderBy: { createdAt: "desc" } } },
      orderBy: { createdAt: "desc" },
    }),
  );
}
export function publicNeeds(
  shelterId?: string,
  category?: string,
  id?: string,
) {
  return db.supplyNeed.findMany({
    where: { status: "PUBLISHED", shelterId, category, id },
    include: {
      shelter: { select: { name: true, isDemo: true } },
      pledges: counts,
    },
    orderBy: { deadline: "asc" },
  });
}
