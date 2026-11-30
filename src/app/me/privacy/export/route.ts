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
  return Response.json(
    {
      ...data,
      pledges: data.pledges.map((p) => ({
        ...p,
        availability: open<string>(p.availability),
        note: p.note ? open<string>(p.note) : null,
      })),
      applications: data.applications.map((a) => ({
        ...a,
        answers: open(a.answers),
        reviewerNote: undefined,
      })),
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": "attachment; filename=pawmatch-data.json",
      },
    },
  );
}
