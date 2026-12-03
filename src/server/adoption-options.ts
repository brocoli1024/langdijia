import { cookies } from "next/headers";
import { db } from "./db";
import { currentUser } from "./session";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { valid, type Options } from "@/lib/adoption-options";
export async function readOptions(id?: string): Promise<Options> {
  const raw = id
    ? (
        await db.user.findUnique({
          where: { id },
          select: { adoptionOptions: true },
        })
      )?.adoptionOptions
    : (await cookies()).get("guest_options")?.value;
  try {
    const o = JSON.parse(raw || "{}");
    return valid(o) ? o : {};
  } catch {
    return {};
  }
}
export async function saveOptions(data: FormData) {
  "use server";
  const user = await currentUser();
  const o: Options = {};
  for (const [k, v] of data)
    if (!k.startsWith("$ACTION") && typeof v === "string" && v) o[k] = v;
  if (!valid(o)) throw Error("Invalid preferences");
  const raw = JSON.stringify(o);
  if (user)
    await db.user.update({
      where: { id: user.id },
      data: { adoptionOptions: raw },
    });
  else
    (await cookies()).set("guest_options", raw, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 2592000,
      secure: process.env.AUTH_URL?.startsWith("https:"),
    });
  revalidatePath("/discover");
  revalidatePath("/match");
  redirect("/discover");
}
export async function clearOptions() {
  "use server";
  await saveOptions(new FormData());
}
