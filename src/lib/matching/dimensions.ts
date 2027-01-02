import { z } from "zod";
import type { Answers } from "../../features/forms/fields";
import { lifestyleGroups } from "../../features/forms/lifestyle";
import type { SelectedAxisChoice, SelectedAxisChoices } from "./axis-rubric";

export const DIMENSION_IDS = [
  "routine",
  "activity",
  "noise",
  "care",
  "household",
] as const;

export type DimensionId = (typeof DIMENSION_IDS)[number];

export type DimensionScores = readonly [number, number, number, number, number];

export const DIMENSION_MAX_SCORE = 20;
export const DIMENSION_TOTAL_MAX = 100;
export const HARD_CONFLICT_CAP = 45;

export const DIMENSION_LABELS: Readonly<
  Record<DimensionId, readonly [string, string]>
> = {
  routine: ["作息與獨處", "Routine & alone time"],
  activity: ["活動與空間", "Activity & space"],
  noise: ["聲量與環境", "Noise & environment"],
  care: ["整理與照護", "Grooming & care"],
  household: ["家庭相處", "Household fit"],
};

export type PetAgeStage = "junior" | "young" | "adult" | "senior";
export type PetSpeciesKey = "CAT" | "DOG" | "OTHER";
export type PetSizeKey = "S" | "M" | "L";

export interface DimensionPetInput {
  species: string;
  size: string;
  ageMonths: number;
  energy: number;
  independence: number;
  noise: number;
  friendliness: number;
  grooming: number;
  trainability: number;
  specialNeeds: boolean;
  childFit?: boolean | null;
  petFit?: boolean | null;
}

export interface DimensionPetSnapshot {
  species: PetSpeciesKey;
  size: PetSizeKey;
  ageStage: PetAgeStage;
  energy: number;
  independence: number;
  noise: number;
  friendliness: number;
  grooming: number;
  trainability: number;
  specialNeeds: boolean;
  childFit: boolean | null;
  petFit: boolean | null;
}

const SNAPSHOT_ANSWER_KEYS = [
  "hours",
  "work",
  "trips",
  "sleep",
  "independent",
  "play",
  "exercise",
  "out",
  "area",
  "type",
  "lift",
  "yard",
  "rent",
  "noise",
  "quiet",
  "clean",
  "groom",
  "shed",
  "allergy",
  "money",
  "patience",
  "experience",
  "careCheckup",
  "skill1",
  "skill2",
  "skill4",
  "skill5",
  "kids",
  "other",
] as const;

export type SnapshotAnswerKey = (typeof SNAPSHOT_ANSWER_KEYS)[number];
export type DimensionAnswersSnapshot = Partial<Record<SnapshotAnswerKey, number>>;

export interface PetScoreBreakdown {
  version: 1 | 2;
  petId: string;
  dimensions: DimensionScores;
  rawTotal: number;
  finalScore: number;
  hard: boolean;
  capped: boolean;
  capLimit: number | null;
  answersSnapshot: DimensionAnswersSnapshot;
  petSnapshot: DimensionPetSnapshot;
  axisChoices?: SelectedAxisChoices;
}

export type DimensionAssessmentKind =
  | "aligned"
  | "known_gap"
  | "needs_confirm"
  | "mixed";

export interface DimensionExplanation {
  id: DimensionId;
  label: string;
  score: number;
  maxScore: 20;
  deduction: number;
  kind: DimensionAssessmentKind;
  basis: string[];
  possibleIssue: string | null;
  suggestion: string | null;
  aiChoice?: {
    code: string;
    kind: DimensionAssessmentKind;
    reason: string;
  } | null;
}

export interface HardConflictSummary {
  capped: boolean;
  capLimit: number;
  rawTotal: number;
  finalScore: number;
  reasons: string[];
}

const fieldMetaByKey = new Map(
  lifestyleGroups.flatMap((g) => g.fields).map((f) => [f.key, f] as const),
);

function getMaxOptionCount(key: string): number {
  const field = fieldMetaByKey.get(key);
  return field?.values?.length ?? 2;
}

function optionText(key: SnapshotAnswerKey, value: number, en: boolean): string {
  const field = fieldMetaByKey.get(key);
  if (field?.values && value >= 0 && value < field.values.length) {
    return field.values[value][en ? 1 : 0];
  }
  return value === 1 ? (en ? "Yes" : "是") : en ? "No" : "否";
}

function labelText(key: SnapshotAnswerKey, en: boolean): string {
  const field = fieldMetaByKey.get(key);
  return field ? field.label[en ? 1 : 0] : key;
}

export function sumDimensionScores(dimensions: DimensionScores): number {
  return (
    dimensions[0] +
    dimensions[1] +
    dimensions[2] +
    dimensions[3] +
    dimensions[4]
  );
}

export function isValidDimensionScores(
  value: unknown,
): value is DimensionScores {
  if (!Array.isArray(value) || value.length !== 5) return false;
  return value.every(
    (entry) =>
      typeof entry === "number" &&
      Number.isInteger(entry) &&
      entry >= 0 &&
      entry <= DIMENSION_MAX_SCORE,
  );
}

export function ageMonthsToStage(ageMonths: number): PetAgeStage {
  const safe = Math.max(0, Math.trunc(ageMonths || 0));
  if (safe < 12) return "junior";
  if (safe < 36) return "young";
  if (safe < 84) return "adult";
  return "senior";
}

export function ageStageLabel(stage: PetAgeStage, en: boolean): string {
  switch (stage) {
    case "junior":
      return en ? "junior" : "幼年";
    case "young":
      return en ? "young adult" : "青年";
    case "adult":
      return en ? "adult" : "成年";
    case "senior":
      return en ? "senior" : "熟齡";
  }
}

export function buildDimensionAnswersSnapshot(
  answers: Answers,
): DimensionAnswersSnapshot {
  const out: DimensionAnswersSnapshot = {};
  for (const key of SNAPSHOT_ANSWER_KEYS) {
    const raw = answers[key];
    if (raw === undefined || !/^\d$/.test(raw)) continue;
    const num = Number(raw);
    const maxCount = getMaxOptionCount(key);
    if (num >= 0 && num < maxCount) {
      out[key] = num;
    }
  }
  return out;
}

