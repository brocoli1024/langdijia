import { cookies } from "next/headers";
import zh from "../../messages/zh-TW.json";
import en from "../../messages/en.json";

export async function siteLanguage() {
  const english = (await cookies()).get("NEXT_LOCALE")?.value === "en";
  return { locale: english ? "en" : "zh-TW", m: english ? en : zh };
}
