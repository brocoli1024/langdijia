import type { Lang, Pair } from "@/features/forms/fields";

export interface ScenarioFieldDef {
  key:
    | "scenarioVet20k"
    | "scenarioMoveBan"
    | "scenarioBehavior"
    | "scenarioLongAway"
    | "scenarioFamilyOppose"
    | "scenarioPetConflict"
    | "scenarioSeniorCare";
  label: Pair;
  values: readonly [Pair, Pair, Pair];
}

export const SCENARIO_FIELDS: readonly ScenarioFieldDef[] = [
  {
    key: "scenarioVet20k",
    label: [
      "情境：突發醫療費用達新台幣 2 萬元時",
      "Scenario: Unexpected NT$20,000 vet bill",
    ],
    values: [
      ["尚無把握支付，需要再評估", "Not sure I can cover it yet"],
      [
        "可先墊付或分期，之後再調整預算",
        "Can cover via installment or budget adjustment",
      ],
      [
        "已備妥急用金／保險，可立即支付就醫",
        "Covered by emergency savings or insurance",
      ],
    ],
  },
  {
    key: "scenarioMoveBan",
    label: [
      "情境：未來搬家或新住處禁養寵物時",
      "Scenario: Moving or new housing bans pets",
    ],
    values: [
      [
        "可能需先找人接手或退回送養單位",
        "May need to rehome or return the pet",
      ],
      [
        "暫請親友代養，再找可養寵住處",
        "Temporary family foster while finding pet-friendly housing",
      ],
      [
        "優先篩選可養寵物件，搬遷必帶同行",
        "Only choose pet-friendly housing and bring the pet",
      ],
    ],
  },
  {
    key: "scenarioBehavior",
    label: [
      "情境：出現分離焦慮、亂尿或吠叫等行為問題時",
      "Scenario: Separation anxiety, accidents, or barking",
    ],
    values: [
      [
        "不知如何處理，容易考慮放棄",
        "Unsure how to handle; may consider giving up",
      ],
      [
        "會嘗試自行查詢並調整環境",
        "Will research and adjust the home setup",
      ],
      [
        "先就醫排除生理原因，再搭配正向訓練或訓練師",
        "Check with a vet first, then positive training or a trainer",
      ],
    ],
  },
  {
    key: "scenarioLongAway",
    label: [
      "情境：臨時需長時間離家或出差超過 2 天時",
      "Scenario: Unexpected trip over 2 days",
    ],
    values: [
      ["留在家裡多放飼料與水即可", "Leave extra food and water at home"],
      [
        "會臨時找朋友或鄰居幫忙看看",
        "Try asking a friend or neighbor last minute",
      ],
      [
        "已確認固定代養親友、到府保姆或合法旅館",
        "Confirmed caregiver, in-home sitter, or licensed boarding",
      ],
    ],
  },
  {
    key: "scenarioFamilyOppose",
    label: [
      "情境：若同住家人日後反對繼續飼養時",
      "Scenario: Household member later objects to keeping the pet",
    ],
    values: [
      ["只能配合家人要求另覓飼主", "Would have to rehome if family objects"],
      [
        "再與家人協商分工與生活調整",
        "Will negotiate duties and compromises with family",
      ],
      [
        "已取得全體共識與照顧分工，搬離亦自行負責到底",
        "Full agreement settled; committed to full responsibility",
      ],
    ],
  },
  {
    key: "scenarioPetConflict",
    label: [
      "情境：若與現有或未來其他寵物發生衝突時",
      "Scenario: Conflict with current or future pets",
    ],
    values: [
      [
        "直接混養觀察，不行就分開送養",
        "Keep together and rehome if it fails",
      ],
      [
        "先關籠隔離幾天再試著接觸",
        "Crate-separate briefly, then try meeting again",
      ],
      [
        "分房隔離循序漸進介紹，必要時尋求行為師協助",
        "Separate rooms, gradual introduction, and trainer help if needed",
      ],
    ],
  },
  {
    key: "scenarioSeniorCare",
    label: [
      "情境：若毛孩進入高齡或需長期用藥照護時",
      "Scenario: Senior care or long-term medication",
    ],
    values: [
      [
        "難以負荷長期照護與醫療開銷",
        "Hard to handle long-term care and medical costs",
      ],
      [
        "願意嘗試，但需再確認時間與費用彈性",
        "Willing to try, though time and cost need planning",
      ],
      [
        "有長期照護意願與預算規劃，並安排定期健檢",
        "Committed with time/budget plan and regular checkups",
      ],
    ],
  },
] as const;

export const SCENARIO_KEYS = new Set<string>(SCENARIO_FIELDS.map((f) => f.key));

export interface CrossContradictionHint {
  code: string;
  severity: "warning" | "high";
  message: Pair;
}

/**
 * Evaluates live and server-side cross-field contradictions between structured
 * answers, current-pet count, and the 7 scenario questions.
 * Used for both interactive form hints and scoring/review transparency.
 * All results are guidance only — human staff make the final decision.
 */
