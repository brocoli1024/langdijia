import { basicFields } from "@/lib/member-basic";
import { basicFor } from "@/server/member-basic";
import { exportSupplyPledges } from "@/server/supply-privacy";
import { privateHistory } from "@/lib/aftercare/history";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { open } from "@/server/adoption/private-data";
export async function GET() {
  const u = await requireUser();
  const data = await db.user.findUniqueOrThrow({
    where: { id: u.id },
    select: {
      email: true,
      name: true,
      locale: true,
      createdAt: true,
      consentAt: true,
      consentVersion: true,
      swipes: true,
      favorites: true,
      preferenceProfile: true,
      impressions: true,
      applications: {
        include: {
          journey: { include: { tasks: true } },
          photos: {
            where: { deletedAt: null },
            select: {
              id: true,
              caption: true,
              takenAt: true,
              visibility: true,
              createdAt: true,
            },
          },
          helpRequests: {
            select: {
              bodyEncrypted: true,
              replyEncrypted: true,
              createdAt: true,
              closedAt: true,
            },
          },
          attachments: { select: { kind: true, mime: true, size: true } },
        },
      },
      lifestyleProfiles: true,
      matches: true,
      donations: { omit: { providerRef: true } },
      ledger: true,
      completions: true,
      badges: true,
      games: true,
      pledges: true,
      notifications: true,
    },
  });
  const followups = await db.adoptionFollowup.findMany({
    where: { application: { userId: u.id } },
    orderBy: { dueAt: "asc" },
    select: {
      applicationId: true,
      sequence: true,
      handoffAt: true,
      dueAt: true,
      submittedAt: true,
      remindedAt: true,
      wellbeing: true,
      dietEncrypted: true,
      healthEncrypted: true,
      noteEncrypted: true,
      acknowledgedAt: true,
    },
  });
  const basic = await basicFor(u.id);
  const basicDetails = Object.fromEntries(
    basicFields
      .filter((f) => Object.hasOwn(basic, f.key))
      .map((f) => [
        f.key,
        {
          label: f.label,
          value: f.values?.[Number(basic[f.key])] ?? basic[f.key],
        },
      ]),
  );
  return Response.json(
    {
      ...data,
      basic,
      basicDetails,
      supplyPledges: await exportSupplyPledges(db, u.id),
      questions: await privateHistory(db, u.id),
      followups: followups.map(
        ({ dietEncrypted, healthEncrypted, noteEncrypted, ...row }) => ({
          ...row,
          diet: dietEncrypted ? open<string>(dietEncrypted) : null,
          health: healthEncrypted ? open<string>(healthEncrypted) : null,
          note: noteEncrypted ? open<string>(noteEncrypted) : null,
        }),
      ),
      pledges: data.pledges.map((p) => ({
        ...p,
        availability: open<string>(p.availability),
        note: p.note ? open<string>(p.note) : null,
      })),
      applications: data.applications.map((a) => ({
        ...a,
        helpRequests: a.helpRequests.map(
          ({ bodyEncrypted, replyEncrypted, ...r }) => ({
            ...r,
            body: open<string>(bodyEncrypted),
            reply: replyEncrypted ? open<string>(replyEncrypted) : null,
          }),
        ),
        answers: open(a.answers),
        reviewerNote: undefined,
      })),
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": "attachment; filename=lang-di-jia-data.json",
      },
    },
  );
}
