"use server";
import { redirect, notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { publicShelterFilter } from "@/server/shelter-filter";
import { db } from "@/server/db";
import { seal } from "@/server/adoption/private-data";
import { notify, mail } from "@/server/adoption/mail";
export async function pledge(fd: FormData) {
  const u = await requireUser();
  const a = z
    .object({
      shelterId: z.string().max(160),
      kind: z.enum(["VOLUNTEER", "FOSTER"]),
      availability: z.string().trim().min(1).max(200),
      note: z.string().max(1000),
    })
    .parse(Object.fromEntries(fd));
  const messages = await db.$transaction(async (tx) => {
    const s = await tx.shelter.findFirst({
      where: { id: a.shelterId, ...publicShelterFilter },
      select: { id: true },
    });
    if (!s) return null;
    await tx.volunteerPledge.create({
      data: {
        ...a,
        shelterId: s.id,
        userId: u.id,
        availability: seal(a.availability),
        note: seal(a.note),
      },
    });
    const staff = await tx.user.findMany({
      where: { shelterId: s.id, role: "SHELTER_STAFF" },
    });
    return Promise.all(
      staff.map((st) =>
        notify(
          tx,
          st.id,
          "志工意願 · Volunteer pledge",
          "您有新的志工或中途意願。 A volunteer pledge has arrived.",
        ),
      ),
    );
  });
  if (!messages) notFound();
  await Promise.all(messages.map((n) => mail.deliver(n.id)));
  redirect("/volunteer?sent=1");
}
