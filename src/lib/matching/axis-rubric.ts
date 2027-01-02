import { createHash } from "node:crypto";
import type { Answers } from "../../features/forms/fields";
import { lifestyleGroups } from "../../features/forms/lifestyle";
import {
  DIMENSION_IDS,
  type DimensionAssessmentKind,
  type DimensionId,
  type DimensionPetInput,
} from "./dimensions";
import { readExplicitMoneyIndex, toSpreadOneRange } from "./ordered-rubric";

export interface AxisRubricOption {
  code: string;
  score: number;
  kind: DimensionAssessmentKind;
  reasonZh: string;
  reasonEn: string;
}

export interface AxisRubric {
  axis: DimensionId;
  evidenceZh: string;
  evidenceEn: string;
  signature: string;
  options: readonly AxisRubricOption[];
}

export interface SingleAxisRubricItem extends AxisRubric {
  key: string;
}

export interface PetAxisRubricSet {
  petId: string;
  hard: boolean;
  axes: readonly [
    AxisRubric,
    AxisRubric,
    AxisRubric,
    AxisRubric,
    AxisRubric,
  ];
}

export interface SelectedAxisChoice {
  axis: DimensionId;
  code: string;
  score: number;
  kind: DimensionAssessmentKind;
  reasonZh: string;
  reasonEn: string;
}

export type SelectedAxisChoices = readonly [
  SelectedAxisChoice,
  SelectedAxisChoice,
  SelectedAxisChoice,
  SelectedAxisChoice,
  SelectedAxisChoice,
];

const fieldMetaByKey = new Map(
  lifestyleGroups.flatMap((g) => g.fields).map((f) => [f.key, f] as const),
);

function readSelectIndex(answers: Answers, key: string): number | undefined {
  const raw = answers[key];
  if (raw === undefined || !/^\d$/.test(raw)) return undefined;
  const field = fieldMetaByKey.get(key);
  const maxLen = field?.values?.length ?? 2;
  const idx = Number(raw);
  if (!Number.isInteger(idx) || idx < 0 || idx >= maxLen) return undefined;
  return idx;
}

function readCheckbox(answers: Answers, key: string): boolean | undefined {
  const raw = answers[key];
  if (raw === "1") return true;
  if (raw === "0") return false;
  return undefined;
}

function optLabel(key: string, idx: number, en: boolean): string {
  const field = fieldMetaByKey.get(key);
  if (field?.values && idx >= 0 && idx < field.values.length) {
    return field.values[idx][en ? 1 : 0];
  }
  return idx === 1 ? (en ? "Yes" : "是") : en ? "No" : "否";
}

function ageStageKey(
  ageMonths: number,
): "junior" | "young" | "adult" | "senior" {
  const m = Math.max(0, Math.trunc(ageMonths || 0));
  if (m < 12) return "junior";
  if (m < 36) return "young";
  if (m < 84) return "adult";
  return "senior";
}

function ageStageZh(stage: "junior" | "young" | "adult" | "senior"): string {
  switch (stage) {
    case "junior":
      return "幼年";
    case "young":
      return "青年";
    case "adult":
      return "成年";
    case "senior":
      return "熟齡";
  }
}

function ageStageEn(stage: "junior" | "young" | "adult" | "senior"): string {
  return stage;
}

function clampTrait(v: number): number {
  if (!Number.isFinite(v)) return 3;
  return Math.max(1, Math.min(5, Math.round(v)));
}

function normalizeSpecies(sp: string): "CAT" | "DOG" | "OTHER" {
  if (sp === "CAT") return "CAT";
  if (sp === "DOG") return "DOG";
  return "OTHER";
}

function normalizeSize(sz: string): "S" | "M" | "L" {
  if (sz === "S") return "S";
  if (sz === "L") return "L";
  return "M";
}

function triBool(v: boolean | null | undefined): boolean | null {
  if (v === true) return true;
  if (v === false) return false;
  return null;
}

function triFitZh(v: boolean | null): string {
  if (v === true) return "相容";
  if (v === false) return "不相容";
  return "未知";
}

function triFitEn(v: boolean | null): string {
  if (v === true) return "compatible";
  if (v === false) return "incompatible";
  return "unknown";
}

export function computeAxisRubricItemKey(rubric: AxisRubric): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: 5,
        axis: rubric.axis,
        signature: rubric.signature,
        evidenceZh: rubric.evidenceZh,
        evidenceEn: rubric.evidenceEn,
        options: rubric.options.map((o) => [
          o.code,
          o.score,
          o.kind,
          o.reasonZh,
          o.reasonEn,
        ]),
      }),
    )
    .digest("hex");
}

function buildRoutineRubric(
  answers: Answers,
  pet: DimensionPetInput,
): AxisRubric {
  const ind = clampTrait(pet.independence);
  const stage = ageStageKey(pet.ageMonths);
  const ageZh = ageStageZh(stage);
  const ageEn = ageStageEn(stage);
  const hours = readSelectIndex(answers, "hours");
  const work = readSelectIndex(answers, "work");
  const trips = readSelectIndex(answers, "trips");
  const sleep = readSelectIndex(answers, "sleep");
  const prefInd = readSelectIndex(answers, "independent");
  const skill4 = readCheckbox(answers, "skill4");

  const indTier: "low" | "mid" | "high" =
    ind <= 2 ? "low" : ind === 3 ? "mid" : "high";
  const isJunior = stage === "junior";

  const evZhParts = [`獨立${ind}/5`, isJunior ? "幼年" : "非幼年"];
  const evEnParts = [`indep ${ind}/5`, isJunior ? "junior" : "adult+"];
  const notesZh: string[] = [];
  const notesEn: string[] = [];
  let hasKnownGap = false;
  let hasMissing = false;

  // 1. Base score strictly monotone in `hours` (0 < 1 < 2); undefined stays neutral & unconfirmed.
  let base = 20;
  let hoursBucket: string;
  if (hours === undefined) {
    base = 14;
    hoursBucket = "u";
    hasMissing = true;
    evZhParts.push("在家未知");
    evEnParts.push("home unknown");
    notesZh.push("平日在家時間未填寫（待確認，不視為衝突）");
    notesEn.push("daily hours at home unanswered (to confirm)");
  } else {
    hoursBucket = String(hours);
    evZhParts.push(`在家${optLabel("hours", hours, false)}`);
    evEnParts.push(`home ${optLabel("hours", hours, true)}`);
    if (indTier === "low") {
      if (hours === 0) {
        base = 10;
        hasKnownGap = true;
        notesZh.push(`每日在家少於 4 小時，但毛孩獨立度偏低（${ind}/5、${ageZh}），獨處壓力風險高`);
        notesEn.push(`under 4h home daily conflicts with lower independence (${ind}/5, ${ageEn})`);
      } else if (hours === 1) {
        base = 14;
        hasKnownGap = true;
        notesZh.push(`每日在家 4–8 小時搭配較黏人毛孩（獨立度 ${ind}/5），需穩定陪伴銜接`);
        notesEn.push(`4–8h home daily with lower independence (${ind}/5) calls for steady bonding`);
      } else {
        base = 19;
        notesZh.push(`每日在家超過 8 小時，毛孩獨立度偏低（${ind}/5）屬高陪伴需求`);
        notesEn.push(`over 8h home daily covers lower independence (${ind}/5), though companionship demand is high`);
      }
    } else if (indTier === "mid") {
      if (hours === 0) {
        base = 13;
        hasKnownGap = true;
        notesZh.push("每日在家少於 4 小時搭配中等獨立度（3/5），陪伴時間偏緊");
        notesEn.push("under 4h home daily with moderate independence (3/5) leaves tight bonding time");
      } else if (hours === 1) {
        base = 18;
        notesZh.push("每日在家 4–8 小時符合中等獨立度（3/5），仍需固定互動");
        notesEn.push("4–8h home daily fits moderate independence (3/5) with steady interaction");
      } else {
        base = 19;
        notesZh.push("每日在家超過 8 小時符合中等獨立度（3/5），仍需固定互動");
        notesEn.push("over 8h home daily fits moderate independence (3/5) with steady interaction");
      }
    } else {
      if (hours === 0) {
        base = ind === 5 ? 17 : 16;
        notesZh.push(`毛孩獨立度高（${ind}/5），但每日在家少於 4 小時仍屬長時獨處`);
        notesEn.push(`higher independence (${ind}/5) helps, though under 4h home daily remains long alone time`);
      } else if (hours === 1) {
        base = 19;
        notesZh.push(`每日在家 4–8 小時符合高獨立度（${ind}/5）`);
        notesEn.push(`4–8h home daily fits higher independence (${ind}/5)`);
      } else {
        base = 20;
        notesZh.push(`每日在家超過 8 小時符合高獨立度（${ind}/5）`);
        notesEn.push(`over 8h home daily fits higher independence (${ind}/5)`);
      }
    }
  }

  // 2. Independent `trips` penalty (0 <= 1 <= 2 in reverse; strictly non-decreasing penalty).
  let tripPen = 0;
  let tripsBucket: string;
  if (trips === undefined) {
    tripPen = indTier === "high" ? 1 : 1;
    tripsBucket = "u";
    hasMissing = true;
    evZhParts.push("外宿未知");
    evEnParts.push("travel unknown");
    notesZh.push("外宿頻率未填寫（待確認）");
    notesEn.push("overnight travel frequency unanswered");
  } else if (trips === 0) {
    tripsBucket = "0";
    evZhParts.push("很少外宿");
    evEnParts.push("rare travel");
  } else if (trips === 1) {
    tripsBucket = "1";
    tripPen = indTier === "high" ? 1 : 2;
    if (indTier === "low") hasKnownGap = true;
    evZhParts.push("每月外宿");
    evEnParts.push("monthly travel");
    notesZh.push("每月外宿需提前安排照護");
    notesEn.push("monthly overnight travel requires planned care");
  } else {
    tripsBucket = "2";
    tripPen = indTier === "low" || indTier === "mid" ? 4 : ind === 4 ? 3 : 2;
    hasKnownGap = true;
    evZhParts.push("每週外宿");
    evEnParts.push("weekly travel");
    notesZh.push("每週外宿頻率高，須固定安排替代照護");
    notesEn.push("weekly overnight travel requires recurring backup care");
  }

  // 3. Independent non-ordinal penalties (invariant to `hours` and `trips`).
  let extraPen = 0;
  const workBucket = work === undefined ? "u" : work === 0 ? "r" : "nr";
  if (work === undefined) {
    extraPen += 1;
    hasMissing = true;
    evZhParts.push("工作未知");
    evEnParts.push("work unknown");
    notesZh.push("工作型態未填寫");
    notesEn.push("work schedule unanswered");
  } else if (work !== 0) {
    extraPen += 1;
    evZhParts.push("非遠距工作");
    evEnParts.push("non-remote work");
    notesZh.push("非遠距工作彈性低於遠距");
    notesEn.push("non-remote work offers less flexibility than remote");
  } else {
    evZhParts.push("遠距工作");
    evEnParts.push("remote work");
  }

  const sleepBucket = sleep === undefined ? "u" : "a";
  if (sleep === undefined) {
    extraPen += 1;
    hasMissing = true;
    evZhParts.push("作息未知");
    evEnParts.push("sleep unknown");
    notesZh.push("睡眠作息未填寫");
    notesEn.push("sleep schedule unanswered");
  }

  if (isJunior) {
    extraPen += 1;
    notesZh.push("幼年階段需要較頻繁照護觀察");
    notesEn.push("junior stage requires closer checks");
  }

  const prefIndConflict = prefInd === 1 && indTier === "low";
  if (prefIndConflict) {
    extraPen += 1;
    hasKnownGap = true;
    evZhParts.push("偏好獨立");
    evEnParts.push("prefers indep");
    notesZh.push("偏好獨立與毛孩較黏人傾向有落差");
    notesEn.push("preference for independence differs from pet closeness need");
  }

  const skill4Bucket =
    indTier !== "low" ? "na" : skill4 === true ? "1" : skill4 === false ? "0" : "u";
  if (indTier === "low") {
    if (skill4 === true) {
      evZhParts.push("可長陪");
      evEnParts.push("long-company ok");
    } else if (skill4 === false) {
      extraPen += 1;
      evZhParts.push("難長陪");
      evEnParts.push("limited long-company");
      notesZh.push("未勾選長時間陪伴意願");
      notesEn.push("long companionship not selected");
    } else {
      extraPen += 1;
      hasMissing = true;
      evZhParts.push("長陪未知");
      evEnParts.push("long-company unknown");
      notesZh.push("長時間陪伴意願未填寫");
      notesEn.push("long companionship unanswered");
    }
  }

  // Minimum possible rawHi is 1 (10 - 4 - 5 = 1), so zero clamping ever breaks monotonicity.
  const rawHi = base - tripPen - extraPen;
  const { hi, lo } = toSpreadOneRange(rawHi);
  const kind: DimensionAssessmentKind =
    hasKnownGap && hasMissing
      ? "mixed"
      : hasKnownGap
        ? "known_gap"
        : hasMissing
          ? "needs_confirm"
          : "aligned";
  const prefix =
    hours === undefined
      ? "RU"
      : hasKnownGap && rawHi <= 10
        ? "RG"
        : hasKnownGap
          ? "RM"
          : "RF";

  const signature = `R:${indTier}:${ind === 5 ? 5 : ind === 4 ? 4 : indTier}|${isJunior ? 1 : 0}|${hoursBucket}|${tripsBucket}|${workBucket}|${sleepBucket}|${prefIndConflict ? 1 : 0}|${skill4Bucket}`;
  const summaryZh = notesZh.join("；");
  const summaryEn = notesEn.join("; ");
  const options: AxisRubricOption[] = [
    {
      code: `${prefix}1`,
      score: hi,
      kind,
      reasonZh:
        hi === 20
          ? `${summaryZh}，現有條件充分且有餘裕。`
          : `${summaryZh}，依綜合條件給 ${hi} 分。`,
      reasonEn:
        hi === 20
          ? `${summaryEn}; ample margin across known fields.`
          : `${summaryEn}; rated ${hi}/20.`,
    },
    {
      code: `${prefix}2`,
      score: lo,
      kind,
      reasonZh:
        hi === 20
          ? `${summaryZh}，但問卷僅紀錄時間與外宿級距，未確認單次最長獨處上限。`
          : `${summaryZh}，採保守評估給 ${lo} 分。`,
      reasonEn:
        hi === 20
          ? `${summaryEn}, though only range labels are recorded without exact max alone-time hours.`
          : `${summaryEn}; assessed conservatively at ${lo}/20.`,
    },
  ];

  return {
    axis: "routine",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
  };
}

