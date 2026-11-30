import { siteLanguage } from "../../components/site-messages";
import en from "../../../messages/play.en.json";
import zh from "../../../messages/play.zh-TW.json";
export type PlayLabels = typeof en;
export async function playLabels() {
  const { locale } = await siteLanguage();
  return { m: locale === "en" ? en : zh, locale };
}
