"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { staff } from "@/server/staff";
import { parseFilters } from "@/lib/followup-report";
import {
  remind,
  acknowledgeFollowup,
  submitFollowup,
} from "@/server/followups";

const idField = z.string().min(1).max(150);
const updateFields = z.object({
  id: idField,
  wellbeing: z.enum(["DOING_WELL", "SETTLING_IN", "NEEDS_SUPPORT"]),
  diet: z.string().trim().max(500),
  health: z.string().trim().max(500),
  needsHelp: z.boolean(),
  note: z.string().trim().max(2000),
});
function refreshLists() {
  revalidatePath("/me/followups");
  revalidatePath("/shelter/followups");
}
export async function sendUpdate(form: FormData) {
  const user = await requireUser();
  const fields = updateFields.safeParse({
    id: form.get("id"),
    wellbeing: form.get("wellbeing"),
    diet: form.get("diet") ?? "",
    health: form.get("health") ?? "",
    needsHelp: form.has("needsHelp"),
    note: form.get("note") ?? "",
  });
  if (!fields.success) redirect("/me/followups?result=invalid");
  const { id, ...report } = fields.data;
  const result = await submitFollowup(user, id, report);
  if (result.ok) {
    refreshLists();
    if (form.has("addPhoto")) {
      const report = await db.adoptionFollowup.findFirstOrThrow({
        where: { id, application: { userId: user.id } },
        select: { application: { select: { petId: true } } },
      });
      redirect(
        "/me/adopted/" +
          encodeURIComponent(report.application.petId) +
          "/photos?followup=" +
          encodeURIComponent(id),
      );
    }
  }
  redirect(
    "/me/followups?result=" +
      encodeURIComponent(result.ok ? "sent" : result.reason),
  );
}
export async function markReviewed(form: FormData) {
  const reviewer = await staff();
  const id = idField.safeParse(form.get("id"));
  if (!id.success) redirect("/shelter/followups?result=invalid");
  const result = await acknowledgeFollowup(reviewer, id.data);
  if (result.ok) refreshLists();
  redirect(
    "/shelter/followups?result=" +
      encodeURIComponent(result.ok ? "reviewed" : result.reason),
  );
}

export async function remindOwner(form: FormData) {
  const actor = await staff();
  const id = idField.safeParse(form.get("id"));
  let filters;
  try {
    filters = parseFilters(Object.fromEntries(form));
  } catch {
    redirect("/shelter/followups?result=invalid");
  }
  const outcome = id.success
    ? await remind(actor, id.data)
    : ({ ok: false, reason: "invalid" } as const);
  if (outcome.ok) {
    refreshLists();
    revalidatePath("/me");
  }
  redirect(
    "/shelter/followups?" +
      new URLSearchParams({
        ...filters,
        result: outcome.ok ? "reminded" : outcome.reason,
      }),
  );
}