interface ActivityPlayTierResult {
  hi: number;
  lo: number;
  isGap: boolean;
  isMissing: boolean;
  zh: string;
  en: string;
}

/**
 * Play time is an upper bound of available daily interaction.
 * Base [hi, lo] strictly satisfies max(short) <= min(mid) and max(mid) <= min(long)
 * for every energy tier 1..5, even under worst-case valid AI selection.
 */
function resolveActivityPlayTier(
  play: number | undefined,
  energy: number,
  playTipZh: string,
  playTipEn: string,
): ActivityPlayTierResult {
  if (play === undefined) {
    if (energy === 5) {
      return {
        hi: 12,
        lo: 10,
        isGap: false,
        isMissing: true,
        zh: `陪玩時間未填寫，無法確認極高活力（5/5）活動量是否足夠`,
        en: `play time is unanswered; cannot confirm capacity for energy 5/5`,
      };
    }
    if (energy === 4) {
      return {
        hi: 13,
        lo: 11,
        isGap: false,
        isMissing: true,
        zh: `陪玩時間未填寫，無法確認高活力（4/5）活動量是否足夠`,
        en: `play time is unanswered; cannot confirm capacity for energy 4/5`,
      };
    }
    if (energy === 3) {
      return {
        hi: 15,
        lo: 13,
        isGap: false,
        isMissing: true,
        zh: `陪玩時間未填寫，中等活力（3/5）適配度維持待確認`,
        en: `play time is unanswered; moderate energy (3/5) fit needs confirmation`,
      };
    }
    return {
      hi: 16,
      lo: 14,
      isGap: false,
      isMissing: true,
      zh: `陪玩時間未填寫，低活力（${energy}/5）適配度維持待確認`,
      en: `play time is unanswered; lower energy (${energy}/5) fit needs confirmation`,
    };
  }

  if (energy === 5) {
    if (play === 0) {
      return {
        hi: 9,
        lo: 6,
        isGap: true,
        isMissing: false,
        zh: `活力 5/5 遠超每日 15 分鐘以下陪玩時間，僅在能穩定補充${playTipZh}時勉強可行`,
        en: `energy 5/5 far exceeds under 15 min daily play; workable only with added ${playTipEn}`,
      };
    }
    if (play === 1) {
      return {
        hi: 13,
        lo: 11,
        isGap: true,
        isMissing: false,
        zh: `活力 5/5 高於每日 15–45 分鐘陪玩上限，需補充${playTipZh}`,
        en: `energy 5/5 exceeds 15–45 min daily play; supplement with ${playTipEn}`,
      };
    }
    return {
      hi: 18,
      lo: 16,
      isGap: false,
      isMissing: false,
      zh: `陪玩 45 分鐘以上配合活力 5/5，惟問卷僅知時間下限，尚難確定是否覆蓋極高活動需求`,
      en: `45+ min daily play fits energy 5/5, though only a lower bound is recorded for very high demand`,
    };
  }

  if (energy === 4) {
    if (play === 0) {
      return {
        hi: 10,
        lo: 8,
        isGap: true,
        isMissing: false,
        zh: `活力 4/5 高於每日 15 分鐘以下陪玩時間，需額外安排${playTipZh}`,
        en: `energy 4/5 exceeds under 15 min daily play and requires extra ${playTipEn}`,
      };
    }
    if (play === 1) {
      return {
        hi: 15,
        lo: 13,
        isGap: true,
        isMissing: false,
        zh: `活力 4/5 略高於每日 15–45 分鐘陪玩上限，可搭配${playTipZh}補足`,
        en: `energy 4/5 sits slightly above 15–45 min daily play; supplement with ${playTipEn}`,
      };
    }
    return {
      hi: 19,
      lo: 18,
      isGap: false,
      isMissing: false,
      zh: `陪玩 45 分鐘以上符合活力 4/5（屬高活動需求）`,
      en: `45+ min daily play fits energy 4/5 (high activity demand)`,
    };
  }

  if (energy === 3) {
    if (play === 0) {
      return {
        hi: 14,
        lo: 12,
        isGap: true,
        isMissing: false,
        zh: `活力 3/5 與每日 15 分鐘以下陪玩略有差距，建議補足${playTipZh}`,
        en: `energy 3/5 exceeds under 15 min daily play; add ${playTipEn}`,
      };
    }
    if (play === 1) {
      return {
        hi: 18,
        lo: 17,
        isGap: false,
        isMissing: false,
        zh: `每日 15–45 分鐘陪玩符合活力 3/5，但餘裕小於 45 分鐘以上`,
        en: `15–45 min daily play fits energy 3/5 with less margin than 45+ min`,
      };
    }
    return {
      hi: 20,
      lo: 19,
      isGap: false,
      isMissing: false,
      zh: `每日 45 分鐘以上陪玩符合活力 3/5，時間餘裕充足`,
      en: `45+ min daily play fits energy 3/5 with ample margin`,
    };
  }

  // energy 1 or 2: small 1-point step per play tier, strictly monotone without penalizing extra play time
  if (play === 0) {
    return {
      hi: 18,
      lo: 17,
      isGap: false,
      isMissing: false,
      zh: `每日 15 分鐘以下陪玩對低活力（${energy}/5）基本足夠，但可用時間上限偏緊、額外餘裕較少`,
      en: `under 15 min daily play covers lower energy (${energy}/5) with tight upper margin`,
    };
  }
  if (play === 1) {
    return {
      hi: 19,
      lo: 18,
      isGap: false,
      isMissing: false,
      zh: `每日 15–45 分鐘陪玩符合低活力（${energy}/5），餘裕適中`,
      en: `15–45 min daily play fits lower energy (${energy}/5) with moderate margin`,
    };
  }
  return {
    hi: 20,
    lo: 19,
    isGap: false,
    isMissing: false,
    zh: `每日 45 分鐘以上陪玩符合低活力（${energy}/5），條件充分且餘裕最充沛`,
    en: `45+ min daily play fits lower energy (${energy}/5) with ample margin`,
  };
}

