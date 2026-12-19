"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { admin } from "@/server/staff";
import {
  publishAnnouncement,
  reviewContentReport,
  saveShelter,
  setMemberSuspension,
  setPetModeration,
  setShelterDisabled,
  unpublishAnnouncement,
  type PlatformActionResult,
} from "@/server/platform";

function finish(tab: string, result: PlatformActionResult): never {
  revalidatePath("/admin");
  revalidatePath("/admin/ops");
  if (tab === "announcements") revalidatePath("/", "layout");
  if (tab === "pets" || tab === "shelters") {
    revalidatePath("/filter");
    revalidatePath("/discover");
    revalidatePath("/me");
  }
  const key = result.ok ? "ok" : "error";
  redirect(
    `/admin/ops?tab=${encodeURIComponent(tab)}&${key}=${encodeURIComponent(result.code)}`,
  );
}

export async function memberStatusAction(formData: FormData) {
  const actor = await admin();
  const result = await setMemberSuspension(actor.id, {
    userId: formData.get("userId"),
    action: formData.get("action"),
    reason: formData.get("reason"),
    confirm: formData.get("confirm"),
  });
  finish("members", result);
}

export async function saveShelterAction(formData: FormData) {
  const actor = await admin();
  const idRaw = String(formData.get("id") ?? "").trim();
  const result = await saveShelter(actor.id, {
    ...(idRaw ? { id: idRaw } : {}),
    name: formData.get("name"),
    city: formData.get("city"),
    district: formData.get("district") ?? "",
    contactEmail: formData.get("contactEmail"),
    phone: formData.get("phone"),
    description: formData.get("description"),
  });
  finish("shelters", result);
}

export async function shelterStatusAction(formData: FormData) {
  const actor = await admin();
  const result = await setShelterDisabled(actor.id, {
    shelterId: formData.get("shelterId"),
    action: formData.get("action"),
    reason: formData.get("reason"),
    confirm: formData.get("confirm"),
  });
  finish("shelters", result);
}

export async function petModerationAction(formData: FormData) {
  const actor = await admin();
  const result = await setPetModeration(actor.id, {
    petId: formData.get("petId"),
    action: formData.get("action"),
    reason: formData.get("reason"),
    confirm: formData.get("confirm"),
  });
  finish("pets", result);
}

export async function reviewReportAction(formData: FormData) {
  const actor = await admin();
  const result = await reviewContentReport(actor.id, {
    reportId: formData.get("reportId"),
    decision: formData.get("decision"),
    resolutionNote: formData.get("resolutionNote"),
    confirm: formData.get("confirm"),
  });
  finish("reports", result);
}

export async function publishAnnouncementAction(formData: FormData) {
  const actor = await admin();
  const result = await publishAnnouncement(actor.id, {
    titleZh: formData.get("titleZh"),
    titleEn: formData.get("titleEn"),
    bodyZh: formData.get("bodyZh"),
    bodyEn: formData.get("bodyEn"),
    severity: formData.get("severity"),
  });
  finish("announcements", result);
}

export async function unpublishAnnouncementAction(formData: FormData) {
  const actor = await admin();
  const result = await unpublishAnnouncement(actor.id, {
    announcementId: formData.get("announcementId"),
    reason: formData.get("reason"),
    confirm: formData.get("confirm"),
  });
  finish("announcements", result);
}
