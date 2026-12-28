import { group, select, type Group, type Pair } from "./fields";
const opt = (...items: string[]): Pair[] =>
  items.map((x) => {
    const [z, e] = x.split("|");
    return [z, e];
  });
export const lifestyleGroups: Group[] = [
  group(
    "日常作息",
    "Daily routine",
    select(
      "hours",
      "平日在家時間",
      "Hours at home",
      opt(
        "少於 4 小時|Under 4 hours",
        "4–8 小時|4–8 hours",
        "超過 8 小時|Over 8 hours",
      ),
    ),
    select(
      "work",
      "工作型態",
      "Work pattern",
      opt("遠距|Remote", "辦公室|Office", "輪班|Shift work", "學生|Student"),
    ),
    select(
      "trips",
      "外宿頻率",
      "Overnight travel",
      opt("很少|Rarely", "每月|Monthly", "每週|Weekly"),
    ),
    select(
      "sleep",
      "睡眠作息",
      "Sleep schedule",
      opt("早睡|Early", "晚睡|Late", "不固定|Variable"),
    ),
  ),
  group(
    "活動習慣",
    "Activity",
    select(
      "exercise",
      "每週運動次數",
      "Exercise per week",
      opt("0–1 次|0–1", "2–3 次|2–3", "4 次以上|4+"),
    ),
    select(
      "play",
      "每天能散步或陪玩的時間",
      "Daily play or walking time",
      opt(
        "15 分鐘以下|Under 15 min",
        "15–45 分鐘|15–45 min",
        "45 分鐘以上|45+ min",
      ),
    ),
    select("out", "偏好戶外活動", "Enjoy outdoor activity"),
  ),
  group(
    "居住空間",
    "Living space",
    select(
      "type",
      "住宅型態",
      "Home type",
      opt("套房|Studio", "公寓|Apartment", "透天|House"),
    ),
    select(
      "area",
      "室內空間",
      "Indoor area",
      opt(
        "未滿 10 坪|Under 33 m²",
        "10–25 坪|33–83 m²",
        "超過 25 坪|Over 83 m²",
      ),
    ),
    select("lift", "有電梯", "Elevator available"),
    select("yard", "有安全陽台或庭院", "Secure balcony or yard"),
    select("rent", "租屋", "Renting"),
  ),
  group(
    "技能與耐心",
    "Care skills",
    select("experience", "曾照顧寵物", "Pet care experience"),
    select("clean", "可每天清潔", "Can clean daily"),
    select(
      "groom",
      "梳毛頻率",
      "Grooming frequency",
      opt("每週|Weekly", "隔天|Every other day", "每天|Daily"),
    ),
    select(
      "patience",
      "訓練耐心（每日可訓練時間）",
      "Training patience (daily training time)",
      opt(
        "每日少於 5 分鐘|Under 5 min/day",
        "每日 5–14 分鐘|5–14 min/day",
        "每日 15–29 分鐘|15–29 min/day",
        "每日 30–59 分鐘|30–59 min/day",
        "每日 60 分鐘以上|60+ min/day",
      ),
    ),
    select(
      "noise",
      "噪音容忍度（可接受每日叫聲累計）",
      "Noise tolerance (daily vocalizing total)",
      opt(
        "每日累計少於 5 分鐘|Under 5 min/day total",
        "每日累計 5–14 分鐘|5–14 min/day total",
        "每日累計 15–29 分鐘|15–29 min/day total",
        "每日累計 30–59 分鐘|30–59 min/day total",
        "每日累計 60 分鐘以上|60+ min/day total",
      ),
    ),
    select(
      "shed",
      "掉毛容忍度（每週可清理次數）",
      "Shedding tolerance (cleanups per week)",
      opt(
        "每週 0 次|0 times/week",
        "每週 1–2 次|1–2 times/week",
        "每週 3–4 次|3–4 times/week",
        "每週 5–6 次|5–6 times/week",
        "每週 7 次以上（每天）|7+ times/week (daily)",
      ),
    ),
    select(
      "money",
      "每月照護預算",
      "Monthly care budget",
      opt(
        "規劃中|Undecided",
        "3,000 元以下|Under NT$3,000",
        "超過 3,000 元|Over NT$3,000",
      ),
    ),
    {
      key: "careCheckup",
      label: ["定期帶去健檢", "Regular vet check-ups"],
      input: "checkbox" as const,
      optional: true,
    },
    ...[
      "基礎訓練|Basic training",
      "給藥|Medication",
      "鮮食準備|Fresh food preparation",
      "長時間陪伴|Long companionship",
      "照顧膽小動物|Supporting shy pets",
    ].map((s, i) => ({
      key: "skill" + (i + 1),
      label: opt(s)[0],
      input: "checkbox" as const,
      optional: true,
    })),
  ),
  group(
    "性格與家庭",
    "Personality and household",
    select("independent", "偏好獨立的毛孩", "Prefer an independent pet"),
    select("quiet", "偏好安靜", "Prefer a quiet companion"),
    select("kids", "家有幼兒", "Young children at home"),
    select("other", "家有其他動物", "Other animals at home"),
    select(
      "allergy",
      "過敏程度",
      "Allergy severity",
      opt("無|None", "輕度|Mild", "重度|Severe"),
    ),
    {
      key: "appearance",
      label: ["納入滑卡外型偏好", "Include swipe appearance preferences"],
      input: "checkbox",
      optional: true,
    },
  ),
];
export const requiredLifestyleKeys = new Set([
  "hours",
  "play",
  "area",
  "experience",
  "allergy",
]);
export const careSkillKeys = new Set([
  "careCheckup",
  "skill1",
  "skill2",
  "skill3",
  "skill4",
  "skill5",
]);
