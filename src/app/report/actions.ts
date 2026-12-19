"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { allow } from "@/server/rate";
import { submitContentReport } from "@/server/platform";

export async function createReportAction(formData: FormData) {
  const user = await requireUser();
  const targetType = String(formData.get("targetType") ?? "");
  const targetId = String(formData.get("targetId") ?? "").trim();
  const petId = String(formData.get("petId") ?? "").trim();

  const backQuery = new URLSearchParams();
  if (targetType === "PET" || targetType === "USER") {
    backQuery.set("type", targetType);
  }
  if (targetId) backQuery.set("targetId", targetId);
  if (petId) backQuery.set("petId", petId);

  if (!allow("report:" + user.id, 10, 300_000)) {
    backQuery.set("error", "RATE_LIMITED");
    redirect("/report?" + backQuery.toString());
  }

  const result = await submitContentReport(user.id, {
    targetType,
    targetId,
    category: formData.get("category"),
    reason: formData.get("reason"),
  });

  revalidatePath("/report");
  revalidatePath("/admin/ops");
  revalidatePath("/admin");

  backQuery.set(result.ok ? "ok" : "error", result.code);
  redirect("/report?" + backQuery.toString());
}
