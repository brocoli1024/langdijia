import { cookies } from "next/headers";
import type { Lang } from "./fields";
export async function formLocale(): Promise<Lang> {
  return (await cookies()).get("NEXT_LOCALE")?.value === "en" ? "en" : "zh-TW";
}
