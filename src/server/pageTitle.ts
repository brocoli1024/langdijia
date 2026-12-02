import { language } from "./language";
export function pageTitle(zh: string, en: string) {
  return async function generateMetadata() {
    return { title: { absolute: (await language())(zh, en) + " | 浪抵家" } };
  };
}