function buildActivityRubric(
  answers: Answers,
  pet: DimensionPetInput,
): AxisRubric {
  const energy = clampTrait(pet.energy);
  const size = normalizeSize(pet.size);
  const sp = normalizeSpecies(pet.species);
  const isCat = sp === "CAT";
  const play = readSelectIndex(answers, "play");
  const exercise = readSelectIndex(answers, "exercise");
  const out = readSelectIndex(answers, "out");
  const area = readSelectIndex(answers, "area");
  const type = readSelectIndex(answers, "type");
  const lift = readSelectIndex(answers, "lift");
  const rent = readSelectIndex(answers, "rent");

  const spZh = isCat ? "貓" : sp === "DOG" ? "狗" : "其他";
  const evZhParts = [spZh, `活力${energy}/5`, size];
  const evEnParts = [sp.toLowerCase(), `energy ${energy}/5`, `size ${size}`];
  if (play !== undefined) {
    evZhParts.push(`陪玩${optLabel("play", play, false)}`);
    evEnParts.push(`play ${optLabel("play", play, true)}`);
  } else {
    evZhParts.push("陪玩未知");
    evEnParts.push("play unknown");
  }

  const areaBucket =
    area === undefined ? "u" : size === "S" && area >= 1 ? "12" : String(area);
  if (area === undefined) {
    evZhParts.push("空間未知");
    evEnParts.push("area unknown");
  } else if (size === "S" && area >= 1) {
    evZhParts.push("空間10坪以上");
    evEnParts.push("area 33+ m²");
  } else {
    evZhParts.push(`空間${optLabel("area", area, false)}`);
    evEnParts.push(`area ${optLabel("area", area, true)}`);
  }

  const exerciseBucket =
    exercise === undefined
      ? "u"
      : energy <= 2
        ? "ok"
        : energy === 5
          ? exercise === 2
            ? "2"
            : "01"
          : exercise === 0
            ? "0"
            : "12";
  if (exerciseBucket === "u") {
    evZhParts.push("運動未知");
    evEnParts.push("exercise unknown");
  } else if (exerciseBucket === "ok") {
    evZhParts.push("運動已填");
    evEnParts.push("exercise answered");
  } else if (exerciseBucket === "01") {
    evZhParts.push("運動未達4次");
    evEnParts.push("exercise under 4/wk");
  } else if (exerciseBucket === "12") {
    evZhParts.push("運動2次以上");
    evEnParts.push("exercise 2+/wk");
  } else {
    evZhParts.push(`運動${optLabel("exercise", exercise!, false)}`);
    evEnParts.push(`exercise ${optLabel("exercise", exercise!, true)}`);
  }

  const outBucket =
    sp === "DOG" && energy >= 4
      ? out === undefined
        ? "u"
        : out === 1
          ? "1"
          : "0"
      : "na";
  if (outBucket === "1") {
    evZhParts.push("喜戶外");
    evEnParts.push("outdoors");
  } else if (outBucket === "0") {
    evZhParts.push("偏室內");
    evEnParts.push("indoors");
  } else if (outBucket === "u") {
    evZhParts.push("戶外未知");
    evEnParts.push("outdoor unknown");
  }

  const liftBucket =
    size === "L" && type !== 2
      ? lift === undefined
        ? "u"
        : lift === 1
          ? "1"
          : "0"
      : "na";
  if (liftBucket === "1") {
    evZhParts.push("有電梯");
    evEnParts.push("elevator");
  } else if (liftBucket === "0") {
    evZhParts.push("無電梯");
    evEnParts.push("no elevator");
  } else if (liftBucket === "u") {
    evZhParts.push("電梯未知");
    evEnParts.push("elevator unknown");
  }

  if (rent !== undefined) {
    evZhParts.push(rent === 1 ? "租屋" : "非租屋");
    evEnParts.push(rent === 1 ? "renting" : "not renting");
  } else {
    evZhParts.push("租屋未知");
    evEnParts.push("renting unknown");
  }

  const playTipZh = isCat
    ? "室內逗貓棒互動與垂直跳台"
    : "分時段牽繩散步與嗅聞遊戲";
  const playTipEn = isCat
    ? "indoor wand-play and vertical perches"
    : "split leash walks and sniff games";

  const tier = resolveActivityPlayTier(play, energy, playTipZh, playTipEn);

  // Independent penalties strictly invariant to `play` and canonicalized on equivalent
  // tiers of `area` and `exercise` so no ordinal comparison can ever invert.
  // Maximum possible sum = 4 (space) + 2 (lift) + 1 (exercise) + 1 (out) + 1 (rent) = 9.
  let independentPenalty = 0;
  let hasKnownGap = tier.isGap;
  let hasMissing = tier.isMissing;
  const notesZh: string[] = [];
  const notesEn: string[] = [];

  if (area === undefined) {
    independentPenalty += 3;
    hasMissing = true;
    notesZh.push("室內空間未填寫，待確認");
    notesEn.push("indoor area is unanswered");
  } else if (area === 0 && size === "L") {
    independentPenalty += 4;
    hasKnownGap = true;
    notesZh.push("大型體型（L）配未滿 10 坪空間，活動動線明顯受限");
    notesEn.push("large size (L) in under 33 m² restricts movement noticeably");
  } else if ((area === 1 && size === "L") || (area === 0 && size === "M")) {
    independentPenalty += 2;
    hasKnownGap = true;
    notesZh.push(`體型 ${size} 配「${optLabel("area", area, false)}」偏緊湊`);
    notesEn.push(`size ${size} is snug for "${optLabel("area", area, true)}"`);
  } else if ((area === 1 && size === "M") || (area === 0 && size === "S")) {
    independentPenalty += 1;
    notesZh.push(`體型 ${size} 配「${optLabel("area", area, false)}」餘裕有限`);
    notesEn.push(`size ${size} has modest margin in "${optLabel("area", area, true)}"`);
  }

  if (liftBucket === "0") {
    independentPenalty += 2;
    hasKnownGap = true;
    notesZh.push("大型毛孩且建築無電梯");
    notesEn.push("large pet with no elevator");
  } else if (liftBucket === "u") {
    independentPenalty += 1;
    hasMissing = true;
    notesZh.push("大型毛孩但電梯條件未填寫");
    notesEn.push("elevator availability unanswered for large pet");
  }

  if (exerciseBucket === "u") {
    independentPenalty += 1;
    hasMissing = true;
    notesZh.push("每週運動頻率未填寫");
    notesEn.push("weekly exercise frequency is unanswered");
  } else if (exerciseBucket === "0" || exerciseBucket === "01") {
    independentPenalty += 1;
    hasKnownGap = true;
    if (exerciseBucket === "01") {
      notesZh.push("每週運動未達 4 次搭配高活力（5/5）");
      notesEn.push("weekly exercise under 4 times with energy 5/5");
    } else {
      notesZh.push(`每週運動「${optLabel("exercise", exercise!, false)}」搭配活力 ${energy}/5`);
      notesEn.push(`weekly exercise "${optLabel("exercise", exercise!, true)}" with energy ${energy}/5`);
    }
  }

  if (outBucket === "0") {
    independentPenalty += 1;
    hasKnownGap = true;
    notesZh.push(`高活力犬（${energy}/5）搭配偏好室內`);
    notesEn.push(`high-energy dog (${energy}/5) with indoor preference`);
  } else if (outBucket === "u") {
    independentPenalty += 1;
    hasMissing = true;
    notesZh.push(`高活力犬（${energy}/5）但戶外偏好未填寫`);
    notesEn.push(`outdoor preference unanswered for high-energy dog (${energy}/5)`);
  }

  if (rent === 1) {
    independentPenalty += 1;
    notesZh.push("租屋條件需先確認寵物規範");
    notesEn.push("renting requires confirming building pet rules");
  } else if (rent === undefined) {
    independentPenalty += 1;
    hasMissing = true;
    notesZh.push("租屋條件未填寫");
    notesEn.push("renting status is unanswered");
  }

  const rawHi = tier.hi - independentPenalty;
  const { hi, lo, floored } = toSpreadOneRange(rawHi);

  const kind: DimensionAssessmentKind =
    hasKnownGap && hasMissing
      ? "mixed"
      : hasKnownGap
        ? "known_gap"
        : hasMissing
          ? "needs_confirm"
          : "aligned";

  if (floored) {
    // Canonicalize extreme floor (`rawHi <= 1`) so exercise changes hitting the 0/1 floor share the exact same key.
    const missZh = hasMissing ? "，且部分條件未填寫待確認" : "";
    const missEn = hasMissing ? " with unconfirmed missing fields" : "";
    const floorTipZh = isCat ? "（室內活動與動線安排）" : "（散步動線與活動空間）";
    const floorTipEn = isCat ? " (indoor play and layout)" : " (walking and movement space)";
    return {
      axis: "activity",
      evidenceZh: `${spZh},活動與空間多重限制${hasMissing ? ",含未填" : ""}`,
      evidenceEn: `${sp.toLowerCase()}, multiple activity/space limits${hasMissing ? ", missing info" : ""}`,
      signature: `A:FLOOR|${sp}|${hasMissing ? 1 : 0}`,
      options: [
        {
          code: "AE1",
          score: 1,
          kind,
          reasonZh: `多項活動與空間條件同時嚴重受限${floorTipZh}${missZh}，達最低評分區間。`,
          reasonEn: `Multiple activity and space constraints stack heavily${floorTipEn}${missEn}, reaching the lowest tier.`,
        },
        {
          code: "AE2",
          score: 0,
          kind,
          reasonZh: `多項活動與空間條件明顯超出負荷${floorTipZh}${missZh}，採最低 0 分評估。`,
          reasonEn: `Multiple activity and space limits severely exceed capacity${floorTipEn}${missEn}; rated 0/20.`,
        },
      ],
    };
  }

  const signature = `A:${sp}|${energy}|${size}|${play ?? "u"}|${areaBucket}|${exerciseBucket}|${outBucket}|${liftBucket}|${rent ?? "u"}`;
  const extraZh = notesZh.length > 0 ? `；另${notesZh.join("、")}` : "";
  const extraEn = notesEn.length > 0 ? `; also ${notesEn.join("; ")}` : "";
  const codePrefix =
    play === undefined && area === undefined
      ? "AU"
      : tier.hi <= 9
        ? "AE"
        : tier.hi <= 10
          ? "AS"
          : independentPenalty >= 4
            ? "AX"
            : tier.hi <= 15
              ? "AM"
              : "AF";

  const options: AxisRubricOption[] = [
    {
      code: `${codePrefix}1`,
      score: hi,
      kind,
      reasonZh:
        hi === 20
          ? `${tier.zh}${extraZh}，條件充分且有餘裕。`
          : `${tier.zh}${extraZh}，依綜合條件評為 ${hi} 分。`,
      reasonEn:
        hi === 20
          ? `${tier.en}${extraEn}; ample margin across known fields.`
          : `${tier.en}${extraEn}; rated ${hi}/20 based on combined conditions.`,
    },
    {
      code: `${codePrefix}2`,
      score: lo,
      kind,
      reasonZh:
        hi === 20
          ? `${tier.zh}${extraZh}，但僅知活動時間與活力 ${energy}/5 級距，尚不能確定單日實際活動量。`
          : `${tier.zh}${extraZh}，採保守評估給 ${lo} 分。`,
      reasonEn:
        hi === 20
          ? `${tier.en}${extraEn}, though only time ranges and energy tier ${energy}/5 are known without exact daily demand.`
          : `${tier.en}${extraEn}; assessed conservatively at ${lo}/20.`,
    },
  ];

  return {
    axis: "activity",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
  };
}