function normalizeSpecies(species: string): PetSpeciesKey {
  if (species === "CAT") return "CAT";
  if (species === "DOG") return "DOG";
  return "OTHER";
}

function normalizeSize(size: string): PetSizeKey {
  if (size === "S") return "S";
  if (size === "L") return "L";
  return "M";
}

function clampTrait(value: number): number {
  if (!Number.isFinite(value)) return 3;
  return Math.max(1, Math.min(5, Math.round(value)));
}

export function buildDimensionPetSnapshot(
  pet: DimensionPetInput,
): DimensionPetSnapshot {
  return {
    species: normalizeSpecies(pet.species),
    size: normalizeSize(pet.size),
    ageStage: ageMonthsToStage(pet.ageMonths),
    energy: clampTrait(pet.energy),
    independence: clampTrait(pet.independence),
    noise: clampTrait(pet.noise),
    friendliness: clampTrait(pet.friendliness),
    grooming: clampTrait(pet.grooming),
    trainability: clampTrait(pet.trainability),
    specialNeeds: pet.specialNeeds === true,
    childFit:
      pet.childFit === true ? true : pet.childFit === false ? false : null,
    petFit: pet.petFit === true ? true : pet.petFit === false ? false : null,
  };
}

export function buildPetScoreBreakdown(params: {
  petId: string;
  dimensions: DimensionScores;
  hard: boolean;
  answers: Answers;
  pet: DimensionPetInput;
  axisChoices?: SelectedAxisChoices | null;
}): PetScoreBreakdown {
  const dims: DimensionScores = [
    params.dimensions[0],
    params.dimensions[1],
    params.dimensions[2],
    params.dimensions[3],
    params.dimensions[4],
  ];
  const rawTotal = sumDimensionScores(dims);
  const hard = params.hard === true;
  const finalScore = hard ? Math.min(HARD_CONFLICT_CAP, rawTotal) : rawTotal;
  const capped = hard && rawTotal > HARD_CONFLICT_CAP;
  const clonedChoices: SelectedAxisChoices | undefined = params.axisChoices
    ? [
        { ...params.axisChoices[0] },
        { ...params.axisChoices[1] },
        { ...params.axisChoices[2] },
        { ...params.axisChoices[3] },
        { ...params.axisChoices[4] },
      ]
    : undefined;
  return {
    version: clonedChoices ? 2 : 1,
    petId: params.petId,
    dimensions: dims,
    rawTotal,
    finalScore,
    hard,
    capped,
    capLimit: hard ? HARD_CONFLICT_CAP : null,
    answersSnapshot: buildDimensionAnswersSnapshot(params.answers),
    petSnapshot: buildDimensionPetSnapshot(params.pet),
    ...(clonedChoices ? { axisChoices: clonedChoices } : {}),
  };
}

function answerIntSchema(key: SnapshotAnswerKey) {
  const max = Math.max(0, getMaxOptionCount(key) - 1);
  return z.number().int().min(0).max(max).optional();
}

const answersSnapshotSchema = z
  .object({
    hours: answerIntSchema("hours"),
    work: answerIntSchema("work"),
    trips: answerIntSchema("trips"),
    sleep: answerIntSchema("sleep"),
    independent: answerIntSchema("independent"),
    play: answerIntSchema("play"),
    exercise: answerIntSchema("exercise"),
    out: answerIntSchema("out"),
    area: answerIntSchema("area"),
    type: answerIntSchema("type"),
    lift: answerIntSchema("lift"),
    yard: answerIntSchema("yard"),
    rent: answerIntSchema("rent"),
    noise: answerIntSchema("noise"),
    quiet: answerIntSchema("quiet"),
    clean: answerIntSchema("clean"),
    groom: answerIntSchema("groom"),
    shed: answerIntSchema("shed"),
    allergy: answerIntSchema("allergy"),
    money: answerIntSchema("money"),
    patience: answerIntSchema("patience"),
    experience: answerIntSchema("experience"),
    careCheckup: answerIntSchema("careCheckup"),
    skill1: answerIntSchema("skill1"),
    skill2: answerIntSchema("skill2"),
    skill4: answerIntSchema("skill4"),
    skill5: answerIntSchema("skill5"),
    kids: answerIntSchema("kids"),
    other: answerIntSchema("other"),
  })
  .strict();

const traitSchema = z.number().int().min(1).max(5);

const petSnapshotSchema = z
  .object({
    species: z.enum(["CAT", "DOG", "OTHER"]),
    size: z.enum(["S", "M", "L"]),
    ageStage: z.enum(["junior", "young", "adult", "senior"]),
    energy: traitSchema,
    independence: traitSchema,
    noise: traitSchema,
    friendliness: traitSchema,
    grooming: traitSchema,
    trainability: traitSchema,
    specialNeeds: z.boolean(),
    childFit: z.boolean().nullable(),
    petFit: z.boolean().nullable(),
  })
  .strict();

const dimIntSchema = z.number().int().min(0).max(DIMENSION_MAX_SCORE);

const selectedAxisChoiceSchema = z
  .object({
    axis: z.enum(["routine", "activity", "noise", "care", "household"]),
    code: z.string().min(1).max(32),
    score: dimIntSchema,
    kind: z.enum(["aligned", "known_gap", "needs_confirm", "mixed"]),
    reasonZh: z.string().min(1).max(320),
    reasonEn: z.string().min(1).max(320),
  })
  .strict();

const axisChoicesTupleSchema = z.tuple([
  selectedAxisChoiceSchema,
  selectedAxisChoiceSchema,
  selectedAxisChoiceSchema,
  selectedAxisChoiceSchema,
  selectedAxisChoiceSchema,
]);

