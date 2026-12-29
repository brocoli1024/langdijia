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

const ZH_CARE_TERM =
  "(?:家人|父母|爸媽|親友|朋友|鄰居|保姆|保母|旅館|住宿|寄宿|代養|代顧|安親|到府)";
const EN_CARE_TERM =
  "(?:(?:pet[\\s-]?)?sitter|boarding|kennel|daycare|family|parents?|friends?|neighbou?rs?|relatives?|partner|roommate|sister|brother|caregiver|house[\\s-]?sit(?:ter|ting)?|backup)";

const ZH_PERSON_TERM =
  "(?:家人|父母|爸媽|爸爸|媽媽|伴侶|配偶|先生|太太|老公|老婆|男友|女友|室友|親友|親戚|朋友|友人|鄰居|同事|姐姐|姊姊|哥哥|弟弟|妹妹|手足|阿姨|叔叔|伯伯|姑姑|舅舅|阿公|阿嬤|爺爺|奶奶|公公|婆婆|岳父|岳母)";
const EN_PERSON_TERM =
  "(?:family|parents?|mom|dad|mother|father|partner|spouse|husband|wife|boyfriend|girlfriend|roommate|friends?|relatives?|neighbou?rs?|sisters?|brothers?|siblings?|aunts?|uncles?|cousins?|colleagues?|coworkers?)";

const ZH_CARE_SERVICE_RE =
  /(?:到府(?:保姆|保母|照顧|照護|餵食|清砂|換水|看顧)|保姆|保母|寵物旅館|寵物住宿|寵物寄宿|寵物安親|合法旅館|安親|寄宿|代養|代顧|寄養|託育|託管|照護員|(?:預約|訂|安排|送去|入住).{0,4}(?:旅館|住宿))/u;
const EN_CARE_SERVICE_RE =
  /\b(?:(?:pet[\s-]?)?sitters?|pet[\s-]?sitting|house[\s-]?sit(?:ter|ting)?|boarding|kennel|daycare|caregiver|backup\s+(?:caregiver|sitter))\b/i;

const ZH_PERSON_RE = new RegExp(ZH_PERSON_TERM, "u");
const EN_PERSON_RE = new RegExp(`\\b${EN_PERSON_TERM}\\b`, "i");

const ZH_CARE_ROLE_RE =
  /(?:照顧|照護|看顧|看照|代養|代顧|寄養|託付|委託|接手|輪流|分擔|後援|暫住|到府|上門|來家裡|幫忙|協助|幫顧|幫餵|幫遛|幫溜|幫清|幫換水|幫看|幫照|餵食|餵飯|換水|給水|清砂|貓砂|鏟屎|散步|遛狗|溜狗|陪玩|陪伴|餵藥|來顧|來照顧|來看|看看|交給|留給)/u;
const EN_CARE_ROLE_RE =
  /\b(?:care(?:\s+for)?|look(?:ing|s)?\s+after|watch(?:ing|es)?|babysit(?:ting|s)?|pet[\s-]?sit(?:ting|s)?|house[\s-]?sit(?:ting|s)?|drop[\s-]?(?:in|by)|stop\s+by|come\s+over|check[\s-]?ins?|check\s+on|visits?|take\s+care\s+of|feed(?:ing|s)?|walk(?:ing|s)?|litter|medicat(?:e|ing|ion)|help(?:\s+(?:with|out|care))?|stay\s+with|leave\s+(?:it|them|him|her|the\s+(?:pet|cat|dog)|my\s+(?:pet|cat|dog))\s+with|host|keep\s+(?:it|them|him|her|the\s+(?:pet|cat|dog)|my\s+(?:pet|cat|dog))|take\s+turns|share\s+(?:daily\s+)?care|backup)\b/i;