export function evaluateCrossContradictions(
  answers: Record<string, string | undefined>,
): CrossContradictionHint[] {
  const hints: CrossContradictionHint[] = [];
  const push = (
    code: string,
    severity: "warning" | "high",
    zh: string,
    en: string,
  ) => {
    if (!hints.some((h) => h.code === code)) {
      hints.push({ code, severity, message: [zh, en] });
    }
  };

  const homeRaw = answers.home?.trim();
  const aloneRaw = answers.alone?.trim();
  const peopleRaw = answers.people?.trim();
  const home = homeRaw ? Number(homeRaw) : Number.NaN;
  const alone = aloneRaw ? Number(aloneRaw) : Number.NaN;
  const people = peopleRaw ? Number(peopleRaw) : Number.NaN;

  if (Number.isFinite(home) && Number.isFinite(alone)) {
    if (home + alone > 24) {
      push(
        "hours_exceed_24",
        "high",
        "每天在家時數與最長連續獨處時數合計超過 24 小時，請核對平日作息。",
        "Daily hours at home plus longest hours alone exceed 24 hours.",
      );
    } else if (
      Number.isFinite(people) &&
      people === 1 &&
      home === 0 &&
      alone === 0
    ) {
      push(
        "hours_zero_single",
        "warning",
        "單人同住但在家與獨處時數皆填 0，請確認實際照護時段。",
        "Single-person household reports 0 hours at home and 0 hours alone.",
      );
    }
  }

  if (
    answers.housing === "1" &&
    answers.rental === "1" &&
    answers.permission === "0"
  ) {
    push(
      "housing_rental_conflict",
      "high",
      "資格快篩勾選住處允許養寵，但租屋尚未取得房東同意。",
      "Eligibility says pets are allowed, yet landlord permission is not confirmed.",
    );
  }
  if (answers.housing === "1" && answers.community === "0") {
    push(
      "housing_community_conflict",
      "high",
      "資格快篩勾選住處允許養寵，但社區規約不允許養寵。",
      "Eligibility says pets are allowed, yet community rules forbid pets.",
    );
  }
  if (answers.outdoor === "1" && answers.safe === "0") {
    push(
      "outdoor_safety_gap",
      "warning",
      "有陽台或庭院，但尚未備妥防墜網、圍籬或安全牽繩動線。",
      "Balcony or yard is present without safety screening or fencing.",
    );
  }
  if (answers.budgetAffordable === "0") {
    push(
      "budget_not_affordable",
      "warning",
      "勾選每月可支配收入不足以負擔預算，建議預先規劃緩衝與照護開銷。",
      "Disposable income may not cover the monthly care budget.",
    );
  }
  if (answers.budget === "0" && answers.reserve === "0") {
    push(
      "budget_reserve_unplanned",
      "warning",
      "每月照護預算與緊急醫療預備金目前皆為規劃中。",
      "Both monthly budget and emergency reserve are still undecided.",
    );
  }

  // Scenario cross-checks
  if (
    answers.scenarioVet20k === "2" &&
    (answers.reserve === "0" ||
      (answers.budget === "0" && answers.budgetAffordable === "0"))
  ) {
    push(
      "scenario_vet20k_conflict",
      "high",
      "2 萬元醫療情境勾選「已備妥急用金／保險」，但緊急醫療預備金仍為「規劃中」或負擔不足，請核對實際準備。",
      "You indicated NT$20,000 emergency care is covered, but the reserve is still undecided or unaffordable.",
    );
  }
  if (answers.scenarioMoveBan === "0" && answers.housing === "1") {
    push(
      "scenario_move_conflict",
      "high",
      "搬家禁養情境選擇「可能需退回或另覓飼主」，與長期穩定居住與終身照顧承諾存在風險差異。",
      "Selecting rehoming/return if housing bans pets conflicts with long-term care continuity.",
    );
  }
  if (answers.scenarioFamilyOppose === "0" && answers.family === "1") {
    push(
      "scenario_family_conflict",
      "high",
      "同住成員目前勾選皆同意，但家人反對情境選擇「只能另覓飼主」，建議再確認家庭共識與備援分工。",
      "Household agreement is checked, yet family opposition would result in rehoming.",
    );
  }
  if (
    answers.scenarioLongAway === "0" &&
    Boolean(answers.travel?.trim()) &&
    /(?:家人|親友|朋友|鄰居|保姆|保母|旅館|住宿|寄宿|代養|sitter|boarding|family|parents|friend|neighbor)/i.test(
      answers.travel ?? "",
    )
  ) {
    push(
      "scenario_long_away_conflict",
      "high",
      "長時間離家情境選擇「留在家多放飼料與水」，與旅行照顧欄位填寫的代養安排矛盾。",
      "Leaving the pet unattended conflicts with the caregiver plan written under travel care.",
    );
  }
  if (
    (answers.scenarioBehavior === "0" || answers.scenarioSeniorCare === "0") &&
    answers.pledge0 === "1"
  ) {
    push(
      "scenario_commitment_conflict",
      "high",
      "已勾選「終身照顧」，但行為問題或高齡照護情境表達可能難以負荷或放棄，建議面談討論實際支持資源。",
      "Lifelong care commitment conflicts with uncertainty about behavior or senior care.",
    );
  }

  const petsCountNum =
    answers.petsCount !== undefined && /^\d+$/.test(answers.petsCount.trim())
      ? Number(answers.petsCount.trim())
      : 0;
  const hasExistingPets =
    petsCountNum > 0 ||
    answers.petsHas === "yes" ||
    Boolean(
      answers.pets?.trim() &&
        !/^(無|沒有|none|no|0)$/i.test(answers.pets.trim()) &&
        !/^目前無/i.test(answers.pets.trim()),
    );
  if (hasExistingPets && answers.scenarioPetConflict === "0") {
    push(
      "scenario_pet_conflict_risk",
      "high",
      "家中有現有寵物，但衝突情境選擇「直接混養，不行就分開送養」，具高度安全與磨合風險。",
      "With existing pets at home, mixing directly and rehoming on conflict poses high safety risk.",
    );
  }

  return hints;
}

export function crossHintText(hint: CrossContradictionHint, lang: Lang): string {
  return hint.message[lang === "en" ? 1 : 0];
}