const petScoreBreakdownV1Schema = z
  .object({
    version: z.literal(1),
    petId: z.string().min(1),
    dimensions: z.tuple([
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
    ]),
    rawTotal: z.number().int().min(0).max(DIMENSION_TOTAL_MAX),
    finalScore: z.number().int().min(0).max(DIMENSION_TOTAL_MAX),
    hard: z.boolean(),
    capped: z.boolean(),
    capLimit: z.number().int().nullable(),
    answersSnapshot: answersSnapshotSchema,
    petSnapshot: petSnapshotSchema,
  })
  .strict();

const petScoreBreakdownV2Schema = z
  .object({
    version: z.literal(2),
    petId: z.string().min(1),
    dimensions: z.tuple([
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
      dimIntSchema,
    ]),
    rawTotal: z.number().int().min(0).max(DIMENSION_TOTAL_MAX),
    finalScore: z.number().int().min(0).max(DIMENSION_TOTAL_MAX),
    hard: z.boolean(),
    capped: z.boolean(),
    capLimit: z.number().int().nullable(),
    answersSnapshot: answersSnapshotSchema,
    petSnapshot: petSnapshotSchema,
    axisChoices: axisChoicesTupleSchema,
  })
  .strict();

const petScoreBreakdownSchema = z.union([
  petScoreBreakdownV1Schema,
  petScoreBreakdownV2Schema,
]);

export function parsePetScoreBreakdown(
  raw: unknown,
  expected?: { petId?: string; fitScore?: number; hard?: boolean },
): PetScoreBreakdown | null {
  const parsed = petScoreBreakdownSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  const expectedSum = sumDimensionScores(data.dimensions);
  if (data.rawTotal !== expectedSum) return null;
  const expectedFinal = data.hard
    ? Math.min(HARD_CONFLICT_CAP, expectedSum)
    : expectedSum;
  if (data.finalScore !== expectedFinal) return null;
  const expectedCapped = data.hard && expectedSum > HARD_CONFLICT_CAP;
  if (data.capped !== expectedCapped) return null;
  const expectedCapLimit = data.hard ? HARD_CONFLICT_CAP : null;
  if (data.capLimit !== expectedCapLimit) return null;
  if (data.version === 2) {
    for (let i = 0; i < 5; i++) {
      const choice: SelectedAxisChoice = data.axisChoices[i];
      if (choice.axis !== DIMENSION_IDS[i]) return null;
      if (choice.score !== data.dimensions[i]) return null;
    }
  }
  if (expected?.petId !== undefined && data.petId !== expected.petId) {
    return null;
  }
  if (expected?.hard !== undefined && data.hard !== expected.hard) {
    return null;
  }
  if (
    expected?.fitScore !== undefined &&
    data.finalScore !== expected.fitScore
  ) {
    return null;
  }
  return data;
}

export function parseScoreBreakdownsByPetId(
  rawResultsJson: string | null | undefined,
  rankings?: readonly { petId: string; fitScore: number; hard?: boolean }[],
): Map<string, PetScoreBreakdown> {
  const out = new Map<string, PetScoreBreakdown>();
  if (!rawResultsJson) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawResultsJson);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return out;
  }
  const obj = parsed as Record<string, unknown>;
  // Never display fabricated breakdowns on non-LLM (rules) scoring records
  if (obj.scoringProvider !== "llm") return out;
  const mapObj = obj.scoreBreakdowns;
  if (!mapObj || typeof mapObj !== "object" || Array.isArray(mapObj)) {
    return out;
  }
  const rankingById = rankings
    ? new Map(rankings.map((r) => [r.petId, r]))
    : null;
  for (const [petId, entry] of Object.entries(
    mapObj as Record<string, unknown>,
  )) {
    const rank = rankingById?.get(petId);
    if (rankingById && !rank) continue;
    const valid = parsePetScoreBreakdown(entry, {
      petId,
      ...(rank ? { fitScore: rank.fitScore } : {}),
      ...(rank?.hard !== undefined ? { hard: rank.hard } : {}),
    });
    if (valid) {
      out.set(petId, valid);
    }
  }
  return out;
}

export function describeHardConflict(
  breakdown: PetScoreBreakdown,
  en: boolean,
): HardConflictSummary | null {
  if (!breakdown.hard) return null;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const reasons: string[] = [];
  if (a.allergy === 2 && p.grooming >= 4) {
    reasons.push(
      en
        ? `Severe allergies paired with high grooming demand (${p.grooming}/5).`
        : `重度過敏搭配高梳理需求（${p.grooming}/5）。`,
    );
  }
  if (a.hours === 0 && a.area === 0 && p.size === "L" && p.energy >= 4) {
    reasons.push(
      en
        ? `Under 4 hours at home and compact space paired with a large, high-energy pet (size L, energy ${p.energy}/5).`
        : `在家少於 4 小時、空間未滿 10 坪，搭配大型且高活力毛孩（L、活力 ${p.energy}/5）。`,
    );
  }
  if (reasons.length === 0) {
    reasons.push(
      en
        ? "A hard-conflict rule was flagged during scoring, applying a 45% maximum cap."
        : "評分時已標記硬衝突條件，因此套用 45% 上限規則。",
    );
  }
  return {
    capped: breakdown.capped,
    capLimit: HARD_CONFLICT_CAP,
    rawTotal: breakdown.rawTotal,
    finalScore: breakdown.finalScore,
    reasons,
  };
}

function speciesText(species: PetSpeciesKey, en: boolean): string {
  if (species === "CAT") return en ? "cat" : "貓";
  if (species === "DOG") return en ? "dog" : "狗";
  return en ? "pet" : "毛孩";
}

function sizeLabel(size: PetSizeKey, en: boolean): string {
  if (en) return size;
  return size === "S" ? "小型 (S)" : size === "M" ? "中型 (M)" : "大型 (L)";
}

function triFitText(val: boolean | null, en: boolean): string {
  if (val === true) return en ? "compatible" : "相容";
  if (val === false) return en ? "not compatible" : "不相容";
  return en ? "unknown" : "未知";
}