const ZH_CO_TRAVEL_RE = new RegExp(
  `(?:跟|和|與|同|帶)?\\s*${ZH_PERSON_TERM}(?:們)?\\s*(?:一起|一同|同行|都)?\\s*(?:出國|出差|旅遊|旅行|度假|渡假|返鄉|外宿|外出|搬家|去玩|逛街|吃飯)`,
  "gu",
);
const EN_CO_TRAVEL_RE = new RegExp(
  `\\b(?:travel(?:ing|ling)?|go(?:ing)?\\s+(?:abroad|away|on\\s+(?:vacation|holiday|a\\s+trip))|vacation(?:ing)?|trip|out\\s+of\\s+town)\\s+(?:with|alongside)\\s+(?:my\\s+|our\\s+|the\\s+)?${EN_PERSON_TERM}\\b|\\b(?:my\\s+|our\\s+)?${EN_PERSON_TERM}\\s+(?:(?:is|are|will\\s+be)\\s+)?(?:travel(?:ing|ling)?|go(?:ing)?\\s+(?:abroad|away|on\\s+(?:vacation|holiday|a\\s+trip))|coming)\\s+(?:together|along|with\\s+(?:me|us))\\b`,
  "gi",
);

const ZH_NEGATED_CAREGIVER_RE = new RegExp(
  `(?:無|沒有|沒)(?:任何|其他|別的)?人(?:可以?|能|會|願意?|幫忙|協助|來|去)?(?:照顧|照護|代養|代顧|看顧|餵食|幫忙|協助|顧)?|(?:沒有|沒|無|並無|並沒(?:有)?|不找|不請|不用|不需要|不打算|不會|無法|沒辦法|找不到|未(?:曾)?安排|沒安排|還?沒(?:有)?)(?:特別|主動|另外)?(?:找|請|用|預約|安排)?\\s*(?:任何|固定|合適|其他|認識的|可靠的|合法的)?${ZH_CARE_TERM}(?:\\s*(?:或|以及|及|與|跟|和|/)\\s*(?:任何|固定|合適|其他|合法的)?${ZH_CARE_TERM})*(?:\\s*(?:可以?|能|會|願意?)\\s*(?:幫忙|協助|照顧|照護|代養|代顧|看顧|餵食|到府|來|去)*)?|${ZH_CARE_TERM}(?:也|都)?(?:沒辦法|無法|不能|不會|不便|不方便|沒空|不在|不可行)`,
  "gu",
);

const EN_NEGATED_CAREGIVER_RE = new RegExp(
  `\\b(?:no\\s+one|nobody|none)\\s*(?:is\\s+|are\\s+|will\\s+be\\s+)?(?:available\\s+to|able\\s+to|can|could|will|would|to)?\\s*(?:watch|care\\s+for|look\\s+after|feed|help|pet[\\s-]?sit|board|take\\s+care\\s+of)?\\b|\\b(?:no\\s+need\\s+for|no|not|without|never|don'?t\\s+(?:have|need|use|hire|book)|do\\s+not\\s+(?:have|need|use|hire|book)|haven'?t\\s+(?:got|found|arranged|booked|hired)|cannot\\s+(?:find|afford|hire|book|arrange)|can'?t\\s+(?:find|afford|hire|book|arrange)|won'?t\\s+(?:hire|book|use|find|arrange)|will\\s+not\\s+(?:hire|book|use|find|arrange)|unable\\s+to\\s+(?:find|arrange|book|hire))\\s+(?:a\\s+|an\\s+|any\\s+|reliable\\s+|trusted\\s+|local\\s+|licensed\\s+)?${EN_CARE_TERM}(?:\\s*(?:or|and|nor|/)\\s*(?:a\\s+|an\\s+|any\\s+|reliable\\s+|trusted\\s+|local\\s+|licensed\\s+)?${EN_CARE_TERM})*(?:\\s+(?:can\\s+help|available|nearby|to\\s+(?:help|care|watch|feed|look\\s+after)|for\\s+boarding))?\\b|\\b${EN_CARE_TERM}\\s+(?:is|are|can'?t|cannot|won'?t|will\\s+not|aren'?t|isn'?t)?\\s*(?:not\\s+available|unavailable|unable\\s+to\\s+(?:help|care|watch)|cannot\\s+help|can'?t\\s+help|too\\s+busy|away)\\b`,
  "gi",
);

const TRAVEL_DELIMITER_RE =
  /([，,。；;\n!！？?]+|(?:因為|由於|但(?:是)?|不過|可是|然而|而是|改由|改請|改找|改預約|改為|所以|因此|只好)|\b(?:because|since|but|however|instead|so|though|although)\b)/iu;