function buildNoiseRubric(
  answers: Answers,
  pet: DimensionPetInput,
): AxisRubric {
  const petNoise = clampTrait(pet.noise); // 1=quietest, 5=most vocal
  const userNoise = readSelectIndex(answers, "noise"); // 0..4 (higher = more tolerant)
  const quiet = readSelectIndex(answers, "quiet"); // 0/1
  const sleep = readSelectIndex(answers, "sleep"); // 0=early
  const tolScale = userNoise !== undefined ? userNoise + 1 : undefined; // 1..5
  const wantsQuiet = quiet === 1;
  const earlySleep = sleep === 0;
  const sleepMissing = sleep === undefined;

  const evZhParts = [`聲量${petNoise}/5(1靜5吵)`];
  const evEnParts = [`pet noise ${petNoise}/5 (1=quiet,5=vocal)`];
  if (wantsQuiet) {
    evZhParts.push("偏好安靜");
    evEnParts.push("wants quiet");
  }
  const sleepBucket =
    earlySleep && petNoise >= 2
      ? "e"
      : sleepMissing && petNoise >= 3
        ? "u"
        : "ok";
  if (sleepBucket === "e") {
    evZhParts.push("早睡");
    evEnParts.push("early sleeper");
  } else if (sleepBucket === "u") {
    evZhParts.push("作息未知");
    evEnParts.push("sleep unknown");
  }

  let base: number;
  let hasKnownGap = false;
  let hasMissing = sleepBucket === "u";
  let diffBucket: string;
  let codePrefix: string;
  let baseZh: string;
  let baseEn: string;

  if (tolScale === undefined) {
    diffBucket = "u";
    hasMissing = true;
    evZhParts.push("容忍未知");
    evEnParts.push("tol unknown");
    if (!wantsQuiet) {
      base = 14;
      codePrefix = "NU";
      baseZh = `噪音容忍度未填寫，毛孩聲量 ${petNoise}/5（1最安靜、5最常發聲），維持中性待確認`;
      baseEn = `Noise tolerance is unanswered; pet noise is ${petNoise}/5 (1=quietest, 5=most vocal), held neutral`;
    } else if (petNoise <= 2) {
      base = 18;
      codePrefix = "NP";
      baseZh = `毛孩聲量偏低（${petNoise}/5）符合安靜偏好，但噪音容忍度未填寫待確認`;
      baseEn = `Lower pet noise (${petNoise}/5) matches quiet preference; tolerance unanswered`;
    } else {
      base = 11;
      hasKnownGap = true;
      codePrefix = "NW";
      baseZh = `偏好安靜但毛孩聲量 ${petNoise}/5（較常發聲），且噪音容忍度未填寫`;
      baseEn = `Quiet preference conflicts with pet noise ${petNoise}/5 while tolerance is unanswered`;
    }
  } else {
    const effectiveTol = wantsQuiet ? Math.min(tolScale, 2) : tolScale;
    const diff = petNoise - effectiveTol;
    const sleepPenActive = sleepBucket === "e" || sleepBucket === "u";

    if (diff >= 3) {
      base = 7;
      hasKnownGap = true;
      diffBucket = "g3";
      codePrefix = "NG";
      evZhParts.push("差3級以上");
      evEnParts.push("gap 3+");
      baseZh = `毛孩聲量 ${petNoise}/5 遠高於有效耐受範圍（差距達 3 級以上）`;
      baseEn = `Pet noise (${petNoise}/5) exceeds effective limit by 3+ levels`;
    } else if (diff === 2) {
      base = 12;
      hasKnownGap = true;
      diffBucket = "g2";
      codePrefix = "NM";
      evZhParts.push("差+2級");
      evEnParts.push("gap +2");
      baseZh = `毛孩聲量 ${petNoise}/5 高於有效耐受範圍（${effectiveTol}/5）2 級`;
      baseEn = `Pet noise (${petNoise}/5) exceeds effective limit (${effectiveTol}/5) by 2 levels`;
    } else if (diff === 1) {
      base = 15;
      hasKnownGap = true;
      diffBucket = "g1";
      codePrefix = "NS";
      evZhParts.push("差+1級");
      evEnParts.push("gap +1");
      baseZh = `毛孩聲量 ${petNoise}/5 略高於有效耐受上限（${effectiveTol}/5）`;
      baseEn = `Pet noise (${petNoise}/5) slightly exceeds effective limit (${effectiveTol}/5)`;
    } else if (petNoise === 1) {
      // Any effectiveTol >= 1 shares one canonical key (zero drift across redundant higher tolerances).
      base = 20;
      diffBucket = "ok1";
      codePrefix = "NF";
      evZhParts.push("容忍充足");
      evEnParts.push("tol sufficient");
      baseZh = `毛孩聲量 1/5（最低級）符合耐受上限${wantsQuiet ? "與安靜偏好" : ""}`;
      baseEn = `Pet noise (1/5, quietest tier) fits tolerance${wantsQuiet ? " and quiet preference" : ""}`;
    } else if (petNoise === 2 && wantsQuiet) {
      // effectiveTol === 2 is the only non-gap case when wantsQuiet=true; tolScale 2..5 share one key.
      base = 19;
      diffBucket = "q2";
      codePrefix = "NE";
      evZhParts.push("符合安靜上限");
      evEnParts.push("within quiet cap");
      baseZh = "毛孩聲量 2/5 符合安靜偏好與有效耐受上限（2/5，非最低 1/5）";
      baseEn = "Pet noise (2/5) fits quiet preference at effective ceiling (2/5, above lowest 1/5)";
    } else if (diff === 0 && petNoise === 2) {
      base = 19;
      diffBucket = "eq2";
      codePrefix = "NE";
      evZhParts.push("貼近上限");
      evEnParts.push("at ceiling");
      baseZh = "毛孩聲量 2/5 貼近有效耐受上限（2/5），達標但無額外餘裕";
      baseEn = "Pet noise (2/5) sits at effective ceiling (2/5) without extra margin";
    } else if (diff === 0) {
      base = 17;
      diffBucket = `eq${petNoise}`;
      codePrefix = "NE";
      evZhParts.push("貼近上限");
      evEnParts.push("at ceiling");
      baseZh = `毛孩聲量 ${petNoise}/5 剛好觸及有效耐受上限（${effectiveTol}/5），無額外餘裕`;
      baseEn = `Pet noise (${petNoise}/5) sits exactly at effective tolerance ceiling (${effectiveTol}/5)`;
    } else {
      // diff < 0 and !wantsQuiet for petNoise 2, 3, or 4: all tolerances strictly above petNoise share one key.
      diffBucket = `lt${petNoise}`;
      codePrefix = "NF";
      evZhParts.push("高於需求");
      evEnParts.push("above pet noise");
      if (petNoise === 2) {
        base = 20;
        baseZh = "毛孩聲量 2/5 低於你的耐受上限，餘裕充足";
        baseEn = "Pet noise (2/5) sits comfortably below your tolerance ceiling";
      } else if (petNoise === 3) {
        base = 19;
        baseZh = "毛孩聲量 3/5（中等）低於你的耐受上限，仍需留意固定發聲時段";
        baseEn = "Moderate pet noise (3/5) sits below your tolerance ceiling with occasional vocalizing";
      } else {
        base = 18;
        baseZh = `毛孩聲量 ${petNoise}/5（較高發聲需求）低於你的耐受上限`;
        baseEn = `Higher pet noise (${petNoise}/5) sits below your tolerance ceiling`;
      }
    }

    if (sleepPenActive && sleepBucket === "e" && petNoise >= 4) {
      baseZh += "，且早睡作息需留意夜間發聲";
      baseEn += "; early sleep schedule is sensitive to night vocalizing";
    }
  }

  const sleepPen = sleepBucket === "e" || sleepBucket === "u" ? 1 : 0;
  if (sleepBucket === "e" && petNoise < 4) {
    baseZh += "，且早睡作息需留意休息時段";
    baseEn += "; early sleep schedule should note rest hours";
  } else if (sleepBucket === "u") {
    baseZh += "（睡眠作息未填寫待確認）";
    baseEn += " (sleep schedule unanswered)";
  }

  const rawHi = base - sleepPen;
  const { hi, lo } = toSpreadOneRange(rawHi);
  const kind: DimensionAssessmentKind =
    hasKnownGap && hasMissing
      ? "mixed"
      : hasKnownGap
        ? "known_gap"
        : hasMissing
          ? "needs_confirm"
          : "aligned";
  const signature = `N:${petNoise}|${wantsQuiet ? 1 : 0}|${diffBucket}|${sleepBucket}`;

  const options: AxisRubricOption[] = [
    {
      code: `${codePrefix}1`,
      score: hi,
      kind,
      reasonZh:
        hi === 20
          ? `${baseZh}，條件充分且有餘裕。`
          : `${baseZh}，給 ${hi} 分。`,
      reasonEn:
        hi === 20
          ? `${baseEn}; ample margin across known fields.`
          : `${baseEn} (${hi}/20).`,
    },
    {
      code: `${codePrefix}2`,
      score: lo,
      kind,
      reasonZh:
        hi === 20
          ? `${baseZh}，但僅知每日累計叫聲級距與 1–5 聲量量表，尚不能確定單一時段發聲集中度。`
          : `${baseZh}，採保守評估 ${lo} 分。`,
      reasonEn:
        hi === 20
          ? `${baseEn}, though only daily total range and 1–5 noise tier are known without peak-hour timing.`
          : `${baseEn}; scored conservatively at ${lo}/20.`,
    },
  ];

  return {
    axis: "noise",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
  };
}