function resolveKind(
  deduction: number,
  hasKnownGap: boolean,
  hasUnknown: boolean,
): DimensionAssessmentKind {
  if (hasKnownGap && hasUnknown) return "mixed";
  if (hasKnownGap) return "known_gap";
  if (deduction === 0 && !hasUnknown) return "aligned";
  if (hasUnknown) return "needs_confirm";
  return "needs_confirm";
}

function genericDeductionIssue(
  deduction: number,
  hasUnknown: boolean,
  en: boolean,
): string {
  if (hasUnknown) {
    return en
      ? `AI deducted ${deduction} point(s) here while some relevant details are unanswered or unknown. The system comparison does not treat this as a confirmed mismatch; confirm with the shelter.`
      : `AI 在此面向扣 ${deduction} 分，且部分對應資訊為未填寫或未知；系統對照不視為確定不合，建議向收容所確認實際狀況。`;
  }
  return en
    ? `AI deducted ${deduction} point(s) here in its overall assessment. Comparing the questionnaire and pet record does not show a single definitive cause (the note below is a system-generated check, not an exact reason from the model).`
    : `AI 綜合評估在此面向扣 ${deduction} 分，現有問卷與毛孩紀錄對照未顯示單一確定原因（以下僅為系統提供的確認方向，非模型回傳的確切原因）。`;
}

