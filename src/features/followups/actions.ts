"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { staff } from "@/server/staff";
import { acknowledgeFollowup, submitFollowup } from "@/server/followups";

const idField = z.string().min(1).max(150);
const updateFields = z.object({
  id: idField,
  wellbeing: z.enum(["DOING_WELL", "SETTLING_IN", "NEEDS_SUPPORT"]),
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
    note: form.get("note") ?? "",
  });
  if (!fields.success) redirect("/me/followups?result=invalid");
  const { id, wellbeing, note } = fields.data;
  const result = await submitFollowup(user, id, { wellbeing, note });
  if (result.ok) refreshLists();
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
