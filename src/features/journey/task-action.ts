"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { setCareTask } from "@/server/journeys";

export async function saveJourneyTask(taskId: string, complete: boolean) {
  const user = await requireUser();
  if (typeof taskId !== "string" || taskId.length > 150) return false;
  const saved = await setCareTask(user.id, taskId, complete);
  if (saved) revalidatePath("/me/adopted/[petId]", "page");
  return saved;
}