const TRAVEL_REASON_CONNECTOR_RE = /^(?:因為|由於|because|since)$/iu;
const TRAVEL_CONTRAST_CONNECTOR_RE =
  /^(?:但(?:是)?|不過|可是|然而|而是|改由|改請|改找|改預約|改為|所以|因此|只好|but|however|instead|so|though|although)$/iu;

const ZH_SELF_SUBJECT_RE = /(?:我|我們|本人|飼主)(?:會|也|都|就|能|可以|親自)?$/u;
const ZH_PET_ALONE_PREFIX_RE = /(?:讓|把|放|留|丟)(?:牠|他|她|毛孩|寵物|貓|狗)(?:獨自)?$/u;

const ZH_UNATTENDED_RULES: readonly RegExp[] = [
  /(?:無|沒有|沒)(?:任何|其他|別的)?人(?:可以?|能|會|願意?|幫忙|協助|來|去)*(?:照顧|照護|代養|代顧|看顧|餵食|幫忙|協助|顧|管|在家)/u,
  /(?:無|沒有|沒)(?:任何|其他|別的)?人$/u,
  /(?:只(?:有|留|放|要|需|能)?(?:留|放)?|留在家.{0,6}(?:多放|只放|留)|在家.{0,4}(?:多放|只放)|多放)\s*(?:飼料|乾糧|貓糧|狗糧|罐頭)(?:.{0,4}(?:與|和|及|跟|、)\s*水)?/u,
  /放\s*(?:飼料|乾糧|貓糧|狗糧|罐頭).{0,4}(?:與|和|及|跟|、)\s*水\s*(?:就好|即可)/u,
  /(?:獨自)?留(?:牠|他|她|毛孩|寵物|貓|狗)?在家/u,
  /(?:放|丟)(?:牠|他|她|毛孩|寵物|貓|狗)(?:獨自)?在家/u,
  /(?:放|留|丟)(?:牠|他|她|毛孩|寵物|貓|狗)?(?:在家裡?|家裡)(?:獨自)?自己顧/u,
  /讓(?:牠|他|她|毛孩|寵物|貓|狗)(?:獨自)?自己(?:在家|顧|待著?)?/u,
  /(?:牠|他|她|毛孩|寵物|貓|狗)自己顧/u,
  /自己顧自己/u,
  /^自己顧(?:就好|即可)?$/u,
  /自己在家(?:就好|即可)?/u,
];

const EN_UNATTENDED_RULES: readonly RegExp[] = [
  /\b(?:no\s+one|nobody|not\s+anyone|isn'?t\s+anyone|don'?t\s+have\s+anyone|do\s+not\s+have\s+anyone|have\s+no\s+one)(?:\s+(?:at\s+all|else))?(?:\s+(?:is|are|will\s+be|at\s+home))?(?:\s+(?:available\s+to|able\s+to|can|could|will|would|to|who\s+can))?\s*(?:watch|care\s+for|look\s+after|feed|help|pet[\s-]?sit|board|take\s+care\s+of)\b/i,
  /\b(?:no\s+one|nobody)(?:\s+(?:at\s+all|else))?(?:\s+(?:is\s+)?(?:home|available))?$/i,
  /\b(?:leave|leaving|let)\s+(?:the\s+(?:pet|cat|dog)|it|them|him|her|my\s+(?:pet|cat|dog))\s+(?:(?:stay|be\s+left)\s+)?(?:home\s+)?alone\b/i,
  /\b(?:home\s+alone|unattended|fend\s+for\s+(?:itself|themselves)|take\s+care\s+of\s+(?:itself|themselves))\b/i,
  /\b(?:just|only)\s+(?:leave\s+)?(?:extra\s+)?(?:food|kibble)(?:\s+and\s+water)?\b/i,
  /\b(?:extra\s+)?(?:food|kibble)\s+and\s+water\s+only\b/i,
  /\bleave\s+(?:extra\s+)?(?:food|kibble)\s+and\s+water(?:\s+at\s+home)?\b/i,
];

