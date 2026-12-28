"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { staff } from "@/server/staff";
import { changePhoto, manualModeration } from "@/server/photos";

function refresh(petId: string) {
  revalidatePath("/stories");
  revalidatePath("/pets/" + petId);
  revalidatePath("/me/adopted/" + petId + "/photos");
  revalidatePath("/shelter/followups");
  revalidatePath("/rehome");
  revalidatePath("/rehome/applications", "layout");
}

export async function updateVisibility(petId: string, form: FormData) {
  const owner = await requireUser();
  const changed = await changePhoto(
    owner.id,
    petId,
    String(form.get("id") || ""),
    String(form.get("visibility") || ""),
  );
  if (changed) refresh(petId);
  redirect(
    "/me/adopted/" +
      encodeURIComponent(petId) +
      "/photos?update=" +
      (changed ? "saved" : "retry") +
      "#album",
  );
}

export async function reviewPhoto(petId: string, form: FormData) {
  const actor = await staff();
  const decision = String(form.get("decision") || "");
  const confirmed = form.has("reviewed");
  const changed =
    (decision !== "approve" || confirmed) &&
    (await manualModeration.review(
      actor,
      String(form.get("id") || ""),
      decision,
      String(form.get("reason") || ""),
      form.has("suitable"),
    ));
  if (changed) refresh(petId);
  redirect(
    "/shelter/followups?photoReview=" +
      (changed ? "saved" : "retry") +
      "#shelter-albums",
  );
}
