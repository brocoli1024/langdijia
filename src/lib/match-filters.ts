import type { Options } from "./adoption-options";
import { display } from "./display";
export function matchFilters(o: Options, en: boolean) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const names: Record<string, string> = {
    CAT: t("貓", "Cat"),
    DOG: t("狗", "Dog"),
    M: t("公", "Male"),
    F: t("母", "Female"),
    baby: t("幼年", "Baby"),
    young: t("青年", "Young"),
    adult: t("成年", "Adult"),
    senior: t("熟齡", "Senior"),
  };
  const sizes: Record<string, string> = {
    S: t("小型", "Small"),
    M: t("中型", "Medium"),
    L: t("大型", "Large"),
  };
  return [
    names[o.species],
    names[o.sex],
    sizes[o.size],
    names[o.age],
    o.city && !o.cross && display(o.city, en),
    o.fixed && t("已絕育", "Neutered"),
    o.excludeCare && t("排除特殊照護", "No special care"),
    o.children && t("可與幼兒相處", "Child friendly"),
    o.animals && t("可與其他寵物相處", "Pet friendly"),
  ]
    .filter(Boolean)
    .join(" · ");
}