function buildCareRubric(
  answers: Answers,
  pet: DimensionPetInput,
): AxisRubric {
  const grooming = clampTrait(pet.grooming);
  const trainability = clampTrait(pet.trainability);
  const specialNeeds = pet.specialNeeds === true;
  const groom = readSelectIndex(answers, "groom");
  const clean = readSelectIndex(answers, "clean");
  const shed = readSelectIndex(answers, "shed");
  const allergy = readSelectIndex(answers, "allergy");
  const money = readExplicitMoneyIndex(answers); // "0" (規劃中) treated as undefined
  const patience = readSelectIndex(answers, "patience");
  const experience = readSelectIndex(answers, "experience");
  const careCheckup = readCheckbox(answers, "careCheckup");
  const skill2 = readCheckbox(answers, "skill2");

  const evZhParts = [
    `梳理需求${grooming}/5`,
    `可訓${trainability}/5`,
    specialNeeds ? "特殊需求" : "無特殊需求",
  ];
  const evEnParts = [
    `grooming ${grooming}/5`,
    `train ${trainability}/5`,
    specialNeeds ? "special needs" : "no special needs",
  ];
  const notesZh: string[] = [];
  const notesEn: string[] = [];
  let hasKnownGap = false;
  let hasMissing = false;

  // 1. Grooming frequency (canonicalized across all values when grooming <= 2 so low demand never drifts).
  let groomPen = 0;
  let groomBucket: string;
  if (groom === undefined) {
    groomPen = 2;
    groomBucket = "u";
    hasMissing = true;
    evZhParts.push("梳毛未知");
    evEnParts.push("brush unknown");
    notesZh.push("梳毛頻率未填寫（待確認）");
    notesEn.push("grooming frequency unanswered");
  } else if (grooming <= 2) {
    groomPen = 0;
    groomBucket = "low";
    evZhParts.push("梳毛滿足低需求");
    evEnParts.push("brush covers low demand");
    notesZh.push(`已填寫梳毛頻率且滿足低梳理需求（${grooming}/5）`);
    notesEn.push(`planned brushing meets low grooming demand (${grooming}/5)`);
  } else if (grooming === 3) {
    groomBucket = String(groom);
    evZhParts.push(`梳毛${optLabel("groom", groom, false)}`);
    evEnParts.push(`brush ${optLabel("groom", groom, true)}`);
    if (groom === 0) {
      groomPen = 3;
      hasKnownGap = true;
      notesZh.push("梳理需求 3/5 高於每週梳毛頻率");
      notesEn.push("grooming demand (3/5) exceeds weekly brushing");
    } else if (groom === 1) {
      groomPen = 2;
      hasKnownGap = true;
      notesZh.push("梳理需求 3/5 略高於隔天梳毛頻率");
      notesEn.push("grooming demand (3/5) slightly exceeds every-other-day brushing");
    } else {
      groomPen = 1;
      notesZh.push("毛孩梳理需求屬中等（3/5），需固定維護");
      notesEn.push("moderate grooming demand (3/5) requires steady upkeep");
    }
  } else {
    groomBucket = String(groom);
    evZhParts.push(`梳毛${optLabel("groom", groom, false)}`);
    evEnParts.push(`brush ${optLabel("groom", groom, true)}`);
    if (groom === 0) {
      groomPen = 6;
      hasKnownGap = true;
      notesZh.push(`毛孩梳理需求 ${grooming}/5 遠高於每週梳毛頻率`);
      notesEn.push(`grooming demand (${grooming}/5) far exceeds weekly brushing`);
    } else if (groom === 1) {
      groomPen = 4;
      hasKnownGap = true;
      notesZh.push(`梳理需求 ${grooming}/5 高於隔天梳毛頻率`);
      notesEn.push(`grooming demand (${grooming}/5) exceeds every-other-day brushing`);
    } else {
      groomPen = 2;
      notesZh.push(`毛孩梳理需求達 ${grooming}/5，屬高頻整理負擔`);
      notesEn.push(`high grooming demand (${grooming}/5) requires daily upkeep`);
    }
  }

  // 2. Shedding tolerance (canonicalized when low demand or within equivalent tiers).
  let shedPen = 0;
  let shedBucket: string;
  if (grooming <= 2) {
    shedBucket = "na";
  } else if (shed === undefined) {
    shedPen = 1;
    shedBucket = "u";
    hasMissing = true;
    evZhParts.push("掉毛容忍未知");
    evEnParts.push("shed tol unknown");
    notesZh.push("掉毛容忍度未填寫");
    notesEn.push("shedding tolerance unanswered");
  } else if (grooming === 3) {
    if (shed === 0) {
      shedPen = 1;
      shedBucket = "0";
      hasKnownGap = true;
      evZhParts.push("掉毛容忍0次");
      evEnParts.push("shed tol 0/wk");
      notesZh.push("掉毛容忍度偏低（每週 0 次）搭配中等梳理需求");
      notesEn.push("0 cleanups/week tolerance with moderate grooming demand");
    } else {
      shedPen = 0;
      shedBucket = "1+";
    }
  } else {
    if (shed <= 1) {
      shedPen = 1;
      shedBucket = "01";
      hasKnownGap = true;
      evZhParts.push("掉毛容忍≤2次");
      evEnParts.push("shed tol <=2/wk");
      notesZh.push("掉毛容忍度偏低（每週 2 次以下）搭配高梳理需求");
      notesEn.push("lower shedding tolerance (<=2 cleanups/week) with high grooming demand");
    } else {
      shedPen = 0;
      shedBucket = "2+";
    }
  }

  // 3. Daily cleaning readiness (invariant to ordinal fields).
  let cleanPen = 0;
  let cleanBucket: string;
  if (clean === undefined) {
    cleanPen = 1;
    cleanBucket = "u";
    hasMissing = true;
    evZhParts.push("清潔未知");
    evEnParts.push("clean unknown");
    notesZh.push("每日清潔意願未填寫");
    notesEn.push("daily cleaning readiness unanswered");
  } else if (clean === 0 && grooming >= 3) {
    cleanPen = 1;
    cleanBucket = "0";
    evZhParts.push("難每天清潔");
    evEnParts.push("no daily clean");
    notesZh.push("無法每天清潔搭配中等以上梳理需求");
    notesEn.push("cannot clean daily with moderate-or-higher grooming");
  } else {
    cleanBucket = "ok";
  }

  // 4. Training patience & experience (canonicalized across equivalent tiers).
  let trainPatiencePen = 0;
  const expBucket = experience === undefined ? "u" : experience === 1 ? "1" : "0";
  let patBucket = "na";
  if (trainability <= 2) {
    evZhParts.push(experience === 0 ? "新手" : experience === 1 ? "有經驗" : "經驗未知");
    evEnParts.push(experience === 0 ? "first-time" : experience === 1 ? "experienced" : "exp unknown");
    if (experience === 0) {
      trainPatiencePen += 2;
      hasKnownGap = true;
      notesZh.push(`新手遇低可訓練度（${trainability}/5）`);
      notesEn.push(`first-time adopter with lower trainability (${trainability}/5)`);
    } else if (experience === undefined) {
      trainPatiencePen += 1;
      hasMissing = true;
      notesZh.push(`飼養經驗未填寫（可訓練度 ${trainability}/5）`);
      notesEn.push(`experience unanswered (trainability ${trainability}/5)`);
    } else {
      trainPatiencePen += 1;
      notesZh.push(`可訓練度偏低（${trainability}/5），需更多引導耐心`);
      notesEn.push(`lower trainability (${trainability}/5) calls for extra guidance`);
    }

    if (patience === undefined) {
      trainPatiencePen += 1;
      patBucket = "u";
      hasMissing = true;
      evZhParts.push("耐心未知");
      evEnParts.push("patience unknown");
      notesZh.push("訓練耐心未填寫");
      notesEn.push("training patience unanswered");
    } else if (patience === 0) {
      trainPatiencePen += 2;
      patBucket = "0";
      hasKnownGap = true;
      evZhParts.push("耐心<5分");
      evEnParts.push("patience <5m");
      notesZh.push("每日可訓練時間少於 5 分鐘");
      notesEn.push("under 5 min/day training patience");
    } else if (patience === 1) {
      trainPatiencePen += 1;
      patBucket = "1";
      hasKnownGap = true;
      evZhParts.push("耐心5-14分");
      evEnParts.push("patience 5-14m");
      notesZh.push("每日可訓練時間為 5–14 分鐘");
      notesEn.push("5–14 min/day training patience");
    } else {
      patBucket = "2+";
    }
  } else if (trainability === 3) {
    if (experience === 0) {
      trainPatiencePen += 1;
      notesZh.push("新手搭配中等可訓練度（3/5）");
      notesEn.push("first-time adopter with moderate trainability (3/5)");
    } else if (experience === undefined) {
      trainPatiencePen += 1;
      hasMissing = true;
      notesZh.push("飼養經驗未填寫");
      notesEn.push("experience unanswered");
    }
    if (patience === undefined) {
      trainPatiencePen += 1;
      patBucket = "u";
      hasMissing = true;
      evZhParts.push("耐心未知");
      evEnParts.push("patience unknown");
      notesZh.push("訓練耐心未填寫");
      notesEn.push("training patience unanswered");
    } else if (patience <= 1) {
      trainPatiencePen += 1;
      patBucket = "01";
      hasKnownGap = true;
      evZhParts.push("耐心<15分");
      evEnParts.push("patience <15m");
      notesZh.push("每日可訓練時間少於 15 分鐘搭配中等可訓練度（3/5）");
      notesEn.push("under 15 min/day patience with moderate trainability (3/5)");
    } else {
      patBucket = "2+";
    }
  }

  // 5. Money budget: `"0"` ("規劃中") is treated strictly as unknown (not conflict, not worse than `"1"`).
  let moneyPen = 0;
  let moneyBucket: string;
  if (money === undefined) {
    moneyPen = 1;
    moneyBucket = "u";
    hasMissing = true;
    evZhParts.push("預算未定");
    evEnParts.push("budget undecided");
    notesZh.push("照護預算尚未確定（未填寫或規劃中，不視為衝突）");
    notesEn.push("care budget undecided (unanswered or undecided, not treated as a conflict)");
  } else if (money === 1) {
    if (specialNeeds || grooming >= 4) {
      moneyPen = 2;
      moneyBucket = "1";
      hasKnownGap = true;
      evZhParts.push("預算3千以下");
      evEnParts.push("budget <NT$3,000");
      notesZh.push("預算在 3,000 元以下搭配較高照護或梳理需求");
      notesEn.push("budget under NT$3,000 with elevated care or grooming demand");
    } else if (grooming === 3) {
      moneyPen = 1;
      moneyBucket = "1";
      evZhParts.push("預算3千以下");
      evEnParts.push("budget <NT$3,000");
      notesZh.push("預算在 3,000 元以下搭配中等梳理需求（3/5）");
      notesEn.push("budget under NT$3,000 with moderate grooming (3/5)");
    } else {
      moneyPen = 0;
      moneyBucket = "ok";
    }
  } else {
    moneyPen = 0;
    moneyBucket = "ok";
  }

  // 6. Special needs support (missing fields remain honest `needs_confirm`, never treated as refusal).
  let specialPen = 0;
  const skill2Bucket = !specialNeeds
    ? "na"
    : skill2 === true
      ? "1"
      : skill2 === false
        ? "0"
        : "u";
  const checkupBucket = !specialNeeds
    ? "na"
    : careCheckup === true
      ? "1"
      : careCheckup === false
        ? "0"
        : "u";
  if (specialNeeds) {
    specialPen += 2;
    if (skill2 === false) {
      specialPen += 2;
      hasKnownGap = true;
      evZhParts.push("不會給藥");
      evEnParts.push("no med skill");
      notesZh.push("特殊需求缺少給藥技能支援");
      notesEn.push("special needs lack medication skill");
    } else if (skill2 === undefined) {
      specialPen += 1;
      hasMissing = true;
      evZhParts.push("給藥未知");
      evEnParts.push("med unknown");
      notesZh.push("給藥意願未填寫（待確認）");
      notesEn.push("medication readiness unanswered");
    } else {
      evZhParts.push("會給藥");
      evEnParts.push("med ok");
    }

    if (careCheckup === false) {
      specialPen += 2;
      hasKnownGap = true;
      evZhParts.push("未規劃健檢");
      evEnParts.push("no checkup plan");
      notesZh.push("特殊需求未規劃定期健檢");
      notesEn.push("special needs lack regular check-up plan");
    } else if (careCheckup === undefined) {
      specialPen += 1;
      hasMissing = true;
      evZhParts.push("健檢未知");
      evEnParts.push("checkup unknown");
      notesZh.push("定期健檢意願未填寫（待確認）");
      notesEn.push("regular check-up readiness unanswered");
    } else {
      evZhParts.push("願健檢");
      evEnParts.push("checkups ok");
    }
    if (skill2 === true && careCheckup === true) {
      notesZh.push("毛孩有特殊照護需求，雖已確認支援仍屬較高持續照護負擔");
      notesEn.push("pet has special care needs requiring ongoing attention despite confirmed support");
    }
  }

  const nonAllergyPen =
    groomPen + shedPen + cleanPen + trainPatiencePen + moneyPen + specialPen;

  // 7. Allergy (reversed: 2 <= 1 <= 0; undefined stays neutral/unconfirmed).
  if (allergy === 2 && grooming >= 4) {
    const allergy1RawHi = 20 - (nonAllergyPen + 3);
    const rawScore2 = Math.min(5, allergy1RawHi - 4);
    const warnZh = `重度過敏搭配高梳理需求（${grooming}/5），風險極高；請勿假設低敏，須先諮詢醫師與收容所`;
    const warnEn = `Severe allergies with high grooming demand (${grooming}/5) carry severe risk; do not assume hypoallergenic—consult a doctor first`;

    if (rawScore2 <= 0) {
      return {
        axis: "care",
        evidenceZh: `梳理需求${grooming}/5,重度過敏,多重照護限制${hasMissing ? ",含未填" : ""}`,
        evidenceEn: `grooming ${grooming}/5, severe allergy, compounded limits${hasMissing ? ", missing info" : ""}`,
        signature: `C:A2F|${grooming >= 4 ? "hi" : "lo"}|${hasMissing ? 1 : 0}`,
        options: [
          {
            code: "CA0",
            score: 0,
            kind: hasMissing ? "mixed" : "known_gap",
            reasonZh: `${warnZh}，且多項照護條件同時受限，評為 0 分。`,
            reasonEn: `${warnEn}; multiple care limits stack heavily (0/20).`,
          },
        ],
      };
    }

    if (rawScore2 === 5) {
      return {
        axis: "care",
        evidenceZh: `梳理需求${grooming}/5,重度過敏${hasMissing ? ",含未填" : ""}`,
        evidenceEn: `grooming ${grooming}/5, severe allergy${hasMissing ? ", missing info" : ""}`,
        signature: `C:A2C|hi|${hasMissing ? 1 : 0}`,
        options: [
          {
            code: "CA1",
            score: 5,
            kind: hasMissing ? "mixed" : "known_gap",
            reasonZh: `${warnZh}，最高僅給 5 分。`,
            reasonEn: `${warnEn} (capped at 5/20).`,
          },
          {
            code: "CA2",
            score: 4,
            kind: hasMissing ? "mixed" : "known_gap",
            reasonZh: `${warnZh}，採保守 4 分評估。`,
            reasonEn: `${warnEn}; scored conservatively at 4/20.`,
          },
        ],
      };
    }

    return {
      axis: "care",
      evidenceZh: `${evZhParts.join(",")},重度過敏`,
      evidenceEn: `${evEnParts.join(", ")}, severe allergy`,
      signature: `C:A2:${rawScore2}|${grooming}|${groomBucket}|${shedBucket}|${cleanBucket}|${expBucket}|${patBucket}|${moneyBucket}|${skill2Bucket}|${checkupBucket}`,
      options: [
        {
          code: "CA1",
          score: rawScore2,
          kind: hasMissing ? "mixed" : "known_gap",
          reasonZh: `${warnZh}；${notesZh.join("、")}，給 ${rawScore2} 分。`,
          reasonEn: `${warnEn}; ${notesEn.join("; ")} (${rawScore2}/20).`,
        },
        {
          code: "CA2",
          score: rawScore2 - 1,
          kind: hasMissing ? "mixed" : "known_gap",
          reasonZh: `${warnZh}；${notesZh.join("、")}，採保守 ${rawScore2 - 1} 分評估。`,
          reasonEn: `${warnEn}; ${notesEn.join("; ")}; scored conservatively at ${rawScore2 - 1}/20.`,
        },
      ],
    };
  }

  let allergyPen = 0;
  let allergyBucket: string;
  if (allergy === undefined) {
    allergyPen = 3;
    allergyBucket = "u";
    hasMissing = true;
    evZhParts.push("過敏未知");
    evEnParts.push("allergy unknown");
    notesZh.push("過敏程度未填寫（待確認）");
    notesEn.push("allergy severity unanswered");
  } else if (allergy === 0) {
    allergyBucket = "0";
    evZhParts.push("無過敏");
    evEnParts.push("no allergy");
  } else if (allergy === 1) {
    allergyPen = grooming <= 2 ? 1 : grooming === 3 ? 2 : 3;
    allergyBucket = "1";
    if (grooming >= 3) hasKnownGap = true;
    evZhParts.push("輕度過敏");
    evEnParts.push("mild allergy");
    notesZh.push(`已填寫輕度過敏（梳理需求 ${grooming}/5）`);
    notesEn.push(`mild allergy noted (grooming ${grooming}/5)`);
  } else {
    // allergy === 2 && grooming <= 3
    allergyPen = 8;
    allergyBucket = "2";
    hasKnownGap = true;
    evZhParts.push("重度過敏");
    evEnParts.push("severe allergy");
    notesZh.push(
      `已填寫重度過敏；即使梳理需求為 ${grooming}/5，仍不可推測為低敏，領養前須諮詢醫師並近距離測試`,
    );
    notesEn.push(
      `severe allergies noted; even at grooming ${grooming}/5, do not assume hypoallergenic—consult a doctor first`,
    );
  }

  const rawHi = 20 - (nonAllergyPen + allergyPen);
  const kind: DimensionAssessmentKind =
    allergy === 2
      ? "mixed"
      : hasKnownGap && hasMissing
        ? "mixed"
        : hasKnownGap
          ? "known_gap"
          : hasMissing
            ? "needs_confirm"
            : "aligned";

  if (allergy === 2 && rawHi <= 0) {
    return {
      axis: "care",
      evidenceZh: `梳理需求${grooming}/5,重度過敏,多重照護限制${hasMissing ? ",含未填" : ""}`,
      evidenceEn: `grooming ${grooming}/5, severe allergy, compounded limits${hasMissing ? ", missing info" : ""}`,
      signature: `C:A2F|lo|${hasMissing ? 1 : 0}`,
      options: [
        {
          code: "CA0",
          score: 0,
          kind: "mixed",
          reasonZh: `已填寫重度過敏；即使梳理需求為 ${grooming}/5，仍不可推測為低敏，且多項照護條件同時受限，評為 0 分。`,
          reasonEn: `Severe allergies noted; even at grooming ${grooming}/5, do not assume hypoallergenic—compounded care limits yield 0/20.`,
        },
      ],
    };
  }

  // Keep allergy=1 strictly <= allergy=0 even when allergy=0 hits the [1, 0] floor.
  const allergy0RawHi = 20 - nonAllergyPen;
  if (allergy === 1 && allergy0RawHi <= 1) {
    return {
      axis: "care",
      evidenceZh: `整理與照護多重限制,輕度過敏${hasMissing ? ",含未填" : ""}`,
      evidenceEn: `multiple care limits, mild allergy${hasMissing ? ", missing info" : ""}`,
      signature: `C:A1F|${hasMissing ? 1 : 0}`,
      options: [
        {
          code: "CG0",
          score: 0,
          kind,
          reasonZh: `輕度過敏搭配多項整理與照護條件同時受限${hasMissing ? "且含未填項目" : ""}，評為 0 分。`,
          reasonEn: `Mild allergy with compounded grooming and care limits${hasMissing ? " and unanswered items" : ""} (0/20).`,
        },
      ],
    };
  }

  if (rawHi <= 1) {
    return {
      axis: "care",
      evidenceZh: `整理與照護多重限制${allergy === 1 ? ",輕度過敏" : ""}${hasMissing ? ",含未填" : ""}`,
      evidenceEn: `multiple care limits${allergy === 1 ? ", mild allergy" : ""}${hasMissing ? ", missing info" : ""}`,
      signature: `C:FLOOR|${allergyBucket}|${hasMissing ? 1 : 0}`,
      options: [
        {
          code: "CG1",
          score: 1,
          kind,
          reasonZh: `多項整理與照護條件同時受限${hasMissing ? "且含未填項目" : ""}，達最低評分區間。`,
          reasonEn: `Multiple grooming and care constraints stack heavily${hasMissing ? " with unanswered items" : ""}, reaching the lowest tier.`,
        },
        {
          code: "CG2",
          score: 0,
          kind,
          reasonZh: `多項整理與照護條件明顯超出負荷${hasMissing ? "且含未填項目" : ""}，採最低 0 分評估。`,
          reasonEn: `Multiple grooming and care limits severely exceed capacity${hasMissing ? " with unanswered items" : ""}; rated 0/20.`,
        },
      ],
    };
  }

  const { hi, lo } = toSpreadOneRange(rawHi);
  const prefix =
    allergy === 2
      ? "CA"
      : allergy === undefined || groom === undefined
        ? "CU"
        : hasKnownGap && hi <= 12
          ? "CG"
          : hasKnownGap
            ? "CM"
            : "CF";

  const signature = `C:${grooming}|${trainability <= 2 ? "l" : trainability}|${specialNeeds ? 1 : 0}|${allergyBucket}|${groomBucket}|${shedBucket}|${cleanBucket}|${expBucket}|${patBucket}|${moneyBucket}|${skill2Bucket}|${checkupBucket}`;
  const summaryZh = notesZh.join("；");
  const summaryEn = notesEn.join("; ");
  const options: AxisRubricOption[] = [
    {
      code: `${prefix}1`,
      score: hi,
      kind,
      reasonZh:
        hi === 20
          ? `${summaryZh}，條件充分且有餘裕。`
          : `${summaryZh}，給 ${hi} 分。`,
      reasonEn:
        hi === 20
          ? `${summaryEn}; ample margin across known fields.`
          : `${summaryEn} (${hi}/20).`,
    },
    {
      code: `${prefix}2`,
      score: lo,
      kind,
      reasonZh:
        hi === 20
          ? `${summaryZh}，但僅知梳理需求 ${grooming}/5 級距與預算級距，尚不能確定實際掉毛量與每次整理耗時。`
          : `${summaryZh}，採保守評估 ${lo} 分。`,
      reasonEn:
        hi === 20
          ? `${summaryEn}, though only grooming tier ${grooming}/5 and budget range are known without exact shedding or upkeep time.`
          : `${summaryEn}; scored conservatively at ${lo}/20.`,
    },
  ];

  return {
    axis: "care",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
  };
}

