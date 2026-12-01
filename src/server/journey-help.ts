import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { open, seal } from "./adoption/private-data";
import { mail, notify } from "./adoption/mail";

type Actor = { id: string; role: string; shelterId: string | null };
export async function createHelp(
  user: Actor,
  applicationId: string,
  body: string,
) {
  const message = body.trim();
  if (!message || message.length > 2000) return false;
  const ids = await db.$transaction(async (tx) => {
    const journey = await tx.adoptionJourney.findFirst({
      where: { applicationId, application: { userId: user.id } },
    });
    if (!journey) return null;
    await tx.helpRequest.create({
      data: { applicationId, bodyEncrypted: seal(message) },
    });
    const staff = await tx.user.findMany({
      where: { role: "SHELTER_STAFF", shelterId: journey.shelterId },
      select: { id: true },
    });
    const notices = [];
    for (const member of staff)
      notices.push(
        (
          await notify(
            tx,
            member.id,
            "領養人需要協助 / Help requested",
            "請至 /shelter/followups 查看求助。 A new request is ready to review.",
          )
        ).id,
      );
    return notices;
  });
  if (!ids) return false;
  await Promise.allSettled(ids.map((id) => mail.deliver(id)));
  return true;
}
export async function respondHelp(
  user: Actor,
  id: string,
  reply: string,
  close: boolean,
) {
  if (
    user.role !== "SHELTER_STAFF" ||
    !user.shelterId ||
    reply.trim().length > 2000
  )
    return false;
  const scope = {
    id,
    closedAt: null,
    application: { journey: { shelterId: user.shelterId } },
  };
  const result = await db.$transaction(async (tx) => {
    const row = await tx.helpRequest.findFirst({
      where: scope,
      include: { application: { select: { userId: true, petId: true } } },
    });
    if (!row || (!reply.trim() && !(close && row.replyEncrypted))) return null;
    const now = new Date();
    const changed = await tx.helpRequest.updateMany({
      where: scope,
      data: {
        ...(reply.trim()
          ? { replyEncrypted: seal(reply.trim()), repliedAt: now }
          : {}),
        ...(close ? { closedAt: now } : {}),
      },
    });
    if (!changed.count || !row.application.userId) return null;
    return notify(
      tx,
      row.application.userId,
      "收容所已回覆 / Shelter response",
      "請至 /me/adopted/" +
        row.application.petId +
        " 查看求助進度。 Check your adoption journey.",
    );
  });
  if (!result) return false;
  await mail.deliver(result.id).catch(() => {});
  return true;
}
export async function helpItems(user: Actor, applicationId?: string) {
  let scope: Prisma.HelpRequestWhereInput;
  if (applicationId)
    scope = { applicationId, application: { userId: user.id } };
  else if (user.role === "SHELTER_STAFF" && user.shelterId)
    scope = { application: { journey: { shelterId: user.shelterId } } };
  else return [];
  const rows = await db.helpRequest.findMany({
    where: scope,
    include: {
      application: { select: { journey: { select: { petName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    pet: r.application.journey?.petName,
    closed: r.closedAt,
    at: r.createdAt,
    body: open<string>(r.bodyEncrypted),
    reply: r.replyEncrypted ? open<string>(r.replyEncrypted) : null,
  }));
}
