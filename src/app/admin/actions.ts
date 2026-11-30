"use server";
import { admin } from "@/server/staff";
import { db } from "@/server/db";
import { z } from "zod";
import { revalidatePath } from "next/cache";
export async function configure(f: FormData) {
  const u = await admin(),
    kind = z.enum(["task", "quiz", "flag", "staff"]).parse(f.get("kind")),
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
      await tx.user.updateMany({
        where: { id, role: { not: "ADMIN" } },
        data: { role: "SHELTER_STAFF", shelterId },
      });
    } else {
      const key = z.literal("SPONSOR_REDEMPTION_ENABLED").parse(id);
      await tx.featureFlag.upsert({
        where: { key },
        create: { key, value: String(f.has("active")) },
        update: { value: String(f.has("active")) },
      });
    }
    await tx.auditLog.create({
      data: { actorId: u.id, entity: kind, entityId: id, action: "CONFIGURE" },
    });
  });
  revalidatePath("/admin");
}