function buildHouseholdRubric(
  answers: Answers,
  pet: DimensionPetInput,
): AxisRubric {
  const friendliness = clampTrait(pet.friendliness);
  const childFit = triBool(pet.childFit);
  const petFit = triBool(pet.petFit);
  const kids = readSelectIndex(answers, "kids");
  const other = readSelectIndex(answers, "other");
  const skill5 = readCheckbox(answers, "skill5");

  const evZhParts = [
    `親人${friendliness}/5`,
    `兒童:${triFitZh(childFit)}`,
    `寵物:${triFitZh(petFit)}`,
  ];
  const evEnParts = [
    `friendly ${friendliness}/5`,
    `child:${triFitEn(childFit)}`,
    `pet:${triFitEn(petFit)}`,
  ];
  if (kids !== undefined) {
    evZhParts.push(kids === 1 ? "有幼兒" : "無幼兒");
    evEnParts.push(kids === 1 ? "has kids" : "no kids");
  } else {
    evZhParts.push("幼兒未知");
    evEnParts.push("kids unknown");
  }
  if (other !== undefined) {
    evZhParts.push(other === 1 ? "有其他動物" : "無其他動物");
    evEnParts.push(other === 1 ? "has other pets" : "no other pets");
  } else {
    evZhParts.push("其他動物未知");
    evEnParts.push("other pets unknown");
  }
  if (skill5 === true) {
    evZhParts.push("會顧膽小");
    evEnParts.push("shy-pet skill");
  }

  const signature = `H:${friendliness}|${childFit === null ? "u" : childFit ? 1 : 0}|${petFit === null ? "u" : petFit ? 1 : 0}|${kids ?? "u"}|${other ?? "u"}|${skill5 === undefined ? "u" : skill5 ? 1 : 0}`;
  let options: AxisRubricOption[];

  const childConflict = kids === 1 && childFit === false;
  const petConflict = other === 1 && petFit === false;
  const childUnknown = kids === 1 && childFit === null;
  const petUnknown = other === 1 && petFit === null;

  if (childConflict && petConflict) {
    options = [
      {
        code: "HX1",
        score: 3,
        kind: "known_gap",
        reasonZh: "收容所紀錄標示與幼兒及其他寵物皆不相容，同住安全與緊迫風險極高。",
        reasonEn: "Marked incompatible with both young children and other pets; severe safety and stress risk.",
      },
      {
        code: "HX2",
        score: 1,
        kind: "known_gap",
        reasonZh: "家庭成員條件與毛孩相容紀錄出現雙重明確衝突，不建議直接混住。",
        reasonEn: "Dual confirmed incompatibility with both children and other pets; cohabitation not advised.",
      },
    ];
  } else if (childConflict || petConflict) {
    const kind: DimensionAssessmentKind =
      childUnknown || petUnknown ? "mixed" : "known_gap";
    const conflictZh = childConflict ? "與幼兒不相容" : "與其他寵物不相容";
    const conflictEn = childConflict
      ? "not compatible with young children"
      : "not compatible with other pets";
    const extraUnkZh =
      childUnknown || petUnknown
        ? `；另有${childUnknown ? "兒童" : "其他寵物"}相處評估為未知（不視為不相容）`
        : "";
    const extraUnkEn =
      childUnknown || petUnknown
        ? `; ${childUnknown ? "child" : "other-pet"} fit is unknown (not treated as incompatible)`
        : "";
    options = [
      {
        code: "HG1",
        score: 8,
        kind,
        reasonZh: `毛孩紀錄標示${conflictZh}${extraUnkZh}；僅在收容所評估具嚴格安全區隔方案時勉強討論。`,
        reasonEn: `Record marks pet ${conflictEn}${extraUnkEn}; discuss strict separation feasibility with shelter.`,
      },
      {
        code: "HG2",
        score: 5,
        kind,
        reasonZh: `收容所紀錄明確顯示${conflictZh}${extraUnkZh}，直接混住風險明顯。`,
        reasonEn: `Confirmed record shows ${conflictEn}${extraUnkEn}; direct cohabitation carries clear risk.`,
      },
    ];
  } else if (childUnknown || petUnknown) {
    const unkZh =
      childUnknown && petUnknown
        ? "兒童與其他寵物"
        : childUnknown
          ? "兒童"
          : "其他寵物";
    const unkEn =
      childUnknown && petUnknown
        ? "child and other-pet"
        : childUnknown
          ? "child"
          : "other-pet";
    options = [
      {
        code: "HU1",
        score: 16,
        kind: "needs_confirm",
        reasonZh: `${unkZh}相處評估目前未知（不視為不相容），親人友善度 ${friendliness}/5，建議安排受監督互動確認。`,
        reasonEn: `${unkEn} compatibility is unknown (not treated as incompatible); friendliness ${friendliness}/5—arrange a supervised intro.`,
      },
      {
        code: "HU2",
        score: 14,
        kind: "needs_confirm",
        reasonZh: `${unkZh}相處尚待確認（不視為不相容），資訊缺漏，扣 6 分待確認。`,
        reasonEn: `${unkEn} compatibility needs confirmation (not treated as incompatible); -6 pts pending verification.`,
      },
    ];
  } else if (kids === undefined || other === undefined) {
    const missZh =
      kids === undefined && other === undefined
        ? "幼兒與其他動物狀況"
        : kids === undefined
          ? "家有幼兒狀況"
          : "家有其他動物狀況";
    const missEn =
      kids === undefined && other === undefined
        ? "children and other-pet status"
        : kids === undefined
          ? "young children status"
          : "other animals status";
    options = [
      {
        code: "HQ1",
        score: 15,
        kind: "needs_confirm",
        reasonZh: `${missZh}未填寫，無法完整評估相容性，維持中性待確認（未知不視為不相容）。`,
        reasonEn: `${missEn} unanswered; kept neutral pending confirmation (unknown is not treated as incompatible).`,
      },
      {
        code: "HQ2",
        score: 13,
        kind: "needs_confirm",
        reasonZh: `因${missZh}未填寫，對友善度 ${friendliness}/5 採保守保留，扣 7 分。`,
        reasonEn: `Missing ${missEn} leads to a conservative rating for friendliness ${friendliness}/5 (-7 pts).`,
      },
    ];
  } else if (kids === 0 && other === 0 && friendliness <= 2 && skill5 === false) {
    options = [
      {
        code: "HS1",
        score: 17,
        kind: "known_gap",
        reasonZh: `無幼兒及其他動物衝突，但親人友善度偏低（${friendliness}/5）且未具備照顧膽小經驗，扣 3 分。`,
        reasonEn: `No child/pet conflict, but lower friendliness (${friendliness}/5) without shy-pet skill (-3 pts).`,
      },
      {
        code: "HS2",
        score: 15,
        kind: "known_gap",
        reasonZh: `親人友善度偏低（${friendliness}/5）且無相關安撫經驗，需較長信任建立期，扣 5 分。`,
        reasonEn: `Lower friendliness (${friendliness}/5) without shy-pet skill requires slower trust building (-5 pts).`,
      },
    ];
  } else if (kids === 0 && other === 0 && friendliness <= 2 && skill5 === undefined) {
    options = [
      {
        code: "HS3",
        score: 17,
        kind: "needs_confirm",
        reasonZh: `無幼兒及其他動物衝突，惟親人友善度偏低（${friendliness}/5）且照顧膽小經驗未填寫（待確認）。`,
        reasonEn: `No child/pet conflict, though friendliness is lower (${friendliness}/5) and shy-pet skill is unanswered.`,
      },
      {
        code: "HS4",
        score: 15,
        kind: "needs_confirm",
        reasonZh: `親人友善度偏低（${friendliness}/5）且缺乏照顧膽小經驗紀錄，採保守保留 15 分。`,
        reasonEn: `Lower friendliness (${friendliness}/5) with unanswered shy-pet skill; scored conservatively at 15/20.`,
      },
    ];
  } else {
    const noKidsNonConflict =
      kids === 0 && other === 0 && (childFit === false || petFit === false);
    const bothRecordsUnknown = childFit === null && petFit === null;
    const noteZh = noKidsNonConflict
      ? "目前無幼兒與其他動物，紀錄中不相容項目不構成衝突"
      : `家庭成員與相處紀錄相符（親人度 ${friendliness}/5）`;
    const noteEn = noKidsNonConflict
      ? "No young children or other animals at home, so flagged incompatibilities do not apply"
      : `Household setup aligns with compatibility records (friendliness ${friendliness}/5)`;

    let hi = 20;
    let hasMissing = false;
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];

    if (
      (kids === 1 && childFit === true && friendliness <= 3) ||
      (other === 1 && petFit === true && friendliness <= 3)
    ) {
      hi -= 2;
      caveatsZh.push(`親人友善度屬中等（${friendliness}/5）`);
      caveatsEn.push(`moderate friendliness (${friendliness}/5)`);
    } else if (kids === 0 && other === 0 && friendliness <= 2 && skill5 === true) {
      hi -= 2;
      caveatsZh.push(`親人友善度偏低（${friendliness}/5），需搭配照顧膽小經驗`);
      caveatsEn.push(`lower friendliness (${friendliness}/5), relying on shy-pet skill`);
    } else if (kids === 0 && other === 0 && friendliness === 3) {
      hi -= 1;
      caveatsZh.push("親人友善度屬中等（3/5），互動餘裕適中");
      caveatsEn.push("moderate friendliness (3/5) with modest margin");
    } else if (kids === 0 && other === 0 && friendliness === 4 && !bothRecordsUnknown && !(childFit === true && petFit === true)) {
      hi -= 1;
      caveatsZh.push("親人友善度為 4/5（非最高 5/5），且缺乏雙項正面相處紀錄作為滿分依據");
      caveatsEn.push("good friendliness (4/5, below 5/5) without both positive compatibility records for a full score");
    }

    if (kids === 0 && other === 0 && bothRecordsUnknown) {
      hasMissing = true;
      hi -= 1;
      caveatsZh.push("兒童與寵物相處紀錄皆為未知（不視為不相容），紀錄完整度偏低");
      caveatsEn.push("both child and pet fit records are unknown (not treated as incompatible); record completeness is lower");
    }

    hi = Math.max(16, Math.min(20, hi));
    const lo = Math.max(14, hi - (hasMissing ? 2 : 1));
    const kind: DimensionAssessmentKind = hasMissing
      ? "needs_confirm"
      : "aligned";

    if (caveatsZh.length > 0) {
      options = [
        {
          code: "HF1",
          score: hi,
          kind,
          reasonZh:
            hi === 20
              ? `${noteZh}，現有條件充分且有餘裕。`
              : `${noteZh}，考量${caveatsZh.join("、")}，給 ${hi} 分。`,
          reasonEn:
            hi === 20
              ? `${noteEn} with comfortable margin.`
              : `${noteEn}, accounting for ${caveatsEn.join("; ")} (${hi}/20).`,
        },
        {
          code: "HF2",
          score: lo,
          kind,
          reasonZh: `${noteZh}，但${caveatsZh.join("、")}，採保守評估 ${lo} 分。`,
          reasonEn: `${noteEn}, though ${caveatsEn.join("; ")}; scored conservatively at ${lo}/20.`,
        },
      ];
    } else {
      options = [
        {
          code: "HF1",
          score: hi,
          kind,
          reasonZh: `${noteZh}，條件充分且有餘裕。`,
          reasonEn: `${noteEn}; ample margin across known fields.`,
        },
        {
          code: "HF2",
          score: lo,
          kind,
          reasonZh: `${noteZh}（親人 ${friendliness}/5），但僅有二分相容標記與級距，尚不能確定個別情境的互動距離。`,
          reasonEn: `${noteEn} (friendliness ${friendliness}/5), though binary fit flags and tiers cannot confirm exact interaction pace.`,
        },
      ];
    }
  }

  return {
    axis: "household",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
  };
}

