import {
  assessResponseQuality,
  isMeaningfulFuturePlan,
} from "../../lib/adoption/quality";
import { SCENARIO_FIELDS } from "../../lib/adoption/scenarios";
export type Lang = "zh-TW" | "en";
export type Pair = readonly [string, string];
export interface Field {
  key: string;
  label: Pair;
  values?: readonly Pair[];
  input?: "text" | "tel" | "email" | "textarea" | "checkbox" | "number";
  optional?: boolean;
}
export interface Group {
  title: Pair;
  fields: Field[];
}
export const tr = (s: Pair, lang: Lang) => s[lang === "en" ? 1 : 0];
export const yesNo: Pair[] = [
  ["否", "No"],
  ["是", "Yes"],
];
export const scale: Pair[] = [
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5"],
];
export function select(
  key: string,
  zh: string,
  en: string,
  values: readonly Pair[] = yesNo,
  optional = false,
): Field {
  return {
    key,
    label: [zh, en],
    values,
    ...(optional ? { optional: true } : {}),
  };
}
export function input(
  key: string,
  zh: string,
  en: string,
  type: Field["input"] = "text",
  optional = false,
): Field {
  return { key, label: [zh, en], input: type, optional };
}
export function group(zh: string, en: string, ...fields: Field[]): Group {
  return { title: [zh, en], fields };
}
export const agreements: Pair[] = [
  ["終身照顧", "Provide lifelong care"],
  ["依規定絕育", "Arrange neutering"],
  ["辦理晶片與登記", "Microchip and register"],
  ["定期疫苗與預防", "Arrange preventive care"],
  ["安全室內照護與外出", "Use safe housing and transport"],
  ["接受近況回報與家訪", "Agree to updates and home visits"],
  ["不繁殖或買賣", "No breeding or trading"],
];
export const applicationGroups: Group[] = [
  group(
    "資格快篩",
    "Eligibility",
    select("adult", "已滿 18 歲", "I am at least 18"),
    select("housing", "住處允許養寵物", "My home allows pets"),
    select("updates", "願意定期回報近況", "I agree to follow-up updates"),
  ),
  group(
    "領養問答",
    "Adoption interview",
    input(
      "motivation",
      "為什麼想領養這隻毛孩？",
      "Why would you like to adopt this pet?",
      "textarea",
    ),
    input(
      "behavior",
      "若毛孩亂尿尿或破壞家具，你會如何處理？",
      "How would you handle accidents or damaged furniture?",
      "textarea",
    ),
    input(
      "routine",
      "你會怎麼安排每天的陪伴與照護？",
      "How will you arrange daily care and companionship?",
      "textarea",
    ),
    ...(
      [
        [
          "changes",
          "五年內的生活變動",
          "What changes do you expect in five years?",
        ],
        ["ill", "生病時的照顧安排", "Who could help during illness?"],
        [
          "adjust",
          "如何陪伴適應新家的毛孩？",
          "How will you support adjustment?",
        ],
        [
          "cost",
          "突發醫療需要如何處理？",
          "How would you handle unexpected care?",
        ],
        ["backup", "無法親自照顧時的後援", "Who can provide backup care?"],
      ] as const
    ).map(([k, z, e]) => input(k, z, e, "textarea")),
  ),
  group(
    "基本資料",
    "Contact details",
    input("name", "姓名", "Name"),
    select("age", "年齡區間", "Age range", [
      ["18–29", "18–29"],
      ["30–59", "30–59"],
      ["60+", "60+"],
    ]),
    input("phone", "聯絡電話", "Telephone", "tel"),
    input("email", "電子郵件", "Email", "email"),
    input("city", "縣市", "City"),
    input("district", "行政區", "District"),
    input(
      "consent",
      "同意依隱私權政策使用本次申請資料",
      "I consent to use of these details for this application",
      "checkbox",
    ),
  ),
  group(
    "家庭成員",
    "Household",
    input(
      "people",
      "同住人數（含自己）",
      "Household size including you",
      "number",
    ),
    select("child", "有 6 歲以下幼兒", "Children under six"),
    select(
      "elder",
      "除自己外，有同住長者",
      "Another household member is an older adult",
    ),
    select("family", "同住成員皆同意", "Everyone at home agrees"),
    select("allergy", "過敏程度", "Allergy severity", [
      ["無", "None"],
      ["輕度", "Mild"],
      ["重度", "Severe"],
    ]),
  ),
  group(
    "居住環境",
    "Your home",
    select("homeType", "住宅型態", "Home type", [
      ["公寓", "Apartment"],
      ["透天", "House"],
      ["套房", "Studio"],
    ]),
    select("rental", "租屋", "Renting"),
    select(
      "permission",
      "已取得房東同意（自有住宅可選否）",
      "Landlord permission (owners may select no)",
    ),
    select("community", "社區規約允許", "Community permits pets"),
    select("space", "室內坪數", "Indoor area", [
      ["未滿 10 坪", "Under 33 m²"],
      ["10–25 坪", "33–83 m²"],
      ["超過 25 坪", "Over 83 m²"],
    ]),
    select("outdoor", "有陽台或庭院", "Balcony or yard"),
    select(
      "safe",
      "已備妥防墜網、圍籬或安全牽繩動線",
      "Secure windows, fencing or leash routes",
    ),
    select("rest", "有安靜休息區", "Quiet resting area"),
  ),
  group(
    "飼養經驗",
    "Experience",
    input("years", "飼養年數", "Years of experience", "number"),
    input(
      "pets",
      "現有寵物數量、種類、疫苗及絕育情形",
      "Current pets, vaccination and neutering",
      "textarea",
    ),
    {
      key: "petsCount",
      label: ["現有寵物數量（0–99 隻）", "Number of current pets (0–99)"],
      input: "text",
      optional: true,
    },
    {
      key: "petsSpecies",
      label: ["現有寵物種類（可複選）", "Current pet species"],
      input: "text",
      optional: true,
    },
    {
      key: "petsVaccine",
      label: ["現有寵物疫苗施打狀態", "Current pets vaccination status"],
      input: "text",
      optional: true,
    },
    {
      key: "petsNeuter",
      label: ["現有寵物絕育狀態", "Current pets neutering status"],
      input: "text",
      optional: true,
    },
    {
      key: "petsCohabitation",
      label: ["現有寵物共處經驗", "Current pets cohabitation experience"],
      input: "text",
      optional: true,
    },
  ),
  group(
    "時間與準備",
    "Time and preparation",
    input("home", "每天在家時數", "Hours at home daily", "number"),
    input("alone", "最長連續獨處時數", "Longest hours alone", "number"),
    input("travel", "旅行照顧安排", "Travel care plan", "textarea"),
    select("budget", "每月照護預算", "Monthly care budget", [
      ["規劃中", "Undecided"],
      ["3,000 元以下", "Up to NT$3,000"],
      ["超過 3,000 元", "Over NT$3,000"],
    ]),
    select("reserve", "緊急醫療預備金", "Emergency reserve", [
      ["規劃中", "Undecided"],
      ["已有部分預備", "Partly prepared"],
      ["已備妥", "Prepared"],
    ]),
    select(
      "budgetAffordable",
      "每月可支配收入是否足以負擔照護預算",
      "Does your monthly disposable income cover the care budget?",
      yesNo,
      true,
    ),
    input(
      "future",
      "未來 3–5 年的照顧計畫",
      "Care continuity over 3–5 years",
      "textarea",
    ),
    ...SCENARIO_FIELDS.map((s) =>
      select(s.key, s.label[0], s.label[1], s.values, true),
    ),
  ),
  group(
    "福祉承諾",
    "Care commitments",
    ...agreements.map(([z, e], i) =>
      input("pledge" + i, z, e, "checkbox", true),
    ),
  ),
  group(
    "確認送出",
    "Review and sign",
    input("signature", "輸入姓名作為電子簽名", "Type your name to sign"),
  ),
];
export type Answers = Record<string, string>;
export const STRUCTURED_PET_HELPER_KEYS = new Set([
  "petsCount",
  "petsSpecies",
  "petsVaccine",
  "petsNeuter",
  "petsCohabitation",
]);
export function isMeaningfulContinuity(value: string | undefined): boolean {
  return isMeaningfulFuturePlan(value);
}
export function evidence(a: Answers) {
  const on = (k: string) => a[k] === "1";
  const reserve = Number(a.reserve);
  const quality = assessResponseQuality(a);
  const scenarioVal = (k: string) => {
    const raw = a[k];
    if (raw === undefined || raw === "") return undefined;
    const num = Number(raw);
    return Number.isInteger(num) && num >= 0 && num <= 2 ? num : undefined;
  };
  return {
    adult: on("adult"),
    rental: on("rental"),
    permission: on("permission"),
    community: on("community"),
    safe: on("safe"),
    rest: on("rest"),
    space: Number(a.space),
    family: on("family"),
    child: on("child"),
    severeAllergy: a.allergy === "2",
    home: Number(a.home),
    alone: Number(a.alone),
    commitments: agreements.filter((_, i) => on("pledge" + i)).length,
    years: Number(a.years),
    updates: a.updates === undefined ? undefined : on("updates"),
    continuity: quality.futureValid,
    travel: quality.travelValid,
    qualityHardFlags: quality.hardFlags,
    qualityCap: quality.maxScore,
    qualityScore: quality.qualityScore,
    qualityBreakdown: quality.qualityBreakdown,
    qualityDeductions: quality.deductions,
    credibility: quality.level,
    budget: Number(a.budget) > 0,
    reserve: Number.isFinite(reserve) ? reserve : 0,
    scenarioVet20k: scenarioVal("scenarioVet20k"),
    scenarioMoveBan: scenarioVal("scenarioMoveBan"),
    scenarioBehavior: scenarioVal("scenarioBehavior"),
    scenarioLongAway: scenarioVal("scenarioLongAway"),
    scenarioFamilyOppose: scenarioVal("scenarioFamilyOppose"),
    scenarioPetConflict: scenarioVal("scenarioPetConflict"),
    scenarioSeniorCare: scenarioVal("scenarioSeniorCare"),
    hasExistingPets:
      (a.petsCount !== undefined &&
        /^\d+$/.test(a.petsCount.trim()) &&
        Number(a.petsCount.trim()) > 0) ||
      a.petsHas === "yes" ||
      Boolean(
        a.pets?.trim() &&
          !/^(無|沒有|none|no|0)$/i.test(a.pets.trim()) &&
          !/^目前無/i.test(a.pets.trim()),
      ),
  };
}
