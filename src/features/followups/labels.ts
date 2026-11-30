import zh from "../../../messages/followups.zh-TW.json";
import en from "../../../messages/followups.en.json";
import type { Lang } from "@/features/forms/fields";
export function followupLabels(lang: Lang) {
  return lang === "en" ? en : zh;
}
