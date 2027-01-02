import { createHash } from "node:crypto";
import type { Answers } from "../../features/forms/fields";
import { lifestyleGroups } from "../../features/forms/lifestyle";
import {
  DIMENSION_IDS,
  type DimensionAssessmentKind,
  type DimensionId,
  type DimensionPetInput,
} from "./dimensions";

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
        v: 3,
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

  const evZhParts = [`獨立${ind}/5`, ageZh];
  const evEnParts = [`indep ${ind}/5`, ageEn];
  if (hours !== undefined) {
    evZhParts.push(`在家${optLabel("hours", hours, false)}`);
    evEnParts.push(`home ${optLabel("hours", hours, true)}`);
  } else {
    evZhParts.push("在家未知");
    evEnParts.push("home unknown");
  }
  if (work !== undefined) {
    evZhParts.push(`工作${optLabel("work", work, false)}`);
    evEnParts.push(`work ${optLabel("work", work, true)}`);
  } else {
    evZhParts.push("工作未知");
    evEnParts.push("work unknown");
  }
  if (trips !== undefined) {
    evZhParts.push(`外宿${optLabel("trips", trips, false)}`);
    evEnParts.push(`travel ${optLabel("trips", trips, true)}`);
  } else {
    evZhParts.push("外宿未知");
    evEnParts.push("travel unknown");
  }
  if (sleep !== undefined) {
    evZhParts.push(optLabel("sleep", sleep, false));
    evEnParts.push(optLabel("sleep", sleep, true));
  }
  if (prefInd === 1) {
    evZhParts.push("偏好獨立");
    evEnParts.push("prefers indep");
  }
  if (skill4 === true) {
    evZhParts.push("可長陪");
    evEnParts.push("long-company ok");
  }

  const signature = `R:${ind}|${stage}|${hours ?? "u"}|${work ?? "u"}|${trips ?? "u"}|${sleep ?? "u"}|${prefInd ?? "u"}|${skill4 ? 1 : 0}`;
  let options: AxisRubricOption[];

  if (hours === undefined) {
    options = [
      {
        code: "RU1",
        score: 14,
        kind: "needs_confirm",
        reasonZh: `平日在家時間未填寫，無法確認獨處適配度（毛孩獨立度 ${ind}/5、${ageZh}），維持中性待確認。`,
        reasonEn: `Daily hours at home are unanswered, so alone-time fit cannot be confirmed (independence ${ind}/5, ${ageEn}); kept neutral.`,
      },
      {
        code: "RU2",
        score: 12,
        kind: "needs_confirm",
        reasonZh: `平日在家時間未填寫且毛孩獨立度 ${ind}/5（${ageZh}），資訊不足以確認長時間獨處，採保守保留。`,
        reasonEn: `Hours at home are unanswered with independence ${ind}/5 (${ageEn}); insufficient data to confirm alone time, scored conservatively.`,
      },
    ];
  } else if (hours === 0 && ind <= 2) {
    options = [
      {
        code: "RG1",
        score: 9,
        kind: "known_gap",
        reasonZh: `每日在家少於 4 小時，但毛孩獨立度偏低（${ind}/5、${ageZh}），獨處時間過長，僅在有穩定探視後援時勉強可行。`,
        reasonEn: `Under 4 hours home daily conflicts with lower independence (${ind}/5, ${ageEn}); feasible only with reliable check-in backup.`,
      },
      {
        code: "RG2",
        score: 6,
        kind: "known_gap",
        reasonZh: `每日在家少於 4 小時搭配獨立度 ${ind}/5（${ageZh}），獨處壓力風險高，作息落差明顯。`,
        reasonEn: `Under 4 hours home daily paired with independence ${ind}/5 (${ageEn}) creates a clear alone-time gap.`,
      },
    ];
  } else if (
    (hours === 0 && ind === 3) ||
    (hours === 1 && ind <= 2) ||
    (trips === 2 && ind <= 3) ||
    (prefInd === 1 && ind <= 2)
  ) {
    const gapNotesZh: string[] = [];
    const gapNotesEn: string[] = [];
    if (hours === 0 && ind === 3) {
      gapNotesZh.push("每日在家少於 4 小時搭配中等獨立度（3/5）");
      gapNotesEn.push("under 4h home with moderate independence (3/5)");
    }
    if (hours === 1 && ind <= 2) {
      gapNotesZh.push(`每日在家 4–8 小時搭配較黏人毛孩（獨立度 ${ind}/5）`);
      gapNotesEn.push(`4–8h home with lower independence (${ind}/5)`);
    }
    if (trips === 2 && ind <= 3) {
      gapNotesZh.push("每週外宿易影響作息穩定");
      gapNotesEn.push("weekly overnight travel disrupts routine");
    }
    if (prefInd === 1 && ind <= 2) {
      gapNotesZh.push("偏好獨立與毛孩黏人傾向有落差");
      gapNotesEn.push(
        "preference for independence differs from pet closeness need",
      );
    }
    const summaryZh = gapNotesZh.join("、");
    const summaryEn = gapNotesEn.join("; ");
    options = [
      {
        code: "RM1",
        score: 13,
        kind: "known_gap",
        reasonZh: `${summaryZh}；可透過下班固定陪伴或替代照護銜接，扣 7 分反映協調負擔。`,
        reasonEn: `${summaryEn}; manageable with structured routines or backup care (-7 pts for coordination).`,
      },
      {
        code: "RM2",
        score: 10,
        kind: "known_gap",
        reasonZh: `${summaryZh}；日常陪伴與作息穩定落差明顯，需先確認長期照護備案，扣 10 分。`,
        reasonEn: `${summaryEn}; clear routine gap requiring confirmed long-term care backup (-10 pts).`,
      },
    ];
  } else if (
    (trips === 2 && ind >= 4) ||
    (trips === 1 && ind <= 3) ||
    (hours === 0 && ind === 4 && stage === "junior")
  ) {
    const noteZh =
      trips === 2
        ? `每週外宿頻率較高（毛孩獨立度 ${ind}/5）`
        : trips === 1
          ? `每月外宿搭配獨立度 ${ind}/5`
          : `每日在家少於 4 小時搭配幼年階段（獨立度 ${ind}/5）`;
    const noteEn =
      trips === 2
        ? `weekly overnight travel (independence ${ind}/5)`
        : trips === 1
          ? `monthly overnight travel with independence ${ind}/5`
          : `under 4h home with junior life stage (independence ${ind}/5)`;
    options = [
      {
        code: "RS1",
        score: 16,
        kind: "known_gap",
        reasonZh: `主要條件大致可行，但${noteZh}，仍須安排固定替代照護，扣 4 分。`,
        reasonEn: `Core schedule is workable, but ${noteEn} calls for planned backup care (-4 pts).`,
      },
      {
        code: "RS2",
        score: 14,
        kind: "known_gap",
        reasonZh: `${noteZh}，對日常餵食與陪伴穩定度影響較明顯，扣 6 分。`,
        reasonEn: `${noteEn} affects feeding and care consistency more noticeably (-6 pts).`,
      },
    ];
  } else if (hours === 0 && ind >= 4) {
    options = [
      {
        code: "RO1",
        score: 17,
        kind: "aligned",
        reasonZh: `毛孩獨立度高（${ind}/5、${ageZh}），但每日在家少於 4 小時仍屬長時獨處，扣 3 分。`,
        reasonEn: `Higher independence (${ind}/5, ${ageEn}) helps, but under 4h home daily remains extended alone time (-3 pts).`,
      },
      {
        code: "RO2",
        score: 15,
        kind: "aligned",
        reasonZh: `每日在家少於 4 小時（獨立度 ${ind}/5、${ageZh}），實際能觀察與陪伴的時段偏短，扣 5 分。`,
        reasonEn: `Under 4h home daily (independence ${ind}/5, ${ageEn}) leaves limited observation and bonding time (-5 pts).`,
      },
    ];
  } else if (trips === 1 && ind >= 4) {
    options = [
      {
        code: "RT1",
        score: 18,
        kind: "known_gap",
        reasonZh: `平日在家時數與高獨立度（${ind}/5）相符，但每月外宿需提前安排照護，扣 2 分。`,
        reasonEn: `Daily hours fit higher independence (${ind}/5), though monthly overnight trips require planned care (-2 pts).`,
      },
      {
        code: "RT2",
        score: 16,
        kind: "known_gap",
        reasonZh: `每月外宿可能中斷固定餵食與互動節奏（獨立度 ${ind}/5），扣 4 分。`,
        reasonEn: `Monthly overnight trips can interrupt regular feeding and care (independence ${ind}/5, -4 pts).`,
      },
    ];
  } else if (hours === 2) {
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];
    if (trips === undefined) {
      caveatsZh.push("外宿頻率未填寫，暫無法確認外宿照護銜接");
      caveatsEn.push("overnight travel frequency is unanswered");
    }
    if (work === undefined) {
      caveatsZh.push("工作型態未填寫，暫無法確認班表彈性");
      caveatsEn.push("work schedule is unanswered");
    } else if (work !== 0) {
      caveatsZh.push(`工作型態為「${optLabel("work", work, false)}」`);
      caveatsEn.push(`work schedule is "${optLabel("work", work, true)}"`);
    }
    if (ind <= 2) {
      caveatsZh.push(`毛孩獨立度偏低（${ind}/5）需要高頻率互動陪伴`);
      caveatsEn.push(`lower pet independence (${ind}/5) needs frequent company`);
    } else if (ind === 3) {
      caveatsZh.push(`毛孩獨立度屬中等（3/5）`);
      caveatsEn.push("moderate pet independence (3/5)");
    }
    if (stage === "junior") {
      caveatsZh.push("幼年階段需要較頻繁照護與觀察");
      caveatsEn.push("junior stage requires more frequent checks");
    }
    const baseZh = `每日在家超過 8 小時${trips === 0 ? "且很少外宿" : ""}，與獨立度 ${ind}/5（${ageZh}）相符`;
    const baseEn = `Over 8h home daily${trips === 0 ? " with rare overnight travel" : ""} fits independence ${ind}/5 (${ageEn})`;
    if (caveatsZh.length > 0) {
      options = [
        {
          code: "RF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，現有條件充分且有餘裕。`,
          reasonEn: `${baseEn} with comfortable margin.`,
        },
        {
          code: "RF2",
          score: 18,
          kind: trips === undefined || work === undefined ? "needs_confirm" : "aligned",
          reasonZh: `${baseZh}，但${caveatsZh.join("、")}。`,
          reasonEn: `${baseEn}, though ${caveatsEn.join("; ")}.`,
        },
      ];
    } else {
      options = [
        {
          code: "RF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，條件充分且有餘裕。`,
          reasonEn: `${baseEn}; ample margin across known fields.`,
        },
        {
          code: "RF2",
          score: 19,
          kind: "aligned",
          reasonZh: `${baseZh}，但問卷僅紀錄時間與外宿級距，未確認單次最長獨處上限。`,
          reasonEn: `${baseEn}, though only range labels are recorded without exact max alone-time hours.`,
        },
      ];
    }
  } else {
    // hours === 1 (4-8h home) with ind >= 3 and trips !== 2
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];
    if (trips === undefined) {
      caveatsZh.push("外宿頻率未填寫");
      caveatsEn.push("overnight travel frequency is unanswered");
    }
    if (work === undefined) {
      caveatsZh.push("工作型態未填寫");
      caveatsEn.push("work schedule is unanswered");
    } else if (work !== 0) {
      caveatsZh.push(`工作型態為「${optLabel("work", work, false)}」`);
      caveatsEn.push(`work schedule is "${optLabel("work", work, true)}"`);
    }
    if (ind === 3) {
      caveatsZh.push("非全日有人在家且毛孩獨立度屬中等（3/5）");
      caveatsEn.push("not home full-time with moderate independence (3/5)");
    }
    if (stage === "junior") {
      caveatsZh.push("幼年階段對獨處時段較敏感");
      caveatsEn.push("junior stage is more sensitive to alone time");
    }
    const baseZh = `每日在家 4–8 小時${trips === 0 ? "且很少外宿" : ""}，與獨立度 ${ind}/5（${ageZh}）相符`;
    const baseEn = `4–8h home daily${trips === 0 ? " with rare overnight travel" : ""} matches independence ${ind}/5 (${ageEn})`;
    if (caveatsZh.length > 0) {
      options = [
        {
          code: "RF3",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，現有條件充分且有餘裕。`,
          reasonEn: `${baseEn} with comfortable margin.`,
        },
        {
          code: "RF4",
          score: 18,
          kind: trips === undefined || work === undefined ? "needs_confirm" : "aligned",
          reasonZh: `${baseZh}，但${caveatsZh.join("、")}。`,
          reasonEn: `${baseEn}, though ${caveatsEn.join("; ")}.`,
        },
      ];
    } else {
      options = [
        {
          code: "RF3",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，條件充分且有餘裕。`,
          reasonEn: `${baseEn}; ample margin across known fields.`,
        },
        {
          code: "RF4",
          score: 19,
          kind: "aligned",
          reasonZh: `${baseZh}，但僅知 4–8 小時級距，尚不能確定單次最長獨處時間。`,
          reasonEn: `${baseEn}, though the 4–8h range does not confirm the longest single alone-time block.`,
        },
      ];
    }
  }

  return {
    axis: "routine",
    evidenceZh: evZhParts.join(","),
    evidenceEn: evEnParts.join(", "),
    signature,
    options,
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
  const yard = readSelectIndex(answers, "yard");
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
  if (area !== undefined) {
    evZhParts.push(`空間${optLabel("area", area, false)}`);
    evEnParts.push(`area ${optLabel("area", area, true)}`);
  } else {
    evZhParts.push("空間未知");
    evEnParts.push("area unknown");
  }
  if (exercise !== undefined) {
    evZhParts.push(`運動${optLabel("exercise", exercise, false)}`);
    evEnParts.push(`exercise ${optLabel("exercise", exercise, true)}`);
  } else {
    evZhParts.push("運動未知");
    evEnParts.push("exercise unknown");
  }
  if (out !== undefined) {
    evZhParts.push(out === 1 ? "喜戶外" : "偏室內");
    evEnParts.push(out === 1 ? "outdoors" : "indoors");
  }
  if (type !== undefined) {
    evZhParts.push(optLabel("type", type, false));
    evEnParts.push(optLabel("type", type, true));
  }
  if (size === "L" && lift !== undefined) {
    evZhParts.push(lift === 1 ? "有電梯" : "無電梯");
    evEnParts.push(lift === 1 ? "elevator" : "no elevator");
  }
  if (yard === 1) {
    evZhParts.push("有陽台庭院");
    evEnParts.push("balcony/yard");
  }
  if (rent === 1) {
    evZhParts.push("租屋");
    evEnParts.push("renting");
  }

  const signature = `A:${sp}|${energy}|${size}|${play ?? "u"}|${area ?? "u"}|${exercise ?? "u"}|${out ?? "u"}|${type ?? "u"}|${size === "L" ? (lift ?? "u") : "na"}|${yard ?? "u"}|${rent ?? "u"}`;

  const extremeEnergy = play === 0 && energy === 5;
  const severeEnergy = play === 0 && energy === 4;
  const modEnergy =
    (play === 0 && energy === 3) || (play === 1 && energy === 5);
  const mildEnergy = play === 1 && energy === 4;
  const severeSpace = area === 0 && size === "L";
  const modSpace =
    (area === 0 && size === "M") || (area === 1 && size === "L");
  const noLiftLarge = size === "L" && lift === 0 && type !== 2;
  const playTipZh = isCat
    ? "室內逗貓棒互動與垂直跳台"
    : "分時段牽繩散步與嗅聞遊戲";
  const playTipEn = isCat
    ? "indoor wand-play and vertical perches"
    : "split leash walks and sniff games";

  let options: AxisRubricOption[];

  if (play === undefined && area === undefined) {
    options = [
      {
        code: "AU1",
        score: 14,
        kind: "needs_confirm",
        reasonZh: `陪玩時間與室內空間皆未填寫，無法判定活力 ${energy}/5 與體型 ${size} 的適配度，暫列中性。`,
        reasonEn: `Both play time and indoor area are unanswered; energy ${energy}/5 and size ${size} fit remain neutral pending confirmation.`,
      },
      {
        code: "AU2",
        score: 12,
        kind: "needs_confirm",
        reasonZh: `缺少陪玩與空間資訊，對活力 ${energy}/5、體型 ${size} 採保守保留。`,
        reasonEn: `Missing play and space data leads to a conservative score for energy ${energy}/5, size ${size}.`,
      },
    ];
  } else if (extremeEnergy && severeSpace) {
    options = [
      {
        code: "AX1",
        score: 4,
        kind: "known_gap",
        reasonZh: `活力 5/5 搭每日 15 分鐘以下陪玩，且大型體型配未滿 10 坪空間，活動與空間雙重失配（可補強方式：${playTipZh}）。`,
        reasonEn: `Energy 5/5 with under 15 min play plus large size in under 33 m² creates severe dual mismatch (consider ${playTipEn}).`,
      },
      {
        code: "AX2",
        score: 2,
        kind: "known_gap",
        reasonZh: `極高活力（5/5）與大型體型（L）均遠超短時間陪玩與未滿 10 坪空間負荷，難以滿足活動需求。`,
        reasonEn: `Very high energy (5/5) and large size far exceed short play time and compact space limits.`,
      },
    ];
  } else if (extremeEnergy) {
    options = [
      {
        code: "AE1",
        score: 9,
        kind: "known_gap",
        reasonZh: `毛孩活力 5/5 遠超每日 15 分鐘以下陪玩時間，僅在能穩定補充${playTipZh}時勉強可行，扣 11 分。`,
        reasonEn: `Energy 5/5 far exceeds under 15 min daily play; workable only with added ${playTipEn} (-11 pts).`,
      },
      {
        code: "AE2",
        score: 6,
        kind: "known_gap",
        reasonZh: `活力 5/5 配每日 15 分鐘以下陪玩落差明顯，容易精力累積與焦躁，扣 14 分。`,
        reasonEn: `Energy 5/5 with under 15 min daily play is a clear mismatch risking pent-up energy (-14 pts).`,
      },
    ];
  } else if (severeEnergy && severeSpace) {
    options = [
      {
        code: "AS1",
        score: 7,
        kind: "known_gap",
        reasonZh: `活力 4/5 配 15 分鐘以下陪玩，且大型體型（L）配未滿 10 坪空間，活動與空間皆明顯受限。`,
        reasonEn: `Energy 4/5 with under 15 min play plus large size in under 33 m² restricts both activity and space.`,
      },
      {
        code: "AS2",
        score: 4,
        kind: "known_gap",
        reasonZh: `同時缺乏足夠陪玩時間（15 分鐘以下）與大型毛孩活動空間（未滿 10 坪），長期適應風險偏高。`,
        reasonEn: `Simultaneous shortage of play time (under 15 min) and space (under 33 m²) for a large pet creates high risk.`,
      },
    ];
  } else if (severeEnergy) {
    options = [
      {
        code: "AE4",
        score: 10,
        kind: "known_gap",
        reasonZh: `毛孩活力 4/5 高於每日 15 分鐘以下陪玩時間，需額外安排${playTipZh}，扣 10 分。`,
        reasonEn: `Energy 4/5 exceeds under 15 min daily play and requires extra ${playTipEn} (-10 pts).`,
      },
      {
        code: "AE5",
        score: 7,
        kind: "known_gap",
        reasonZh: `活力 4/5 與每日 15 分鐘以下陪玩落差明顯，精力釋放可能不足，扣 13 分。`,
        reasonEn: `Energy 4/5 paired with under 15 min play leaves a substantial energy-release gap (-13 pts).`,
      },
    ];
  } else if (severeSpace) {
    options = [
      {
        code: "ASP1",
        score: 10,
        kind: "known_gap",
        reasonZh: `大型體型（L）住在未滿 10 坪空間，活動動線明顯受限，扣 10 分。`,
        reasonEn: `Large size (L) in under 33 m² limits movement noticeably (-10 pts).`,
      },
      {
        code: "ASP2",
        score: 7,
        kind: "known_gap",
        reasonZh: `未滿 10 坪對大型毛孩（L）偏擁擠，日常活動空間明顯不足，扣 13 分。`,
        reasonEn: `Under 33 m² is noticeably tight for a large pet's daily movement (-13 pts).`,
      },
    ];
  } else if (modEnergy || modSpace || noLiftLarge) {
    const notesZh: string[] = [];
    const notesEn: string[] = [];
    if (modEnergy) {
      notesZh.push(`活力 ${energy}/5 與目前陪玩時間略有差距`);
      notesEn.push(`energy ${energy}/5 exceeds current play time`);
    }
    if (modSpace) {
      notesZh.push(`體型 ${size} 對現有室內空間偏緊湊`);
      notesEn.push(`size ${size} is snug for current indoor area`);
    }
    if (noLiftLarge) {
      notesZh.push("大型毛孩且建築無電梯");
      notesEn.push("large pet with no elevator");
    }
    const sumZh = notesZh.join("、");
    const sumEn = notesEn.join("; ");
    options = [
      {
        code: "AM1",
        score: 14,
        kind: "known_gap",
        reasonZh: `${sumZh}；建議搭配${playTipZh}與動線規劃補強，扣 6 分。`,
        reasonEn: `${sumEn}; workable with extra ${playTipEn} and layout planning (-6 pts).`,
      },
      {
        code: "AM2",
        score: 11,
        kind: "known_gap",
        reasonZh: `${sumZh}；長期維持需評估體力與活動負擔，扣 9 分。`,
        reasonEn: `${sumEn}; long-term routine requires careful effort planning (-9 pts).`,
      },
    ];
  } else if (mildEnergy) {
    options = [
      {
        code: "AL1",
        score: 16,
        kind: "known_gap",
        reasonZh: `活力 4/5 略高於每日 15–45 分鐘陪玩上限，可搭配${playTipZh}補足，扣 4 分。`,
        reasonEn: `Energy 4/5 sits slightly above 15–45 min daily play; supplement with ${playTipEn} (-4 pts).`,
      },
      {
        code: "AL2",
        score: 14,
        kind: "known_gap",
        reasonZh: `活力 4/5 在精力高峰時段可能超過每日 15–45 分鐘互動時間，扣 6 分。`,
        reasonEn: `Energy 4/5 may exceed 15–45 min daily play during peak activity (-6 pts).`,
      },
    ];
  } else if (play === undefined || area === undefined) {
    const missingZh = play === undefined ? "陪玩時間" : "室內空間";
    const missingEn = play === undefined ? "play time" : "indoor area";
    options = [
      {
        code: "AP1",
        score: 15,
        kind: "needs_confirm",
        reasonZh: `已知項目無明顯衝突，但${missingZh}未填寫，保留 5 分待確認。`,
        reasonEn: `Known factors show no conflict, but ${missingEn} is unanswered (-5 pts pending confirmation).`,
      },
      {
        code: "AP2",
        score: 13,
        kind: "needs_confirm",
        reasonZh: `缺少${missingZh}資訊，對活力 ${energy}/5、體型 ${size} 採保守保留，扣 7 分。`,
        reasonEn: `Missing ${missingEn} prompts a conservative rating for energy ${energy}/5, size ${size} (-7 pts).`,
      },
    ];
  } else {
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];
    if (rent === 1) {
      caveatsZh.push("租屋條件需先確認房東與社區寵物規範");
      caveatsEn.push("renting requires confirming building pet rules");
    }
    if (exercise === undefined) {
      caveatsZh.push("每週運動頻率未填寫");
      caveatsEn.push("weekly exercise frequency is unanswered");
    } else if (exercise === 0 && energy >= 4) {
      caveatsZh.push(`每週運動頻率偏低搭配高活力 ${energy}/5`);
      caveatsEn.push(`low weekly exercise with high energy ${energy}/5`);
    }
    if (energy === 5 && play === 2) {
      caveatsZh.push(`毛孩活力達 5/5 屬高活動量需求`);
      caveatsEn.push("energy 5/5 reflects high activity demand");
    } else if (play === 1 && energy === 3) {
      caveatsZh.push(`每日陪玩 15–45 分鐘搭配中等活力（3/5），餘裕有限`);
      caveatsEn.push("15–45 min daily play with moderate energy (3/5) has modest margin");
    }
    if ((area === 0 && size === "S") || (area === 1 && size === "M")) {
      caveatsZh.push(`室內空間「${optLabel("area", area, false)}」對體型 ${size} 偏緊湊`);
      caveatsEn.push(`area "${optLabel("area", area, true)}" is modest for size ${size}`);
    }
    const baseZh = `陪玩「${optLabel("play", play, false)}」與空間「${optLabel("area", area, false)}」符合活力 ${energy}/5、體型 ${size}`;
    const baseEn = `Play "${optLabel("play", play, true)}" and area "${optLabel("area", area, true)}" fit energy ${energy}/5 and size ${size}`;
    if (caveatsZh.length > 0) {
      options = [
        {
          code: "AF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，現有條件充分且有餘裕。`,
          reasonEn: `${baseEn} with comfortable margin.`,
        },
        {
          code: "AF2",
          score: 18,
          kind: exercise === undefined ? "needs_confirm" : "aligned",
          reasonZh: `${baseZh}，但${caveatsZh.join("、")}。`,
          reasonEn: `${baseEn}, though ${caveatsEn.join("; ")}.`,
        },
      ];
    } else {
      const boundZh =
        play === 2 ? "活動時間下限（45 分鐘以上）" : "活動時間級距";
      const boundEn =
        play === 2 ? "the play-time lower bound (45+ min)" : "the play-time range";
      options = [
        {
          code: "AF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，條件充分且有餘裕。`,
          reasonEn: `${baseEn}; ample margin across known fields.`,
        },
        {
          code: "AF2",
          score: 19,
          kind: "aligned",
          reasonZh: `${baseZh}，但僅知${boundZh}與活力 ${energy}/5 級距，尚不能確定單日實際活動量。`,
          reasonEn: `${baseEn}, though only ${boundEn} and energy tier ${energy}/5 are known without exact daily demand.`,
        },
      ];
    }
  }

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

  const evZhParts = [`聲量${petNoise}/5(1靜5吵)`];
  const evEnParts = [`pet noise ${petNoise}/5 (1=quiet,5=vocal)`];
  if (userNoise !== undefined) {
    evZhParts.push(`容忍${tolScale}/5(${optLabel("noise", userNoise, false)})`);
    evEnParts.push(`tol ${tolScale}/5 (${optLabel("noise", userNoise, true)})`);
  } else {
    evZhParts.push("容忍未知");
    evEnParts.push("tol unknown");
  }
  if (quiet !== undefined) {
    evZhParts.push(wantsQuiet ? "偏好安靜" : "不限安靜");
    evEnParts.push(wantsQuiet ? "wants quiet" : "quiet not required");
  }
  if (sleep === 0) {
    evZhParts.push("早睡");
    evEnParts.push("early sleeper");
  }

  const signature = `N:${petNoise}|${userNoise ?? "u"}|${quiet ?? "u"}|${sleep ?? "u"}`;
  let options: AxisRubricOption[];

  if (tolScale === undefined && !wantsQuiet) {
    options = [
      {
        code: "NU1",
        score: 14,
        kind: "needs_confirm",
        reasonZh: `噪音容忍度未填寫，毛孩聲量 ${petNoise}/5（1最安靜、5最常發聲），維持中性待確認。`,
        reasonEn: `Noise tolerance is unanswered; pet noise is ${petNoise}/5 (1=quietest, 5=most vocal), held neutral.`,
      },
      {
        code: "NU2",
        score: 12,
        kind: "needs_confirm",
        reasonZh: `噪音容忍度未填寫且毛孩聲量為 ${petNoise}/5，資訊不足以確認可接受範圍，採保守保留。`,
        reasonEn: `Noise tolerance is unanswered with pet noise ${petNoise}/5; scored conservatively pending confirmation.`,
      },
    ];
  } else if (tolScale === undefined && wantsQuiet) {
    if (petNoise <= 2) {
      options = [
        {
          code: "NP1",
          score: 18,
          kind: "needs_confirm",
          reasonZh: `毛孩聲量偏低（${petNoise}/5）符合安靜偏好，但噪音容忍度未填寫，扣 2 分待確認。`,
          reasonEn: `Lower pet noise (${petNoise}/5) matches quiet preference; tolerance unanswered (-2 pts to confirm).`,
        },
        {
          code: "NP2",
          score: 16,
          kind: "needs_confirm",
          reasonZh: `噪音容忍度未填寫，對聲量 ${petNoise}/5 的實際接受上限尚未確認，扣 4 分。`,
          reasonEn: `Tolerance level is unanswered, so comfort limit for noise ${petNoise}/5 is unconfirmed (-4 pts).`,
        },
      ];
    } else {
      options = [
        {
          code: "NW1",
          score: 11,
          kind: "mixed",
          reasonZh: `偏好安靜但毛孩聲量 ${petNoise}/5（較常發聲），且噪音容忍度未填寫，建議審慎確認。`,
          reasonEn: `Quiet preference conflicts with pet noise ${petNoise}/5, while tolerance is unanswered.`,
        },
        {
          code: "NW2",
          score: 8,
          kind: "mixed",
          reasonZh: `毛孩聲量 ${petNoise}/5 明顯高於安靜偏好，且噪音容忍度未填寫，日常叫聲落差明顯。`,
          reasonEn: `Pet noise ${petNoise}/5 clearly exceeds a quiet preference with tolerance unanswered.`,
        },
      ];
    }
  } else {
    const effectiveTol = wantsQuiet ? Math.min(tolScale!, 2) : tolScale!;
    const diff = petNoise - effectiveTol; // positive = louder than comfort

    if (diff >= 3) {
      options = [
        {
          code: "NG1",
          score: 7,
          kind: "known_gap",
          reasonZh: `毛孩聲量 ${petNoise}/5 遠高於你的有效耐受範圍（${effectiveTol}/5），差距達 ${diff} 級，扣 13 分。`,
          reasonEn: `Pet noise (${petNoise}/5) exceeds your effective limit (${effectiveTol}/5) by ${diff} levels (-13 pts).`,
        },
        {
          code: "NG2",
          score: 4,
          kind: "known_gap",
          reasonZh: `聲量差距達 ${diff} 級（毛孩 ${petNoise}/5 對耐受 ${effectiveTol}/5），日常叫聲極可能超出舒適範圍，扣 16 分。`,
          reasonEn: `A ${diff}-level noise gap (pet ${petNoise}/5 vs effective tolerance ${effectiveTol}/5) poses high friction risk (-16 pts).`,
        },
      ];
    } else if (diff === 2) {
      options = [
        {
          code: "NM1",
          score: 12,
          kind: "known_gap",
          reasonZh: `毛孩聲量 ${petNoise}/5 高於你的有效耐受範圍（${effectiveTol}/5）2 級，扣 8 分。`,
          reasonEn: `Pet noise (${petNoise}/5) exceeds effective limit (${effectiveTol}/5) by 2 levels (-8 pts).`,
        },
        {
          code: "NM2",
          score: 9,
          kind: "known_gap",
          reasonZh: `毛孩聲量 ${petNoise}/5 持續高於耐受上限（${effectiveTol}/5），日常發聲累計負擔明顯，扣 11 分。`,
          reasonEn: `Pet noise (${petNoise}/5) consistently exceeds tolerance (${effectiveTol}/5), adding clear daily burden (-11 pts).`,
        },
      ];
    } else if (diff === 1 || (sleep === 0 && petNoise >= 4)) {
      options = [
        {
          code: "NS1",
          score: 15,
          kind: "known_gap",
          reasonZh: `毛孩聲量 ${petNoise}/5 略高於偏好上限（有效 ${effectiveTol}/5）${sleep === 0 && petNoise >= 4 ? "，且早睡作息需留意夜間發聲" : ""}，扣 5 分。`,
          reasonEn: `Pet noise (${petNoise}/5) slightly exceeds effective limit (${effectiveTol}/5)${sleep === 0 && petNoise >= 4 ? " and early sleep is more sensitive to night noise" : ""} (-5 pts).`,
        },
        {
          code: "NS2",
          score: 13,
          kind: "known_gap",
          reasonZh: `毛孩聲量 ${petNoise}/5 高於你的有效耐受度（${effectiveTol}/5）${sleep === 0 ? "且你習慣早睡" : ""}，可能干擾休息，扣 7 分。`,
          reasonEn: `Pet noise (${petNoise}/5) exceeds effective tolerance (${effectiveTol}/5)${sleep === 0 ? " with early sleep schedule" : ""}, risking disturbance (-7 pts).`,
        },
      ];
    } else if (diff === 0 && petNoise >= 3) {
      options = [
        {
          code: "NE1",
          score: 20,
          kind: "aligned",
          reasonZh: `毛孩聲量 ${petNoise}/5 符合你的噪音容忍度（${tolScale}/5），未超出耐受上限，滿分。`,
          reasonEn: `Pet noise (${petNoise}/5) fits within your tolerance (${tolScale}/5) with no overflow (full score).`,
        },
        {
          code: "NE2",
          score: 18,
          kind: "aligned",
          reasonZh: `毛孩聲量 ${petNoise}/5 剛好貼近你的耐受上限（${tolScale}/5），無額外餘裕，扣 2 分。`,
          reasonEn: `Pet noise (${petNoise}/5) sits exactly at your tolerance ceiling (${tolScale}/5) with zero margin (-2 pts).`,
        },
      ];
    } else {
      const caveatsZh: string[] = [];
      const caveatsEn: string[] = [];
      if (sleep === 0 && petNoise >= 2) {
        caveatsZh.push(`早睡作息且毛孩聲量為 ${petNoise}/5`);
        caveatsEn.push(`early sleep schedule with pet noise ${petNoise}/5`);
      }
      if (wantsQuiet && petNoise === 2) {
        caveatsZh.push("偏好安靜且毛孩聲量為 2/5（非最低 1/5）");
        caveatsEn.push("quiet preference with pet noise 2/5 (above lowest 1/5)");
      }
      const baseZh = `毛孩聲量 ${petNoise}/5 符合耐受度 ${tolScale}/5${wantsQuiet ? "與安靜偏好" : ""}`;
      const baseEn = `Pet noise (${petNoise}/5) fits tolerance (${tolScale}/5)${wantsQuiet ? " and quiet preference" : ""}`;
      if (caveatsZh.length > 0) {
        options = [
          {
            code: "NF1",
            score: 20,
            kind: "aligned",
            reasonZh: `${baseZh}，方向相符且有餘裕。`,
            reasonEn: `${baseEn} with comfortable margin.`,
          },
          {
            code: "NF2",
            score: 18,
            kind: "aligned",
            reasonZh: `${baseZh}，但${caveatsZh.join("、")}。`,
            reasonEn: `${baseEn}, though ${caveatsEn.join("; ")}.`,
          },
        ];
      } else {
        options = [
          {
            code: "NF1",
            score: 20,
            kind: "aligned",
            reasonZh: `${baseZh}，條件充分且有餘裕。`,
            reasonEn: `${baseEn}; ample margin across known fields.`,
          },
          {
            code: "NF2",
            score: 19,
            kind: "aligned",
            reasonZh: `${baseZh}，但僅知每日累計叫聲級距與 1–5 聲量量表，尚不能確定單一時段發聲集中度。`,
            reasonEn: `${baseEn}, though only daily total range and 1–5 noise tier are known without peak-hour timing.`,
          },
        ];
      }
    }
  }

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
  const shed = readSelectIndex(answers, "shed");
  const allergy = readSelectIndex(answers, "allergy");
  const money = readSelectIndex(answers, "money");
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
  if (allergy !== undefined) {
    evZhParts.push(`過敏${optLabel("allergy", allergy, false)}`);
    evEnParts.push(`allergy ${optLabel("allergy", allergy, true)}`);
  } else {
    evZhParts.push("過敏未知");
    evEnParts.push("allergy unknown");
  }
  if (groom !== undefined) {
    evZhParts.push(`梳毛${optLabel("groom", groom, false)}`);
    evEnParts.push(`brush ${optLabel("groom", groom, true)}`);
  } else {
    evZhParts.push("梳毛未知");
    evEnParts.push("brush unknown");
  }
  if (money !== undefined) {
    evZhParts.push(`預算${optLabel("money", money, false)}`);
    evEnParts.push(`budget ${optLabel("money", money, true)}`);
  } else {
    evZhParts.push("預算未知");
    evEnParts.push("budget unknown");
  }
  if (experience !== undefined) {
    evZhParts.push(experience === 1 ? "有經驗" : "新手");
    evEnParts.push(experience === 1 ? "experienced" : "first-time");
  }
  if (patience !== undefined) {
    evZhParts.push(`耐心${optLabel("patience", patience, false)}`);
    evEnParts.push(`patience ${optLabel("patience", patience, true)}`);
  }
  if (shed !== undefined) {
    evZhParts.push(`掉毛容忍${optLabel("shed", shed, false)}`);
    evEnParts.push(`shed tol ${optLabel("shed", shed, true)}`);
  }
  if (specialNeeds) {
    evZhParts.push(skill2 ? "會給藥" : "未勾給藥");
    evZhParts.push(careCheckup ? "願健檢" : "未勾健檢");
    evEnParts.push(skill2 ? "med ok" : "no med skill");
    evEnParts.push(careCheckup ? "checkups ok" : "no checkup flag");
  }

  const signature = `C:${grooming}|${trainability}|${specialNeeds ? 1 : 0}|${allergy ?? "u"}|${groom ?? "u"}|${money ?? "u"}|${experience ?? "u"}|${patience ?? "u"}|${shed ?? "u"}|${skill2 ? 1 : 0}|${careCheckup ? 1 : 0}`;
  let options: AxisRubricOption[];

  const severeGroomGap = groom === 0 && grooming >= 4;
  const modGroomGap =
    (groom === 0 && grooming === 3) || (groom === 1 && grooming >= 4);
  const mildGroomGap = groom === 1 && grooming === 3;
  const missingSpecialAll =
    specialNeeds && !skill2 && !careCheckup && money === 0;
  const missingSpecialSome =
    specialNeeds && (!skill2 || !careCheckup || money === 0);
  const newbieLowTrain = experience === 0 && trainability <= 2;

  if (allergy === 2 && grooming >= 4) {
    options = [
      {
        code: "CA1",
        score: 5,
        kind: "known_gap",
        reasonZh: `重度過敏搭配高梳理需求（${grooming}/5），風險極高；請勿假設低敏，須先諮詢醫師與收容所。`,
        reasonEn: `Severe allergies with high grooming demand (${grooming}/5) carry severe risk; never assume hypoallergenic.`,
      },
      {
        code: "CA2",
        score: 2,
        kind: "known_gap",
        reasonZh: `重度過敏與高梳理需求（${grooming}/5）嚴重衝突，難以安全長期同住。`,
        reasonEn: `Severe allergies severely conflict with high grooming demand (${grooming}/5).`,
      },
    ];
  } else if (allergy === 2) {
    options = [
      {
        code: "CA3",
        score: 11,
        kind: "mixed",
        reasonZh: `已填寫重度過敏；即使梳理需求為 ${grooming}/5，仍不可推測為低敏，領養前須諮詢醫師並近距離測試。`,
        reasonEn: `Severe allergies noted; even at grooming ${grooming}/5, do not assume hypoallergenic—consult a doctor first.`,
      },
      {
        code: "CA4",
        score: 8,
        kind: "mixed",
        reasonZh: `重度過敏仍具過敏原接觸風險（梳理需求 ${grooming}/5），不可假設低敏，採保守扣分。`,
        reasonEn: `Severe allergies pose allergen exposure risk (grooming ${grooming}/5); do not assume hypoallergenic (-12 pts).`,
      },
    ];
  } else if (severeGroomGap || missingSpecialAll) {
    const whyZh = severeGroomGap
      ? `毛孩梳理需求 ${grooming}/5 遠高於每週梳毛頻率`
      : "特殊照護需求缺少給藥技能、健檢與預算支持";
    const whyEn = severeGroomGap
      ? `grooming demand (${grooming}/5) far exceeds weekly brushing`
      : "special care needs lack medication, check-up, and budget confirmation";
    options = [
      {
        code: "CG1",
        score: 10,
        kind: "known_gap",
        reasonZh: `${whyZh}，需額外安排專業美容或照護資源，扣 10 分。`,
        reasonEn: `${whyEn}; requires extra grooming or care support (-10 pts).`,
      },
      {
        code: "CG2",
        score: 7,
        kind: "known_gap",
        reasonZh: `${whyZh}，日常整理與照護負擔落差明顯，扣 13 分。`,
        reasonEn: `${whyEn}; substantial daily maintenance and care gap (-13 pts).`,
      },
    ];
  } else if (
    (allergy === 1 && grooming >= 4) ||
    modGroomGap ||
    missingSpecialSome ||
    newbieLowTrain
  ) {
    const notesZh: string[] = [];
    const notesEn: string[] = [];
    if (allergy === 1 && grooming >= 4) {
      notesZh.push(`輕度過敏遇高梳理需求（${grooming}/5）`);
      notesEn.push(`mild allergies with high grooming (${grooming}/5)`);
    }
    if (modGroomGap) {
      notesZh.push(`梳理需求 ${grooming}/5 高於規劃梳毛頻率`);
      notesEn.push(`grooming demand (${grooming}/5) exceeds planned frequency`);
    }
    if (missingSpecialSome) {
      notesZh.push("有特殊需求但照護支援未完全確認");
      notesEn.push("special needs lack full care-support confirmation");
    }
    if (newbieLowTrain) {
      notesZh.push(`新手遇低可訓練度（${trainability}/5）`);
      notesEn.push(
        `first-time adopter with lower trainability (${trainability}/5)`,
      );
    }
    const sumZh = notesZh.join("、");
    const sumEn = notesEn.join("; ");
    options = [
      {
        code: "CM1",
        score: 14,
        kind: "known_gap",
        reasonZh: `${sumZh}；建議預先確認整理頻率、醫療支出或正向引導方式，扣 6 分。`,
        reasonEn: `${sumEn}; confirm grooming, medical budget, or guidance plan (-6 pts).`,
      },
      {
        code: "CM2",
        score: 11,
        kind: "known_gap",
        reasonZh: `${sumZh}；日常照顧與耐心負擔明顯，扣 9 分。`,
        reasonEn: `${sumEn}; clear ongoing care effort (-9 pts).`,
      },
    ];
  } else if (
    (allergy === 1 && grooming === 3) ||
    mildGroomGap ||
    (experience === 0 &&
      trainability === 3 &&
      patience !== undefined &&
      patience <= 1)
  ) {
    const notesZh: string[] = [];
    const notesEn: string[] = [];
    if (allergy === 1 && grooming === 3) {
      notesZh.push("輕度過敏搭配中等梳理需求（3/5）");
      notesEn.push("mild allergy with moderate grooming (3/5)");
    }
    if (mildGroomGap) {
      notesZh.push("梳理需求 3/5 略高於規劃頻率");
      notesEn.push("grooming demand (3/5) slightly exceeds planned frequency");
    }
    if (
      experience === 0 &&
      trainability === 3 &&
      patience !== undefined &&
      patience <= 1
    ) {
      notesZh.push("新手搭配較低耐心與中等可訓練度（3/5）");
      notesEn.push("first-time adopter with lower patience and trainability 3/5");
    }
    const sumZh = notesZh.join("、");
    const sumEn = notesEn.join("; ");
    options = [
      {
        code: "CS1",
        score: 16,
        kind: "known_gap",
        reasonZh: `${sumZh}，扣 4 分反映實際整理或引導差距。`,
        reasonEn: `${sumEn} (-4 pts for actual care or training gap).`,
      },
      {
        code: "CS2",
        score: 14,
        kind: "known_gap",
        reasonZh: `${sumZh}，長期整理與互動負荷仍偏高，扣 6 分。`,
        reasonEn: `${sumEn}; ongoing care load remains elevated (-6 pts).`,
      },
    ];
  } else if (allergy === undefined || groom === undefined) {
    const missZh =
      allergy === undefined && groom === undefined
        ? "過敏程度與梳毛頻率"
        : allergy === undefined
          ? "過敏程度"
          : "梳毛頻率";
    const missEn =
      allergy === undefined && groom === undefined
        ? "allergy severity and grooming frequency"
        : allergy === undefined
          ? "allergy severity"
          : "grooming frequency";
    options = [
      {
        code: "CU1",
        score: 15,
        kind: "needs_confirm",
        reasonZh: `已知項目無明顯衝突，但${missZh}未填寫，扣 5 分待確認。`,
        reasonEn: `Known factors show no conflict, but ${missEn} is unanswered (-5 pts pending confirmation).`,
      },
      {
        code: "CU2",
        score: 13,
        kind: "needs_confirm",
        reasonZh: `${missZh}未填寫，對梳理需求 ${grooming}/5 採保守保留，扣 7 分。`,
        reasonEn: `Missing ${missEn} leads to a conservative check for grooming ${grooming}/5 (-7 pts).`,
      },
    ];
  } else {
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];
    if (allergy === 1) {
      caveatsZh.push(`已填寫輕度過敏（梳理需求 ${grooming}/5）`);
      caveatsEn.push(`mild allergy noted (grooming ${grooming}/5)`);
    }
    if (grooming >= 4) {
      caveatsZh.push(`毛孩梳理需求達 ${grooming}/5，屬長期高頻整理負擔`);
      caveatsEn.push(`high grooming demand (${grooming}/5) requires regular upkeep`);
    }
    if (experience === 0 && trainability <= 3) {
      caveatsZh.push(`新手搭配可訓練度 ${trainability}/5`);
      caveatsEn.push(`first-time adopter with trainability ${trainability}/5`);
    }
    if (money === undefined) {
      caveatsZh.push("照護預算未填寫");
      caveatsEn.push("care budget is unanswered");
    } else if (money === 0 && grooming >= 3) {
      caveatsZh.push(`預算較精簡搭配梳理需求 ${grooming}/5`);
      caveatsEn.push(`tight budget with grooming ${grooming}/5`);
    }
    const baseZh = `梳毛「${optLabel("groom", groom, false)}」、過敏「${optLabel("allergy", allergy, false)}」符合梳理需求 ${grooming}/5`;
    const baseEn = `Brushing "${optLabel("groom", groom, true)}", allergy "${optLabel("allergy", allergy, true)}" fit grooming ${grooming}/5`;
    if (caveatsZh.length > 0) {
      options = [
        {
          code: "CF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，現有條件充分且有餘裕。`,
          reasonEn: `${baseEn} with comfortable margin.`,
        },
        {
          code: "CF2",
          score: 18,
          kind: money === undefined ? "needs_confirm" : "aligned",
          reasonZh: `${baseZh}，但${caveatsZh.join("、")}。`,
          reasonEn: `${baseEn}, though ${caveatsEn.join("; ")}.`,
        },
      ];
    } else {
      options = [
        {
          code: "CF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${baseZh}，條件充分且有餘裕。`,
          reasonEn: `${baseEn}; ample margin across known fields.`,
        },
        {
          code: "CF2",
          score: 19,
          kind: "aligned",
          reasonZh: `${baseZh}，但僅知梳理需求 ${grooming}/5 級距與預算級距，尚不能確定實際掉毛量與每次整理耗時。`,
          reasonEn: `${baseEn}, though only grooming tier ${grooming}/5 and budget range are known without exact shedding or upkeep time.`,
        },
      ];
    }
  }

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

  const signature = `H:${friendliness}|${childFit === null ? "u" : childFit ? 1 : 0}|${petFit === null ? "u" : petFit ? 1 : 0}|${kids ?? "u"}|${other ?? "u"}|${skill5 ? 1 : 0}`;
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
  } else if (kids === 0 && other === 0 && friendliness <= 2 && skill5 !== true) {
    options = [
      {
        code: "HS1",
        score: 17,
        kind: "known_gap",
        reasonZh: `無幼兒及其他動物衝突，但親人友善度偏低（${friendliness}/5）且未勾照顧膽小經驗，扣 3 分。`,
        reasonEn: `No child/pet conflict, but lower friendliness (${friendliness}/5) without shy-pet skill (-3 pts).`,
      },
      {
        code: "HS2",
        score: 15,
        kind: "known_gap",
        reasonZh: `親人友善度偏低（${friendliness}/5）且無相關安撫經驗標記，需較長信任建立期，扣 5 分。`,
        reasonEn: `Lower friendliness (${friendliness}/5) without shy-pet skill requires slower trust building (-5 pts).`,
      },
    ];
  } else {
    const noKidsNonConflict =
      kids === 0 && other === 0 && (childFit === false || petFit === false);
    const noteZh = noKidsNonConflict
      ? "目前無幼兒與其他動物，紀錄中不相容項目不構成衝突"
      : `家庭成員與相處紀錄相符（親人度 ${friendliness}/5）`;
    const noteEn = noKidsNonConflict
      ? "No young children or other animals at home, so flagged incompatibilities do not apply"
      : `Household setup aligns with compatibility records (friendliness ${friendliness}/5)`;
    const caveatsZh: string[] = [];
    const caveatsEn: string[] = [];
    if (
      (kids === 1 && childFit === true && friendliness <= 3) ||
      (other === 1 && petFit === true && friendliness <= 3)
    ) {
      caveatsZh.push(`親人友善度屬中等（${friendliness}/5）`);
      caveatsEn.push(`moderate friendliness (${friendliness}/5)`);
    }
    if (kids === 0 && other === 0 && friendliness <= 2 && skill5 === true) {
      caveatsZh.push(`親人友善度偏低（${friendliness}/5），需搭配照顧膽小經驗`);
      caveatsEn.push(`lower friendliness (${friendliness}/5), relying on shy-pet skill`);
    }
    if (caveatsZh.length > 0) {
      options = [
        {
          code: "HF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${noteZh}，現有條件充分且有餘裕。`,
          reasonEn: `${noteEn} with comfortable margin.`,
        },
        {
          code: "HF2",
          score: 18,
          kind: "aligned",
          reasonZh: `${noteZh}，但${caveatsZh.join("、")}。`,
          reasonEn: `${noteEn}, though ${caveatsEn.join("; ")}.`,
        },
      ];
    } else {
      options = [
        {
          code: "HF1",
          score: 20,
          kind: "aligned",
          reasonZh: `${noteZh}，條件充分且有餘裕。`,
          reasonEn: `${noteEn}; ample margin across known fields.`,
        },
        {
          code: "HF2",
          score: 19,
          kind: "aligned",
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

  if (!hasNonZero) {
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
      (n >= 4 && (maxSpread >= 2 || minSpread >= 2))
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