export function buildPetAxisRubrics(
  answers: Answers,
  petId: string,
  pet: DimensionPetInput,
  hard: boolean,
): PetAxisRubricSet {
  return {
    petId,
    hard,
    axes: [
      buildRoutineRubric(answers, pet),
      buildActivityRubric(answers, pet),
      buildNoiseRubric(answers, pet),
      buildCareRubric(answers, pet),
      buildHouseholdRubric(answers, pet),
    ],
  };
}

export const SINGLE_AXIS_SYSTEM_PROMPTS: Readonly<Record<DimensionId, string>> = {
  routine: [
    "你是動物認養「作息與獨處」單一面向評分專家。本請求只評估作息與獨處條件，不受其他面向影響。",
    "請對每個編號項目閱讀證據與該項列出的合法分數與理由，直接回傳最符合證據的整數分數（不可回傳索引）。",
    "評分標準：20分代表條件充分且有餘裕；18–19分表達剛好符合但接近條件界線，或存在具體資料限制（例如僅知時間級距、未能確定最長單次獨處時數、部分欄位未填）；更低分對應證據中的實際落差或風險。",
    "請具體辨別剛好足夠、有餘裕及實際風險；不可推測不存在的衝突，也不可刻意拉開差異。證據相同時給同分是合理的。",
    "只回傳純JSON物件，key為項目編號字串（\"0\"、\"1\"...），value必須是該項量尺明確列出的整數分數（例如{\"0\":20,\"1\":18}），不得輸出其他文字或欄位。",
  ].join("\n"),
  activity: [
    "你是動物認養「活動與空間」單一面向評分專家。本請求只評估陪玩時間、運動、空間、體型與活力條件，不受其他面向影響。",
    "請對每個編號項目閱讀證據與該項列出的合法分數與理由，直接回傳最符合證據的整數分數（不可回傳索引）。",
    "評分標準：20分代表條件充分且有餘裕；18–19分表達剛好符合但接近條件界線，或存在具體資料限制（例如只知活動時間下限、活動量級距、租屋規範或部分欄位未填）；更低分對應證據中的實際落差或風險。",
    "請具體辨別剛好足夠、有餘裕及實際風險；不可推測不存在的衝突，也不可刻意拉開差異。證據相同時給同分是合理的。",
    "只回傳純JSON物件，key為項目編號字串（\"0\"、\"1\"...），value必須是該項量尺明確列出的整數分數（例如{\"0\":20,\"1\":18}），不得輸出其他文字或欄位。",
  ].join("\n"),
  noise: [
    "你是動物認養「聲量與環境」單一面向評分專家。本請求只評估噪音容忍度、安靜偏好、早睡作息與毛孩聲量，不受其他面向影響。",
    "方向不可顛倒：毛孩聲量1最安靜、5最常發聲；容忍度數字越高越能接受叫聲。",
    "請對每個編號項目閱讀證據與該項列出的合法分數與理由，直接回傳最符合證據的整數分數（不可回傳索引）。",
    "評分標準：20分代表條件充分且有餘裕；18–19分表達剛好符合但貼近耐受上限，或存在具體資料限制（例如僅知每日累計叫聲級距、早睡作息或部分欄位未填）；更低分對應證據中的實際落差或風險。",
    "請具體辨別剛好足夠、有餘裕及實際風險；不可推測不存在的衝突，也不可刻意拉開差異。證據相同時給同分是合理的。",
    "只回傳純JSON物件，key為項目編號字串（\"0\"、\"1\"...），value必須是該項量尺明確列出的整數分數（例如{\"0\":20,\"1\":18}），不得輸出其他文字或欄位。",
  ].join("\n"),
  care: [
    "你是動物認養「整理與照護」單一面向評分專家。本請求只評估梳理需求、掉毛容忍、梳毛頻率、過敏程度、預算、經驗與特殊需求支援，不受其他面向影響。",
    "重度過敏絕不可推測低敏；低梳理需求不代表低過敏風險。",
    "請對每個編號項目閱讀證據與該項列出的合法分數與理由，直接回傳最符合證據的整數分數（不可回傳索引）。",
    "評分標準：20分代表條件充分且有餘裕；18–19分表達剛好符合但接近條件界線，或存在具體資料限制（例如僅知梳理需求與預算級距、輕度過敏或部分欄位未填）；更低分對應證據中的實際落差或風險。",
    "請具體辨別剛好足夠、有餘裕及實際風險；不可推測不存在的衝突，也不可刻意拉開差異。證據相同時給同分是合理的。",
    "只回傳純JSON物件，key為項目編號字串（\"0\"、\"1\"...），value必須是該項量尺明確列出的整數分數（例如{\"0\":20,\"1\":18}），不得輸出其他文字或欄位。",
  ].join("\n"),
  household: [
    "你是動物認養「家庭相處」單一面向評分專家。本請求只評估家有幼兒、其他動物、親人友善度與相容紀錄，不受其他面向影響。",
    "未知相容紀錄不得視為不相容；無幼兒或無其他動物時，對應不相容不構成衝突。",
    "請對每個編號項目閱讀證據與該項列出的合法分數與理由，直接回傳最符合證據的整數分數（不可回傳索引）。",
    "評分標準：20分代表條件充分且有餘裕；18–19分表達剛好符合但接近條件界線，或存在具體資料限制（例如僅有二分相容標記與親人級距、中等親人度或部分欄位未填）；更低分對應證據中的實際落差或風險。",
    "請具體辨別剛好足夠、有餘裕及實際風險；不可推測不存在的衝突，也不可刻意拉開差異。證據相同時給同分是合理的。",
    "只回傳純JSON物件，key為項目編號字串（\"0\"、\"1\"...），value必須是該項量尺明確列出的整數分數（例如{\"0\":20,\"1\":18}），不得輸出其他文字或欄位。",
  ].join("\n"),
};