const ZH_UNATTENDED_GUARD_RE =
  /(?:絕不會|決不會|不會只|絕不只|絕不|決不|不會|不能|不打算|不想|不要|並非|不是|不用|無需|不需要|不)\s*(?:[把讓](?:牠|他|她|毛孩|寵物|貓|狗)?(?:獨自)?)?$/u;

const EN_UNATTENDED_GUARD_RE =
  /\b(?:never|won'?t|will\s+not|don'?t|do\s+not|would\s+never|wouldn'?t|not|cannot|can'?t)(?:\s+(?:just|only|simply|to|ever))*\s*$/i;

const EN_HOME_ALONE_PREFIX_RE =
  /\b(?:leave|leaving|let)\s+(?:the\s+(?:pet|cat|dog)|it|them|him|her|my\s+(?:pet|cat|dog))(?:\s+(?:stay|be\s+left))?$/i;

function matchesUnguarded(
  clause: string,
  re: RegExp,
  guardRe: RegExp,
  skipMatch?: (before: string, matchText: string) => boolean,
): boolean {
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const globalRe = new RegExp(re.source, flags);
  let match: RegExpExecArray | null;
  while ((match = globalRe.exec(clause)) !== null) {
    const before = clause.slice(Math.max(0, match.index - 24), match.index).trimEnd();
    if (skipMatch?.(before, match[0])) continue;
    if (!guardRe.test(before)) return true;
  }
  return false;
}

type ClauseConnector = "none" | "contrast" | "reason";

function splitTravelClauses(
  raw: string,
): Array<{ text: string; connector: ClauseConnector }> {
  const parts = raw.split(TRAVEL_DELIMITER_RE);
  const clauses: Array<{ text: string; connector: ClauseConnector }> = [];
  let nextConnector: ClauseConnector = "none";

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]?.trim() ?? "";
    if (!part) continue;
    if (i % 2 === 1) {
      if (TRAVEL_REASON_CONNECTOR_RE.test(part)) nextConnector = "reason";
      else if (TRAVEL_CONTRAST_CONNECTOR_RE.test(part)) nextConnector = "contrast";
      else nextConnector = "none";
      continue;
    }
    clauses.push({ text: part, connector: nextConnector });
    nextConnector = "none";
  }

  return clauses;
}

function clauseIndicatesUnattended(clause: string): boolean {
  for (const re of ZH_UNATTENDED_RULES) {
    const skipMatch =
      re.source === "自己在家(?:就好|即可)?"
        ? (before: string) =>
            ZH_SELF_SUBJECT_RE.test(before) || ZH_PET_ALONE_PREFIX_RE.test(before)
        : re.source === "(?:獨自)?留(?:牠|他|她|毛孩|寵物|貓|狗)?在家"
          ? (before: string, matchText: string) =>
              matchText === "留在家" && ZH_SELF_SUBJECT_RE.test(before)
          : undefined;
    if (matchesUnguarded(clause, re, ZH_UNATTENDED_GUARD_RE, skipMatch)) {
      return true;
    }
  }
  for (const re of EN_UNATTENDED_RULES) {
    const skipMatch = re.source.includes("home\\s+alone")
      ? (before: string) => EN_HOME_ALONE_PREFIX_RE.test(before)
      : undefined;
    if (matchesUnguarded(clause, re, EN_UNATTENDED_GUARD_RE, skipMatch)) {
      return true;
    }
  }
  return false;
}

function clauseHasPositiveCaregiver(clause: string): boolean {
  const stripped = clause
    .replace(ZH_NEGATED_CAREGIVER_RE, " ")
    .replace(EN_NEGATED_CAREGIVER_RE, " ")
    .replace(ZH_CO_TRAVEL_RE, " ")
    .replace(EN_CO_TRAVEL_RE, " ");

  if (ZH_CARE_SERVICE_RE.test(stripped) || EN_CARE_SERVICE_RE.test(stripped)) {
    return true;
  }

  if (ZH_PERSON_RE.test(stripped) && ZH_CARE_ROLE_RE.test(stripped)) {
    return true;
  }
  if (EN_PERSON_RE.test(stripped) && EN_CARE_ROLE_RE.test(stripped)) {
    return true;
  }

  return false;
}

