"use server";
import { organizationFilter } from "@/server/session";
import { admin } from "@/server/staff";
import { db } from "@/server/db";
import { z } from "zod";
import { revalidatePath } from "next/cache";
export async function configure(f: FormData) {
  const u = await admin(),
    kind = z.enum(["task", "quiz", "staff"]).parse(f.get("kind")),
    id = z.string().min(1).max(120).parse(f.get("id"));
  await db.$transaction(async (tx) => {
    if (kind === "task") {
      await tx.task.update({
        where: { id },
        data: {
          active: f.has("active"),
          rewardPoints: z.coerce
            .number()
            .int()
            .min(1)
            .max(200)
            .parse(f.get("reward")),
        },
      });
    } else if (kind === "quiz") {
      const answer = z.coerce.number().int().min(0).parse(f.get("answer")),
        q = await tx.quizQuestion.findUniqueOrThrow({ where: { id } });
      if (answer >= JSON.parse(q.options).length) throw Error("選項不存在");
      await tx.quizQuestion.update({
        where: { id },
        data: {
          question: z.string().min(1).max(300).parse(f.get("question")),
          answerIndex: answer,
        },
      });
    } else if (kind === "staff") {
      const shelterId = z.string().min(1).parse(f.get("shelterId"));
      const target = await tx.user.findFirstOrThrow({
        where: {
          id,
          role: { not: "ADMIN" },
          email: { not: { endsWith: ".invalid" } },
        },
        select: { role: true, shelterId: true },
      });
      await tx.shelter.findFirstOrThrow({
        where: {
          id: shelterId,
          ...organizationFilter,
          ...(f.get("access") === "revoke" ? {} : { disabledAt: null }),
        },
        select: { id: true },
      });
      const key = { userId: id, shelterId };
      if (f.get("access") === "revoke") {
        await tx.shelterGrant.deleteMany({ where: key });
      } else if (target.role === "SHELTER_STAFF" && target.shelterId) {
        if (target.shelterId !== shelterId)
          await tx.shelterGrant.upsert({
            where: { userId_shelterId: key },
            create: key,
            update: {},
          });
      } else {
        await tx.user.update({
          where: { id },
          data: { role: "SHELTER_STAFF", shelterId },
        });
      }
    }
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: kind,
        entityId: id,
        action: "CONFIGURE",
        ...(kind === "staff"
          ? {
              meta: JSON.stringify({
                shelterId: f.get("shelterId"),
                access: f.get("access") === "revoke" ? "revoke" : "grant",
              }),
            }
          : {}),
      },
    });
  });
  revalidatePath("/admin");
}
