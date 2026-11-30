import en from "../../../messages/shelter.en.json";
import zh from "../../../messages/shelter.zh-TW.json";
import { formLocale } from "../forms/locale";
export async function shelterLabels() {
  const locale = await formLocale();
  return { m: locale === "en" ? en : zh, locale };
}
export type ShelterLabels = typeof en;