function buildRoutineExplanation(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation {
  const score = breakdown.dimensions[0];
  const deduction = DIMENSION_MAX_SCORE - score;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const basis: string[] = [];
  let hasKnownGap = false;
  let hasUnknown = false;
  const issues: string[] = [];
  const suggestions: string[] = [];

  basis.push(
    en
      ? `Pet independence: ${p.independence}/5 (${speciesText(p.species, true)}, ${ageStageLabel(p.ageStage, true)})`
      : `毛孩獨立度：${p.independence}/5（${speciesText(p.species, false)}、${ageStageLabel(p.ageStage, false)}）`,
  );

  if (a.hours !== undefined) {
    basis.push(
      en
        ? `${labelText("hours", true)}: ${optionText("hours", a.hours, true)}`
        : `${labelText("hours", false)}：${optionText("hours", a.hours, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Hours at home: unanswered (to confirm)"
        : "平日在家時間：未填寫（待確認）",
    );
  }
  if (a.work !== undefined) {
    basis.push(
      en
        ? `${labelText("work", true)}: ${optionText("work", a.work, true)}`
        : `${labelText("work", false)}：${optionText("work", a.work, false)}`,
    );
  }
  if (a.trips !== undefined) {
    basis.push(
      en
        ? `${labelText("trips", true)}: ${optionText("trips", a.trips, true)}`
        : `${labelText("trips", false)}：${optionText("trips", a.trips, false)}`,
    );
  }
  if (a.independent !== undefined) {
    basis.push(
      en
        ? `${labelText("independent", true)}: ${optionText("independent", a.independent, true)}`
        : `${labelText("independent", false)}：${optionText("independent", a.independent, false)}`,
    );
  }

  if (a.hours === 0 && p.independence <= 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Limited daily time at home paired with lower independence may lead to extra stress, restlessness, or vocalizing when left alone."
        : "平日在家時間較少而毛孩獨立度偏低，獨處時可能較容易出現焦慮、不安或尋求互動。",
    );
    suggestions.push(
      en
        ? "Plan gradual alone-time practice, safe enrichment toys, or a family/sitter check-in before leaving for long stretches."
        : "可規劃分階段獨處練習、準備安全藏食或紓壓玩具，或先安排家人／保姆中途探視。",
    );
  } else if (a.hours === 1 && p.independence <= 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "With 4–8 hours at home, a lower-independence companion may still seek more check-ins or evening bonding."
        : "每日在家 4–8 小時對獨立度偏低的毛孩而言，可能需要較穩定的下班陪伴與安全感建立。",
    );
    suggestions.push(
      en
        ? "Confirm typical alone-time habits with the shelter and reserve predictable interaction right before leaving and after returning."
        : "建議向收容所確認牠過去獨處時的反應，並固定出門前與回家後的陪伴時段。",
    );
  }

  if (a.trips === 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Weekly overnight travel can disrupt feeding, bonding, and routine stability."
        : "每週外宿的節奏可能影響餵食、陪伴與作息穩定性。",
    );
    suggestions.push(
      en
        ? "Arrange a reliable recurring caregiver or licensed boarding option before bringing the pet home."
        : "建議先確認可長期配合的照顧人選或合法寄宿方案，再安排領養。",
    );
  } else if (a.trips === 1 && deduction > 0) {
    suggestions.push(
      en
        ? "Prepare a written backup-care plan for monthly overnight trips."
        : "每月外宿前可先確認親友照護或熟悉環境的替代安排。",
    );
  }

  if (a.independent === 1 && p.independence <= 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "You prefer a more independent companion, while this pet's profile suggests stronger closeness needs."
        : "你偏好獨立度較高的毛孩，而這隻毛孩資料顯示可能較黏人、需要更多陪伴。",
    );
    suggestions.push(
      en
        ? "Ask shelter staff how often the pet actively seeks attention during quiet hours."
        : "建議向收容所了解牠平日主動尋求互動的頻率與黏人程度。",
    );
  }

  if (deduction === 0) {
    return {
      id: "routine",
      label: DIMENSION_LABELS.routine[en ? 1 : 0],
      score,
      maxScore: DIMENSION_MAX_SCORE,
      deduction,
      kind: resolveKind(deduction, hasKnownGap, hasUnknown),
      basis,
      possibleIssue: issues.length > 0 ? issues.join(" ") : null,
      suggestion: suggestions.length > 0 ? suggestions.join(" ") : null,
    };
  }

  return {
    id: "routine",
    label: DIMENSION_LABELS.routine[en ? 1 : 0],
    score,
    maxScore: DIMENSION_MAX_SCORE,
    deduction,
    kind: resolveKind(deduction, hasKnownGap, hasUnknown),
    basis,
    possibleIssue:
      issues.length > 0
        ? issues.join(" ")
        : genericDeductionIssue(deduction, hasUnknown, en),
    suggestion:
      suggestions.length > 0
        ? suggestions.join(" ")
        : en
          ? "Ask the shelter about the pet's daily rest rhythm and alone-time reactions so you can plan the first few weeks smoothly."
          : "建議見面時詢問毛孩在收容所的休息節奏與獨處表現，提前規劃前幾週的作息銜接。",
  };
}

function buildActivityExplanation(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation {
  const score = breakdown.dimensions[1];
  const deduction = DIMENSION_MAX_SCORE - score;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const isCat = p.species === "CAT";
  const basis: string[] = [];
  let hasKnownGap = false;
  let hasUnknown = false;
  const issues: string[] = [];
  const suggestions: string[] = [];

  basis.push(
    en
      ? `Pet energy: ${p.energy}/5, size: ${sizeLabel(p.size, true)}`
      : `毛孩活力：${p.energy}/5、體型：${sizeLabel(p.size, false)}`,
  );

  if (a.play !== undefined) {
    basis.push(
      en
        ? `${labelText("play", true)}: ${optionText("play", a.play, true)}`
        : `${labelText("play", false)}：${optionText("play", a.play, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Daily play/walking time: unanswered (to confirm)"
        : "每日陪玩／散步時間：未填寫（待確認）",
    );
  }
  if (a.area !== undefined) {
    basis.push(
      en
        ? `${labelText("area", true)}: ${optionText("area", a.area, true)}`
        : `${labelText("area", false)}：${optionText("area", a.area, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Indoor area: unanswered (to confirm)"
        : "室內空間：未填寫（待確認）",
    );
  }
  if (a.type !== undefined) {
    basis.push(
      en
        ? `${labelText("type", true)}: ${optionText("type", a.type, true)}`
        : `${labelText("type", false)}：${optionText("type", a.type, false)}`,
    );
  }
  if (a.lift !== undefined && p.size === "L") {
    basis.push(
      en
        ? `${labelText("lift", true)}: ${optionText("lift", a.lift, true)}`
        : `${labelText("lift", false)}：${optionText("lift", a.lift, false)}`,
    );
  }
  if (a.rent === 1) {
    basis.push(
      en ? "Renting: Yes (confirm pet rules)" : "租屋：是（建議確認租約規定）",
    );
  }

  if (a.play === 0 && p.energy >= 4) {
    hasKnownGap = true;
    issues.push(
      en
        ? "High energy paired with under 15 minutes of daily play may lead to pent-up energy, pacing, or playful biting/chewing."
        : "毛孩活力偏高但每日陪玩／散步時間少於 15 分鐘，可能出現精力無法釋放、焦躁或啃咬家具的情況。",
    );
    suggestions.push(
      isCat
        ? en
          ? "Add short indoor wand-play sessions, food puzzles, and vertical perches so the cat can release energy safely indoors."
          : "可在室內安排短時段逗貓棒互動、藏食玩具與垂直跳台，協助貓咪在室內安全消耗體力。"
        : en
          ? "Split activity into two shorter leash walks or indoor sniff games, or arrange help from family/walkers on busy days."
          : "可將活動拆成兩段短程牽繩散步或室內嗅聞遊戲，忙碌日也可先安排家人協助。",
    );
  } else if (a.play === 1 && p.energy === 5) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Very high energy (5/5) may occasionally exceed 15–45 minutes of daily activity."
        : "活力達 5/5 的毛孩在精力高峰期可能需要超過 15–45 分鐘的互動刺激。",
    );
    suggestions.push(
      isCat
        ? en
          ? "Prepare indoor vertical space and rotating enrichment toys in addition to daily play."
          : "除了每日互動外，可搭配輪替式室內玩具與垂直動線增加活動變化。"
        : en
          ? "Supplement routine walks with sniff games or recall practice on weekends."
          : "平日可搭配嗅聞遊戲消耗腦力，假日酌量增加戶外探索時間。",
    );
  }

  if (a.area === 0 && p.size === "L") {
    hasKnownGap = true;
    issues.push(
      en
        ? "A large pet in under 33 m² may have limited room to turn around, rest comfortably, and move freely."
        : "大型毛孩住在未滿 10 坪空間，日常轉身、伸展與活動動線可能較受限。",
    );
    suggestions.push(
      isCat
        ? en
          ? "Keep floor pathways clear and maximize sturdy vertical resting shelves while securing windows."
          : "保持地面動線暢通並善用穩固垂直空間，同時確認門窗防墜措施。"
        : en
          ? "Plan a dedicated resting corner with clear floor pathways and rely on regular outdoor leash walks for exercise."
          : "規劃專屬休息角落與暢通動線，並靠規律戶外牽繩散步補足活動量。",
    );
  }

  if (p.size === "L" && a.lift === 0 && a.type !== 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "No elevator in a multi-floor building can make daily stairs harder for a large pet as it ages or during recovery."
        : "公寓或大樓無電梯時，大型毛孩在高齡、受傷或就醫期間上下樓梯可能較吃力。",
    );
    suggestions.push(
      en
        ? "Check floor height and plan how you would assist or carry the pet during vet trips."
        : "可評估樓層高度，並預先確認就醫或緊急移動時的協助方式。",
    );
  }

  if (a.rent === 1 && deduction > 0) {
    suggestions.push(
      en
        ? "Double-check landlord and building pet rules before finalizing adoption (this is only a reminder, not assumed disallowed)."
        : "若為租屋，建議領養前確認房東與社區寵物規範（僅提醒確認，非假設不可飼養）。",
    );
  }

  if (deduction === 0) {
    return {
      id: "activity",
      label: DIMENSION_LABELS.activity[en ? 1 : 0],
      score,
      maxScore: DIMENSION_MAX_SCORE,
      deduction,
      kind: resolveKind(deduction, hasKnownGap, hasUnknown),
      basis,
      possibleIssue: issues.length > 0 ? issues.join(" ") : null,
      suggestion: suggestions.length > 0 ? suggestions.join(" ") : null,
    };
  }

  return {
    id: "activity",
    label: DIMENSION_LABELS.activity[en ? 1 : 0],
    score,
    maxScore: DIMENSION_MAX_SCORE,
    deduction,
    kind: resolveKind(deduction, hasKnownGap, hasUnknown),
    basis,
    possibleIssue:
      issues.length > 0
        ? issues.join(" ")
        : genericDeductionIssue(deduction, hasUnknown, en),
    suggestion:
      suggestions.length > 0
        ? suggestions.join(" ")
        : isCat
          ? en
            ? "Confirm favorite indoor play styles and resting heights with the shelter."
            : "建議向收容所確認這隻貓咪偏好的室內互動方式與休息位置。"
          : en
            ? "Confirm the pet's current walk pace and preferred play routines with the shelter."
            : "建議向收容所確認這隻毛孩目前的散步節奏與喜好活動。",
  };
}

function buildNoiseExplanation(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation {
  const score = breakdown.dimensions[2];
  const deduction = DIMENSION_MAX_SCORE - score;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const basis: string[] = [];
  let hasKnownGap = false;
  let hasUnknown = false;
  const issues: string[] = [];
  const suggestions: string[] = [];

  const petNoiseDesc =
    p.noise <= 2
      ? en
        ? "quieter end"
        : "偏低／較安靜"
      : p.noise >= 4
        ? en
          ? "more vocal end"
          : "偏高／較常發聲"
        : en
          ? "moderate"
          : "中等";

  basis.push(
    en
      ? `Pet noise rating: ${p.noise}/5 (1=quietest, 5=most vocal; ${petNoiseDesc})`
      : `毛孩聲量數值：${p.noise}/5（1最安靜、5最常發聲；${petNoiseDesc}）`,
  );

  if (a.noise !== undefined) {
    basis.push(
      en
        ? `${labelText("noise", true)}: ${optionText("noise", a.noise, true)}`
        : `${labelText("noise", false)}：${optionText("noise", a.noise, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Noise tolerance: unanswered (to confirm)"
        : "噪音容忍度：未填寫（待確認）",
    );
  }
  if (a.quiet !== undefined) {
    basis.push(
      en
        ? `${labelText("quiet", true)}: ${optionText("quiet", a.quiet, true)}`
        : `${labelText("quiet", false)}：${optionText("quiet", a.quiet, false)}`,
    );
  }
  if (a.sleep !== undefined) {
    basis.push(
      en
        ? `${labelText("sleep", true)}: ${optionText("sleep", a.sleep, true)}`
        : `${labelText("sleep", false)}：${optionText("sleep", a.sleep, false)}`,
    );
  }

  // Noise direction check:
  // pet.noise 1..5 (higher = more vocal) vs user a.noise 0..4 (higher = more tolerant)
  const toleranceScale = a.noise !== undefined ? a.noise + 1 : null; // 1..5
  const wantsQuiet = a.quiet === 1;

  if (wantsQuiet && p.noise >= 3) {
    hasKnownGap = true;
    issues.push(
      en
        ? `You prefer a quiet companion while this pet's noise rating is ${p.noise}/5, so daily vocalizing may feel noticeable.`
        : `你偏好安靜的毛孩，而這隻毛孩聲量數值為 ${p.noise}/5，日常發聲頻率可能比預期更明顯。`,
    );
  } else if (toleranceScale !== null && p.noise > toleranceScale) {
    hasKnownGap = true;
    issues.push(
      en
        ? `Pet noise rating (${p.noise}/5) is higher than your selected tolerance level (${toleranceScale}/5), so daily vocalizing could exceed your comfort range.`
        : `毛孩聲量數值（${p.noise}/5）高於你的噪音容忍度（第 ${toleranceScale}/5 級），日常叫聲累計可能超出舒適範圍。`,
    );
  } else if (a.sleep === 0 && p.noise >= 4) {
    hasKnownGap = true;
    issues.push(
      en
        ? "With an early sleep schedule and a higher-noise rating (4–5/5), evening or dawn vocalizing could possibly affect rest."
        : "若你習慣早睡而毛孩聲量偏高（4–5/5），夜間或清晨的活動叫聲可能影響睡眠。",
    );
  }

  if (issues.length > 0) {
    suggestions.push(
      p.species === "CAT"
        ? en
          ? "Ask shelter staff when vocalizing usually happens (e.g., feeding or night) and build predictable feeding and calm play routines."
          : "建議向收容所確認這隻貓咪通常何時叫聲較多（例如討食或夜間），並建立固定餵食與睡前互動習慣。"
        : en
          ? "Ask what triggers vocalizing and consider reducing avoidable triggers and rewarding calm behavior."
          : "建議詢問這隻狗狗常見的發聲觸發情境，並可搭配減少刺激與獎勵平靜表現。",
    );
  }

  if (deduction === 0) {
    return {
      id: "noise",
      label: DIMENSION_LABELS.noise[en ? 1 : 0],
      score,
      maxScore: DIMENSION_MAX_SCORE,
      deduction,
      kind: resolveKind(deduction, hasKnownGap, hasUnknown),
      basis,
      possibleIssue: issues.length > 0 ? issues.join(" ") : null,
      suggestion: suggestions.length > 0 ? suggestions.join(" ") : null,
    };
  }

  return {
    id: "noise",
    label: DIMENSION_LABELS.noise[en ? 1 : 0],
    score,
    maxScore: DIMENSION_MAX_SCORE,
    deduction,
    kind: resolveKind(deduction, hasKnownGap, hasUnknown),
    basis,
    possibleIssue:
      issues.length > 0
        ? issues.join(" ")
        : genericDeductionIssue(deduction, hasUnknown, en),
    suggestion:
      suggestions.length > 0
        ? suggestions.join(" ")
        : en
          ? "Confirm typical vocalizing habits and sound sensitivities with the shelter before bringing the pet home."
          : "建議見面時向收容所了解毛孩平日發聲習慣與對環境聲響的反應。",
  };
}

function buildCareExplanation(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation {
  const score = breakdown.dimensions[3];
  const deduction = DIMENSION_MAX_SCORE - score;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const basis: string[] = [];
  let hasKnownGap = false;
  let hasUnknown = false;
  const issues: string[] = [];
  const suggestions: string[] = [];

  basis.push(
    en
      ? `Grooming demand: ${p.grooming}/5, trainability: ${p.trainability}/5, special needs: ${p.specialNeeds ? "Yes" : "No"}`
      : `梳理需求：${p.grooming}/5、可訓練度：${p.trainability}/5、特殊需求：${p.specialNeeds ? "有" : "無"}`,
  );

  if (a.allergy !== undefined) {
    basis.push(
      en
        ? `${labelText("allergy", true)}: ${optionText("allergy", a.allergy, true)}`
        : `${labelText("allergy", false)}：${optionText("allergy", a.allergy, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Allergy severity: unanswered (to confirm)"
        : "過敏程度：未填寫（待確認）",
    );
  }
  if (a.groom !== undefined) {
    basis.push(
      en
        ? `${labelText("groom", true)}: ${optionText("groom", a.groom, true)}`
        : `${labelText("groom", false)}：${optionText("groom", a.groom, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Grooming frequency: unanswered (to confirm)"
        : "梳毛頻率：未填寫（待確認）",
    );
  }
  if (a.experience !== undefined) {
    basis.push(
      en
        ? `${labelText("experience", true)}: ${optionText("experience", a.experience, true)}`
        : `${labelText("experience", false)}：${optionText("experience", a.experience, false)}`,
    );
  }
  if (a.patience !== undefined) {
    basis.push(
      en
        ? `${labelText("patience", true)}: ${optionText("patience", a.patience, true)}`
        : `${labelText("patience", false)}：${optionText("patience", a.patience, false)}`,
    );
  }
  if (a.money !== undefined) {
    if (a.money === 0) {
      hasUnknown = true;
      basis.push(
        en
          ? `${labelText("money", true)}: ${optionText("money", a.money, true)} (to confirm)`
          : `${labelText("money", false)}：${optionText("money", a.money, false)}（待確認）`,
      );
    } else {
      basis.push(
        en
          ? `${labelText("money", true)}: ${optionText("money", a.money, true)}`
          : `${labelText("money", false)}：${optionText("money", a.money, false)}`,
      );
    }
  }

  if (a.allergy === 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Severe allergies are noted; do not assume lower grooming demand means hypoallergenic."
        : "你已填寫重度過敏；請勿依梳理需求高低推測是否低敏。",
    );
    suggestions.push(
      en
        ? "Consult a physician and shelter staff about coat care and allergen exposure before adopting."
        : "領養前請先諮詢醫師與收容所人員，並安排近距離接觸評估過敏反應。",
    );
  } else if (a.allergy === 1 && p.grooming >= 3) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Mild allergies paired with moderate-to-high grooming needs may require extra coat-care planning."
        : "輕度過敏搭配中至高梳理需求，可能較容易在整理毛髮時感到不適。",
    );
    suggestions.push(
      en
        ? "Meet the pet in person, plan regular vacuuming/air filtration, and confirm brushing tolerance."
        : "建議實際互動觀察過敏反應，並規劃清潔與排毛整理頻率。",
    );
  }

  if (
    (a.groom === 0 && p.grooming >= 3) ||
    (a.groom === 1 && p.grooming >= 4)
  ) {
    hasKnownGap = true;
    issues.push(
      en
        ? `Grooming demand (${p.grooming}/5) may exceed your planned brushing frequency (${optionText("groom", a.groom!, en)}).`
        : `毛孩梳理需求（${p.grooming}/5）可能高於你預計的梳毛頻率（${optionText("groom", a.groom!, false)}），容易出現打結或皮膚整理負擔。`,
    );
    suggestions.push(
      en
        ? "Start with brief, gentle brushing sessions or budget for periodic professional grooming."
        : "可先從短時間、低壓力的梳毛建立習慣，或預留定期美容協助預算。",
    );
  }

  if (p.specialNeeds) {
    const missingCareSupport =
      a.skill2 !== 1 || a.careCheckup !== 1 || a.money === 0 || a.money === undefined;
    if (missingCareSupport) {
      hasKnownGap = true;
      issues.push(
        en
          ? "This pet has special care needs, while medication skill, regular check-up readiness, or budget is not fully confirmed."
          : "這隻毛孩有特殊照護需求，但目前給藥技能、定期健檢或預算規劃尚未完全確認。",
      );
      suggestions.push(
        en
          ? "Confirm exact care tasks, medications, diet, and estimated monthly vet expenses with the shelter first."
          : "領養前請先向收容所確認具體照護流程、用藥、飲食與預估醫療支出。",
      );
    }
  }

  if (a.experience === 0 && p.trainability <= 2) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Lower trainability (1–2/5) may take more patience and consistent positive reinforcement for a first-time caregiver."
        : "毛孩可訓練度偏低（1–2/5），對初次飼養者而言可能需要更多耐心與一致的引導方式。",
    );
    suggestions.push(
      en
        ? "Ask which cues or rewards already work at the shelter, and consider beginner positive-reinforcement guidance."
        : "建議詢問收容所平時有效的獎勵與引導方式，必要時搭配基礎正向訓練資源。",
    );
  }

  if (deduction === 0) {
    return {
      id: "care",
      label: DIMENSION_LABELS.care[en ? 1 : 0],
      score,
      maxScore: DIMENSION_MAX_SCORE,
      deduction,
      kind: resolveKind(deduction, hasKnownGap, hasUnknown),
      basis,
      possibleIssue: issues.length > 0 ? issues.join(" ") : null,
      suggestion: suggestions.length > 0 ? suggestions.join(" ") : null,
    };
  }

  return {
    id: "care",
    label: DIMENSION_LABELS.care[en ? 1 : 0],
    score,
    maxScore: DIMENSION_MAX_SCORE,
    deduction,
    kind: resolveKind(deduction, hasKnownGap, hasUnknown),
    basis,
    possibleIssue:
      issues.length > 0
        ? issues.join(" ")
        : genericDeductionIssue(deduction, hasUnknown, en),
    suggestion:
      suggestions.length > 0
        ? suggestions.join(" ")
        : en
          ? "Confirm brushing tolerance and any health follow-up schedule during your shelter visit."
          : "建議見面時確認梳毛接受度以及後續照護與健檢注意事項。",
  };
}

function buildHouseholdExplanation(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation {
  const score = breakdown.dimensions[4];
  const deduction = DIMENSION_MAX_SCORE - score;
  const a = breakdown.answersSnapshot;
  const p = breakdown.petSnapshot;
  const basis: string[] = [];
  let hasKnownGap = false;
  let hasUnknown = false;
  const issues: string[] = [];
  const suggestions: string[] = [];

  basis.push(
    en
      ? `Friendliness: ${p.friendliness}/5, child compatibility: ${triFitText(p.childFit, true)}, other-pet compatibility: ${triFitText(p.petFit, true)}`
      : `親人友善度：${p.friendliness}/5、兒童相處：${triFitText(p.childFit, false)}、其他寵物相處：${triFitText(p.petFit, false)}`,
  );

  if (a.kids !== undefined) {
    basis.push(
      en
        ? `${labelText("kids", true)}: ${optionText("kids", a.kids, true)}`
        : `${labelText("kids", false)}：${optionText("kids", a.kids, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Young children at home: unanswered (to confirm)"
        : "家有幼兒：未填寫（待確認）",
    );
  }
  if (a.other !== undefined) {
    basis.push(
      en
        ? `${labelText("other", true)}: ${optionText("other", a.other, true)}`
        : `${labelText("other", false)}：${optionText("other", a.other, false)}`,
    );
  } else {
    hasUnknown = true;
    basis.push(
      en
        ? "Other animals at home: unanswered (to confirm)"
        : "家有其他動物：未填寫（待確認）",
    );
  }

  if (a.kids === 1) {
    if (p.childFit === false) {
      hasKnownGap = true;
      issues.push(
        en
          ? "The shelter record marks this pet as not compatible with young children."
          : "毛孩資料已標記為與幼兒不相容，直接混住可能存在互動壓力或安全風險。",
      );
      suggestions.push(
        en
          ? "Discuss safety boundaries and whether this pet is suitable for a household with young children with shelter staff before proceeding."
          : "請務必先與收容所討論安全界線與適合度，評估是否能確保幼兒與毛孩各自的安全空間。",
      );
    } else if (p.childFit === null) {
      hasUnknown = true;
      suggestions.push(
        en
          ? "Child compatibility is currently unknown (not treated as incompatible); arrange a supervised family visit to observe reactions."
          : "目前兒童相處評估為未知（不視為不相容），建議安排受監督的家庭互動確認反應。",
      );
    }
  }

  if (a.other === 1) {
    if (p.petFit === false) {
      hasKnownGap = true;
      issues.push(
        en
          ? "The shelter record marks this pet as not compatible with other pets."
          : "毛孩資料已標記為與其他寵物不相容，同住可能引發衝突或緊迫。",
      );
      suggestions.push(
        en
          ? "Discuss feasibility and strict separation plans with the shelter before considering adoption."
          : "請先與收容所討論實際風險及完整隔離計畫，避免貿然混養。",
      );
    } else if (p.petFit === null) {
      hasUnknown = true;
      suggestions.push(
        en
          ? "Other-pet compatibility is currently unknown (not treated as incompatible); plan gradual scent-swapping and supervised introductions."
          : "目前其他寵物相處評估為未知（不視為不相容），建議採隔離、氣味交換與循序見面。",
      );
    }
  }

  if (a.kids === 0 && a.other === 0 && a.experience === 0 && p.friendliness <= 2 && a.skill5 !== 1) {
    hasKnownGap = true;
    issues.push(
      en
        ? "Lower friendliness (1–2/5) may mean a slower trust-building period for a first-time caregiver."
        : "友善度偏低（1–2/5）可能代表牠需要較長時間建立信任，初次飼養者須預留適應期。",
    );
    suggestions.push(
      en
        ? "Provide a quiet retreat spot and let the pet approach at its own pace without forcing handling."
        : "預留不受打擾的休息角落，讓毛孩依自己的步調靠近，不強迫抱摸。",
    );
  }

  if (deduction === 0) {
    return {
      id: "household",
      label: DIMENSION_LABELS.household[en ? 1 : 0],
      score,
      maxScore: DIMENSION_MAX_SCORE,
      deduction,
      kind: resolveKind(deduction, hasKnownGap, hasUnknown),
      basis,
      possibleIssue: issues.length > 0 ? issues.join(" ") : null,
      suggestion: suggestions.length > 0 ? suggestions.join(" ") : null,
    };
  }

  return {
    id: "household",
    label: DIMENSION_LABELS.household[en ? 1 : 0],
    score,
    maxScore: DIMENSION_MAX_SCORE,
    deduction,
    kind: resolveKind(deduction, hasKnownGap, hasUnknown),
    basis,
    possibleIssue:
      issues.length > 0
        ? issues.join(" ")
        : genericDeductionIssue(deduction, hasUnknown, en),
    suggestion:
      suggestions.length > 0
        ? suggestions.join(" ")
        : en
          ? "Confirm the pet's documented social behavior with shelter staff during your visit."
          : "建議見面時向收容所確認毛孩的實際互動紀錄與適應方式。",
  };
}

export function buildDimensionExplanations(
  breakdown: PetScoreBreakdown,
  en: boolean,
): DimensionExplanation[] {
  const base: DimensionExplanation[] = [
    buildRoutineExplanation(breakdown, en),
    buildActivityExplanation(breakdown, en),
    buildNoiseExplanation(breakdown, en),
    buildCareExplanation(breakdown, en),
    buildHouseholdExplanation(breakdown, en),
  ];
  if (breakdown.version !== 2 || !breakdown.axisChoices) {
    return base;
  }
  return base.map((row, idx) => {
    const choice = breakdown.axisChoices![idx];
    return {
      ...row,
      aiChoice: {
        code: choice.code,
        kind: choice.kind,
        reason: en ? choice.reasonEn : choice.reasonZh,
      },
    };
  });
}