export function buildSingleAxisSystemPrompt(
  axis: DimensionId,
  retryNote?: string,
): string {
  const base = SINGLE_AXIS_SYSTEM_PROMPTS[axis];
  return retryNote ? `${base}\n${retryNote}` : base;
}

export function buildSingleAxisUserContent(
  items: readonly SingleAxisRubricItem[],
): string {
  const blocks: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const lines = [`#${i} [${item.evidenceZh}]`];
    for (const o of item.options) {
      lines.push(`  ${o.score}分：${o.reasonZh}`);
    }
    blocks.push(lines.join("\n"));
  }
  const n = items.length;
  const footer =
    n > 0
      ? `請輸出key為"0"到"${n - 1}"共${n}項的純JSON物件，每個value必須是該項列出的合法整數分數（例如{"0":${items[0].options[0].score}}）。`
      : "請輸出合法分數JSON物件。";
  return [...blocks, footer].join("\n\n");
}

export type SingleAxisValidationFailure =
  | "invalid_shape"
  | "invalid_score"
  | "all_zero"
  | "uniform_batch_copy";

export type SingleAxisValidationOutcome =
  | { ok: true; choices: Map<string, SelectedAxisChoice> }
  | { ok: false; reason: SingleAxisValidationFailure; detail: string };

export function validateSingleAxisBatchChoices(
  raw: unknown,
  items: readonly SingleAxisRubricItem[],
): SingleAxisValidationOutcome {
  const n = items.length;
  if (n <= 0 || !raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      reason: "invalid_shape",
      detail: "頂層不是純JSON物件",
    };
  }
  const rec = raw as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (keys.length !== n) {
    return {
      ok: false,
      reason: "invalid_shape",
      detail: `key數量不符，預期${n}項（"0"到"${n - 1}"）`,
    };
  }

  const choices = new Map<string, SelectedAxisChoice>();
  const pickedScores: number[] = [];
  let hasNonZero = false;

  for (let i = 0; i < n; i++) {
    const k = String(i);
    if (!Object.hasOwn(rec, k)) {
      return {
        ok: false,
        reason: "invalid_shape",
        detail: `缺少項目編號"${k}"`,
      };
    }
    const item = items[i];
    const score = rec[k];
    const allowedScores = item.options.map((o) => o.score);
    if (
      typeof score !== "number" ||
      !Number.isInteger(score) ||
      score < 0 ||
      score > 20
    ) {
      return {
        ok: false,
        reason: "invalid_score",
        detail: `編號"${k}"分數無效（僅接受${allowedScores.join("或")}）`,
      };
    }
    const matched = item.options.find((o) => o.score === score);
    if (!matched) {
      return {
        ok: false,
        reason: "invalid_score",
        detail: `編號"${k}"分數不在該項量尺內（僅接受${allowedScores.join("或")}）`,
      };
    }
    if (matched.score > 0) hasNonZero = true;
    pickedScores.push(matched.score);
    choices.set(item.key, {
      axis: item.axis,
      code: matched.code,
      score: matched.score,
      kind: matched.kind,
      reasonZh: matched.reasonZh,
      reasonEn: matched.reasonEn,
    });
  }

  if (!hasNonZero && items.some((it) => it.options.some((o) => o.score > 0))) {
    return {
      ok: false,
      reason: "all_zero",
      detail: "整批分數皆為0",
    };
  }

  // Detect suspicious uniform copying across materially different tiers/ranges
  if (n >= 2 && pickedScores.every((s) => s === pickedScores[0])) {
    const hasAlignedPrimary = items.some((it) => it.options[0]?.kind === "aligned");
    const hasNonAlignedPrimary = items.some(
      (it) => it.options[0]?.kind !== "aligned",
    );
    const maxOf = (it: SingleAxisRubricItem) =>
      Math.max(...it.options.map((o) => o.score));
    const minOf = (it: SingleAxisRubricItem) =>
      Math.min(...it.options.map((o) => o.score));
    const maxSpread =
      Math.max(...items.map(maxOf)) - Math.min(...items.map(maxOf));
    const minSpread =
      Math.max(...items.map(minOf)) - Math.min(...items.map(minOf));
    if (
      (hasAlignedPrimary && hasNonAlignedPrimary) ||
      (n >= 4 && (maxSpread >= 3 || minSpread >= 3))
    ) {
      return {
        ok: false,
        reason: "uniform_batch_copy",
        detail: "不同條件與風險層級卻全批回傳同一分數，請依各項證據重新判斷",
      };
    }
  }

  return { ok: true, choices };
}

export function isValidDimensionId(value: string): value is DimensionId {
  return (DIMENSION_IDS as readonly string[]).includes(value);
}
