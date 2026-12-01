"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { staff } from "@/server/staff";
import { allow } from "@/server/rate";
import { createHelp, respondHelp } from "@/server/journey-help";
import { db } from "@/server/db";

export async function requestHelp(data: FormData) {
  const u = await requireUser();
  const id = String(data.get("applicationId") || "");
  const journey = await db.adoptionJourney.findFirst({
    where: { applicationId: id, application: { userId: u.id } },
  });
  if (!journey) redirect("/me/followups");
  const href = "/me/adopted/" + encodeURIComponent(journey.petId);
  const ok =
    allow("journey-help:" + u.id, 8) &&
    (await createHelp(u, id, String(data.get("message") || "")));
  revalidatePath(href);
  revalidatePath("/shelter/followups");
  redirect(href + "?help=" + (ok ? "sent" : "retry") + "#journey-help");
}
export async function replyHelp(data: FormData) {
  const u = await staff();
  const ok = await respondHelp(
    u,
    String(data.get("id") || ""),
    String(data.get("reply") || ""),
    data.get("close") === "on",
  );
  revalidatePath("/shelter/followups");
  revalidatePath("/me/adopted/[petId]", "page");
  redirect(
    "/shelter/followups?help=" + (ok ? "sent" : "retry") + "#journey-help",
  );
}
