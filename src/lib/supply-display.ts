import { display } from "./display";
type T = (zh: string, en: string) => string;
const examples = new Set([
  "成貓乾糧 / Adult cat food",
  "棉毛巾 / Cotton towels",
  "垃圾袋 / Bin bags",
  "袋 / bags",
  "條 / towels",
  "卷 / rolls",
  "示範｜收容所日常照護 / Demo shelter care",
  "示範資料，請勿寄送 / Demo only, do not ship.",
]);
export function supplyText(t: T, id: string, value: string) {
  if (!id.startsWith("demo-supply-") || !examples.has(value)) return value;
  const [zh, en] = value.split(" / ");
  return t(zh, en);
}
export function shelterText(t: T, s: { name: string; isDemo: boolean }) {
  return s.isDemo ? display(s.name, t("zh", "en") === "en") : s.name;
}
