import { z } from "zod";
export type Data = Record<string, string>;
export type Field = {
  key: string;
  label: string;
  max?: number;
  required?: boolean;
  choices?: Record<string, string>;
};
export const groups: { title: string; fields: Field[] }[] = [
  {
    title: "晶片與送養人|Microchip and provider",
    fields: [
      {
        key: "chip",
        label: "動物晶片狀態|Microchip status",
        required: true,
        choices: {
          known: "有晶片，知道號碼|Known number",
          forgot: "有晶片，忘記號碼|Number forgotten",
          none: "沒有晶片|No chip",
        },
      },
      {
        key: "chipNumber",
        label: "晶片號碼（不公開）|Chip number (private)",
        max: 30,
      },
      { key: "name", label: "寵物名稱|Pet name", required: true, max: 60 },
      {
        key: "provider",
        label: "送養者類型|Provider",
        choices: {
          PERSON: "個人送養者|Individual",
          SHELTER: "收容所|Shelter",
          FOSTER: "中途之家|Foster",
          RESCUER: "愛媽愛爸|Rescuer",
        },
      },
    ],
  },
  {
    title: "送養與參觀資訊|Visits and contact",
    fields: [
      {
        key: "city",
        label: "所在縣市|City or county",
        required: true,
        max: 24,
      },
      { key: "place", label: "送養地點名稱|Meeting place", max: 120 },
      { key: "address", label: "詳細地址|Street address", max: 255 },
      { key: "publish", label: "同意公開詳細地址|Publish my street address" },
      {
        key: "phone",
        label: "公開聯絡電話|Public phone",
        required: true,
        max: 30,
      },
      {
        key: "visit",
        label: "可參觀或聯絡時間|Visiting or contact hours",
        required: true,
        max: 150,
      },
      { key: "notes", label: "預約或參觀須知|Visit instructions", max: 500 },
    ],
  },
  {
    title: "毛孩資料|Pet details",
    fields: [
      {
        key: "species",
        label: "種類|Species",
        required: true,
        choices: { CAT: "貓|Cat", DOG: "狗|Dog" },
      },
      { key: "breed", label: "品種|Breed", max: 100 },
      { key: "color", label: "毛色|Coat colour", max: 100 },
      { key: "months", label: "年齡（月齡）|Age in months", max: 3 },
      {
        key: "sex",
        label: "性別|Sex",
        choices: { M: "公|Male", F: "母|Female" },
      },
      {
        key: "health",
        label: "健康狀況|Health",
        choices: {
          well: "健康|Healthy",
          care: "需要特殊照護|Special care",
          treatment: "治療中|In treatment",
        },
      },
      {
        key: "size",
        label: "體型|Size",
        choices: { S: "小型|Small", M: "中型|Medium", L: "大型|Large" },
      },
      { key: "personality", label: "寵物性格|Personality", max: 100 },
      {
        key: "fixed",
        label: "是否絕育|Spayed or neutered",
        choices: { yes: "已絕育|Yes", no: "未絕育|No" },
      },
      { key: "care", label: "特殊照護與生活習慣|Care and habits", max: 1000 },
      {
        key: "terms",
        label: "送養條件與領養注意事項|Adoption requirements",
        max: 1000,
      },
      {
        key: "reason",
        label: "送養原因（供審核）|Reason (private review)",
        required: true,
        max: 500,
      },
      {
        key: "intro",
        label: "寵物簡介|Introduction",
        required: true,
        max: 1500,
      },
    ],
  },
];
export const fields = groups.flatMap((g) => g.fields);
export const listing = z
  .object(
    Object.fromEntries(
      fields.map((f) => [
        f.key,
        z
          .string()
          .trim()
          .max(f.max ?? 40)
          .default("")
          .refine((v) =>
            !v
              ? !f.required
              : f.key === "publish"
                ? v === "on"
                : !f.choices || Object.hasOwn(f.choices, v),
          ),
      ]),
    ),
  )
  .refine(
    (a) => a.chip !== "known" || /^[a-zA-Z0-9-]{5,30}$/.test(a.chipNumber),
  )
  .refine(
    (a) =>
      /^[+0-9() #.-]+$/.test(a.phone) && a.phone.replace(/\D/g, "").length >= 6,
  )
  .refine((a) => !a.months || (/^\d+$/.test(a.months) && +a.months <= 480));
export function publicContact(a: Data) {
  return {
    city: a.city,
    place: a.place,
    address: a.publish === "on" ? a.address : "",
    phone: a.phone,
    visit: a.visit,
    notes: a.notes,
  };
}
export const translate = (s: string, en: boolean) =>
  s.split("|")[en ? 1 : 0] || s.split("|")[0];
export const mediaUrl = (id: string) => "/api/rehoming/" + id;
