"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { saveNeed, closeNeed } from "@/server/supply-needs";
import { reserve, transition } from "@/server/supply-pledges";
export async function submit(f: FormData) {
  const u = await requireUser(),
    data = Object.fromEntries(f),
    id = String(data.id);
  const home =
    u.role === "SHELTER_STAFF" ? "/shelter/supplies" : "/me/sponsorships";
  try {
    switch (data.op) {
      case "save":
        await saveNeed(u, data);
        break;
      case "close":
        await closeNeed(u, id);
        break;
      case "reserve":
        await reserve(u, {
          ...data,
          confirmed: data.confirmed === "on",
          publicName: data.publicName === "on",
        });
        break;
      default:
        await transition(u, id, String(data.op), String(data.reason ?? ""));
    }
  } catch {
    redirect(
      (data.op === "reserve"
        ? "/sponsorship/" + encodeURIComponent(String(data.needId))
        : home) + "?error=1",
    );
  }
  revalidatePath("/sponsorship", "layout");
  revalidatePath("/me/sponsorships");
  revalidatePath("/shelter/supplies");
  redirect(home + "?saved=1");
}