/**
 * Classifies travel care text into positive caregiver arrangements vs explicit
 * unattended/food-and-water-only statements while respecting zh-TW and en
 * negation, self-care, co-travel mentions, and explicit backup overrides.
 */
export function classifyTravelCarePlan(travel: string | undefined): {
  hasPositiveCaregiver: boolean;
  indicatesUnattended: boolean;
} {
  const raw = travel?.trim() ?? "";
  if (!raw) {
    return { hasPositiveCaregiver: false, indicatesUnattended: false };
  }

  const clauses = splitTravelClauses(raw);
  let lastPositiveIdx = -1;
  let lastNonReasonUnattendedIdx = -1;
  let hasAnyUnattended = false;

  for (let i = 0; i < clauses.length; i += 1) {
    const { text, connector } = clauses[i];
    const unattended = clauseIndicatesUnattended(text);
    const positive = clauseHasPositiveCaregiver(text);

    if (unattended) {
      hasAnyUnattended = true;
      if (connector !== "reason") {
        lastNonReasonUnattendedIdx = i;
      }
    }
    if (positive) {
      lastPositiveIdx = i;
    }
  }

  if (lastPositiveIdx >= 0 && lastPositiveIdx >= lastNonReasonUnattendedIdx) {
    return { hasPositiveCaregiver: true, indicatesUnattended: false };
  }
  if (hasAnyUnattended) {
    return { hasPositiveCaregiver: false, indicatesUnattended: true };
  }
  return { hasPositiveCaregiver: false, indicatesUnattended: false };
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
      "「突發醫療費用 2 萬元情境」勾選已備妥急用金／保險，但「緊急醫療預備金」仍為規劃中或負擔不足，請核對實際準備並更新對應欄位。",
      "You indicated NT$20,000 emergency care is covered, but Emergency reserve is still undecided or unaffordable. Check and update the relevant field.",
    );
  } else if (answers.reserve === "2" && answers.scenarioVet20k === "0") {
    push(
      "scenario_vet20k_reverse_conflict",
      "high",
      "「緊急醫療預備金」勾選已備妥，但「突發醫療費用 2 萬元情境」選為尚無把握支付。請核對可用額度、保險理賠範圍或自費差額，並更新對應欄位或補充說明。",
      "Emergency reserve is marked Prepared, yet the NT$20,000 vet bill scenario says not sure you can cover it. Verify available funds, insurance coverage, or out-of-pocket gap, and clarify in either field.",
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
      "「同住成員皆同意」勾選為是，但「家人反對情境」選擇只能另覓飼主，請核對家庭共識與備援分工欄位。",
      "Everyone at home agrees is checked, yet the family opposition scenario would result in rehoming. Review household consensus and backup plans.",
    );
  } else if (answers.family === "0" && answers.scenarioFamilyOppose === "2") {
    push(
      "scenario_family_reverse_conflict",
      "high",
      "「同住成員皆同意」勾選為否，但「家人反對情境」選為已取得全體共識。請核對「同住成員皆同意」與「家人反對情境」並補充說明。",
      "Everyone at home agrees is marked No, yet the family opposition scenario says full agreement is settled. Review both fields and clarify household consensus.",
    );
  }
  const travelClass = classifyTravelCarePlan(answers.travel);
  if (answers.scenarioLongAway === "0" && travelClass.hasPositiveCaregiver) {
    push(
      "scenario_long_away_conflict",
      "high",
      "「長時間離家情境」選擇留在家多放飼料與水，與「旅行照顧安排」填寫的代養計畫矛盾，請核對並更新對應欄位。",
      "Leaving the pet unattended conflicts with the caregiver plan written under Travel care plan. Review and update either field.",
    );
  } else if (
    answers.scenarioLongAway === "2" &&
    travelClass.indicatesUnattended &&
    !travelClass.hasPositiveCaregiver
  ) {
    push(
      "scenario_long_away_reverse_conflict",
      "high",
      "「長時間離家情境」選為已確認代養安排，但「旅行照顧安排」寫明無人照顧或只留飼料與水。請於「旅行照顧安排」或「長時間離家情境」補充一致的照顧計畫。",
      "The long-away scenario says a caregiver is confirmed, yet Travel care plan indicates no caregiver or food and water only. Clarify either field with a consistent plan.",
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
