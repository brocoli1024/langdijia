"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import {
  confirmMemberHandoff,
  scheduleHandoff,
  sendHandoffMessage,
} from "@/server/handoff";

function safeReturnTarget(raw: FormDataEntryValue | null, id: string): string {
  const encodedId = encodeURIComponent(id);
  const rehomePath = `/rehome/applications/${encodedId}`;
  if (raw === "/me/applications") return "/me/applications";
  if (raw === rehomePath) return rehomePath;
  return "/me/applications";
}

function redirectWithFeedback(
  target: string,
  id: string,
  code: string,
): never {
  const encodedId = encodeURIComponent(id);
  const params = new URLSearchParams({ handoff: code });
  if (target === "/me/applications") {
    params.set("case", id);
  }
  redirect(`${target}?${params.toString()}#handoff-${encodedId}`);
}

function refreshHandoffPaths(id: string, petId?: string) {
  revalidatePath("/me/applications");
  revalidatePath("/rehome");
  revalidatePath(`/rehome/applications/${id}`);
  if (petId) {
    revalidatePath("/me/followups");
    revalidatePath(`/me/adopted/${petId}`);
    revalidatePath(`/me/adopted/${petId}/photos`);
    revalidatePath(`/pets/${petId}`);
  }
}

export async function postHandoffMessage(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const target = safeReturnTarget(form.get("returnTo"), id);
  const result = await sendHandoffMessage(
    user,
    id,
    form.get("message"),
    form.get("revision"),
  );
  refreshHandoffPaths(id, result.ok ? result.petId : undefined);
  redirectWithFeedback(target, id, result.ok ? "message_saved" : result.reason);
}

export async function updateHandoffSchedule(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const target = safeReturnTarget(form.get("returnTo"), id);
  const result = await scheduleHandoff(
    user,
    id,
    form.get("scheduledAt"),
    form.get("location"),
    form.get("revision"),
  );
  refreshHandoffPaths(id, result.ok ? result.petId : undefined);
  redirectWithFeedback(
    target,
    id,
    result.ok ? "schedule_saved" : result.reason,
  );
}

export async function confirmMemberHandoffAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const target = safeReturnTarget(form.get("returnTo"), id);
  const result = await confirmMemberHandoff(user, id, form.get("revision"));
  refreshHandoffPaths(id, result.ok ? result.petId : undefined);
  redirectWithFeedback(
    target,
    id,
    result.ok ? (result.completed ? "completed" : "confirmed") : result.reason,
  );
}
