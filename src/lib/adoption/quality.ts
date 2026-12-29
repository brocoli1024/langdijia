import {
  classifyTravelCarePlan,
  evaluateCrossContradictions,
} from "./scenarios";

export type CredibilityLevel = "high" | "medium" | "low";
export type CredibilityStatus = CredibilityLevel | "unavailable";

export type QualityDimension =
  | "completeness"
  | "consistency"
  | "specificity"
  | "reasonableness";

export interface QualityBreakdown {
  completeness: number;
  consistency: number;
  specificity: number;
  reasonableness: number;
}

export interface QualityDeduction {
  dimension: QualityDimension;
  points: number;
  reasonCode: QualityReasonCode;
}

export const QUALITY_MAXIMA: Readonly<QualityBreakdown> = {
  completeness: 25,
  consistency: 30,
  specificity: 20,
  reasonableness: 25,
};

export type QualityReasonCode =
  | "future_empty"
  | "future_vague"
  | "future_irrelevant"
  | "future_gibberish"
  | "future_stuffed"
  | "future_negated"
  | "travel_empty"
  | "travel_vague"
  | "travel_irrelevant"
  | "travel_gibberish"
  | "travel_stuffed"
  | "travel_negated"
  | "copied_answers"
  | "hours_exceed_24"
  | "hours_zero_single"
  | "housing_rental_conflict"
  | "housing_community_conflict"
  | "outdoor_safety_gap"
  | "budget_not_affordable"
  | "budget_reserve_unplanned"
  | "interview_repeated"
  | "interview_gibberish"
  | "interview_vague"
  | "interview_irrelevant"
  | "interview_negated"
  | "interview_stuffed"
  | "scenario_vet20k_conflict"
  | "scenario_vet20k_reverse_conflict"
  | "scenario_move_conflict"
  | "scenario_family_conflict"
  | "scenario_family_reverse_conflict"
  | "scenario_long_away_conflict"
  | "scenario_long_away_reverse_conflict"
  | "scenario_commitment_conflict"
  | "scenario_pet_conflict_risk"
  | "scenario_long_away_unattended"
  | "scenario_move_return_risk"
  | "scenario_vet20k_unprepared"
  | "scenario_senior_unwilling"
  | "scenario_behavior_giveup"
  | "scenario_family_oppose_rehome"
  | "data_unavailable";

export type FollowUpPromptCode =
  | "clarify_future_plan"
  | "clarify_travel_plan"
  | "clarify_distinct_plans"
  | "clarify_interview_answers"
  | "verify_daily_schedule"
  | "verify_housing_permission"
  | "verify_home_safety"
  | "discuss_care_budget"
  | "request_resubmission";

export type CareFieldKind = "future" | "travel";

export const INTERVIEW_ANSWER_KEYS = [
  "motivation",
  "behavior",
  "routine",
  "changes",
  "ill",
  "adjust",
  "cost",
  "backup",
] as const;

export type InterviewFieldKind = (typeof INTERVIEW_ANSWER_KEYS)[number];

export type InterviewIssueKind =
  | "gibberish"
  | "negated"
  | "vague"
  | "stuffed"
  | "irrelevant";

export interface InterviewTextEvaluation {
  valid: boolean;
  issue: InterviewIssueKind | null;
}

export interface TextEvaluation {
  valid: boolean;
  reason: QualityReasonCode | null;
}

export interface ResponseQualityAssessment {
  level: CredibilityStatus;
  qualityScore: number | null;
  qualityBreakdown: QualityBreakdown | null;
  deductions: QualityDeduction[];
  futureValid: boolean;
  travelValid: boolean;
  duplicated: boolean;
  reasons: QualityReasonCode[];
  prompts: FollowUpPromptCode[];
  hardFlags: string[];
  maxScore: number | null;
}

export const QUALITY_ANSWER_KEYS = [
  "future",
  "travel",
  "motivation",
  "behavior",
  "routine",
  "changes",
  "ill",
  "adjust",
  "cost",
  "backup",
  "home",
  "alone",
  "people",
  "housing",
  "rental",
  "permission",
  "community",
  "outdoor",
  "safe",
  "budget",
  "reserve",
  "budgetAffordable",
  "family",
  "pledge0",
  "pets",
  "petsHas",
  "petsCount",
  "scenarioVet20k",
  "scenarioMoveBan",
  "scenarioBehavior",
  "scenarioLongAway",
  "scenarioFamilyOppose",
  "scenarioPetConflict",
  "scenarioSeniorCare",
] as const;

const ALL_TEXT_ANSWER_KEYS = [
  "future",
  "travel",
  ...INTERVIEW_ANSWER_KEYS,
] as const;

export const UNAVAILABLE_QUALITY_ASSESSMENT: ResponseQualityAssessment = {
  level: "unavailable",
  qualityScore: null,
  qualityBreakdown: null,
  deductions: [],
  futureValid: false,
  travelValid: false,
  duplicated: false,
  reasons: ["data_unavailable"],
  prompts: ["request_resubmission"],
  hardFlags: [],
  maxScore: null,
};

const VAGUE_EXACT = new Set([
  "無",
  "沒有",
  "沒規劃",
  "無規劃",
  "暫無",
  "不知道",
  "不清楚",
  "再說",
  "再看看",
  "隨便",
  "都好",
  "都可以",
  "未定",
  "略",
  "測試",
  "會照顧",
  "好好照顧",
  "會好好照顧",
  "我會照顧",
  "我會好好照顧",
  "沒問題",
  "放心",
  "順其自然",
  "看情況",
  "到時候再說",
  "一樣",
  "如上",
  "同上",
  "交給我",
  "會安排",
  "會好好安排",
  "很少出國",
  "不出國",
  "不旅行",
  "ok",
  "okay",
  "yes",
  "no",
  "none",
  "na",
  "tbd",
  "idk",
  "test",
  "testing",
  "good",
  "fine",
  "nothing",
  "noplan",
  "asdf",
  "qwerty",
  "democareplan",
  "careplan",
  "willtakegoodcare",
  "takecareofit",
  "noproblem",
  "same",
  "sameasabove",
  "seeabove",
  "figureitout",
  "notapplicable",
  "rarelytravel",
]);

const KEYBOARD_MASH = [
  "qwerty",
  "asdf",
  "zxcv",
  "qazwsx",
  "hjkl",
  "uiop",
  "lkjh",
  "mnbv",
];

const VAGUE_PLACEHOLDER_RE =
  /\b(demo|placeholder|sample|dummy|lorem\s+ipsum|todo|tbd)\b/i;

const VAGUE_ZH_RE =
  /^(我)?(一定|應該|當然)?會(好好|用心|盡力)?(照顧|愛護|陪|養|安排)(牠|他|她|毛孩|寵物)?(的)?$/u;

const VAGUE_EN_RE =
  /^(i\s+)?(will|would|am\s+going\s+to|gonna)?\s*(just\s+)?(take\s+)?(good\s+)?care(\s+of\s+(it|them|him|her|the\s+pet))?$/i;

const NEGATION_ZH_RE =
  /(?:沒有|還沒|尚未|不打算|不想|無法|沒辦法|不需要|不用|懶得|不會)(?:特別)?(?:規劃|計畫|計劃|安排|準備|找人|請人|寄宿|送托|找保姆|找保母|留備案|存錢|提撥)|(?<!(?:絕不|決不|不)(?:會|打算|想|要)?(?:[把讓](?:牠|他|她|毛孩|寵物|貓|狗)?(?:獨自)?)?)(?:放著|放家裡|留在家裡?|讓牠自己|讓毛孩自己|(?<!(?:我|我們|本人)(?:會|也|都|就|來|能|可以|親自)?)自己顧|自己在家就好)|(?:不用管|不管牠?)|(?<!(?:不|絕不|不會|絕不會|決不|決不會|不打算|不想|不要|永不|從不)(?:隨意|輕易|隨便)?)(?:看狀況再送養|送回|退養)|(?:到時候再看|到時候再說)|(?:無備案|沒備案|沒有替代方案|沒有後援計畫)/u;

const NEGATION_ZH_CARE_RE =
  /(?:不會|不打算|不想|不要|不願意?|不準備|沒有要|沒打算|沒想|無法|沒辦法|不需要|不用|懶得|拒絕|從不|絕不|不)(?:特別|每天|每日|天天|定時|定期|固定|主動|親自|特地|花錢|幫(?:牠|他|她|毛孩|寵物|貓|狗)?|替(?:牠|他|她|毛孩|寵物|貓|狗)?|給(?:牠|他|她|毛孩|寵物|貓|狗)?|帶(?:牠|他|她|毛孩|寵物|貓|狗)?去?)*(?:餵食|餵飯|給飯|餵水|換水|給水|餵藥|散步|遛狗|溜狗|清砂|清貓砂|鏟砂|鏟屎|照顧|照護|看顧|陪伴|看獸醫|看醫生|看診|就醫|就診|健檢|打疫苗|打預防針|結紮|絕育|驅蟲|醫療|治療)/u;

const NEGATION_ZH_NO_HELPER_RE =
  /(?:沒有|沒|無)(?:人|家人|親友|朋友|保姆|保母|後援)(?:可以|能|會)?(?:幫忙|協助|照顧|代養|看顧)/u;

const PAID_BACKUP_RE =
  /(?:保姆|保母|寵物旅館|寵物住宿|寵物寄宿|安親|寄宿|到府(?:保姆|保母|照顧|照護|餵食|清砂|換水|看顧)|sitter|boarding|kennel|daycare|house[\s-]?sit)/i;

const NEGATION_EN_RE =
  /\b(?:(?:no|without|don'?t\s+have|do\s+not\s+have)\s+(?:a\s+|any\s+)?(?:care\s+plan|backup|care\s+arrangement|arrangement|arrangements|pet\s+sitter|boarding\s+plan|vet\s+fund|emergency\s+fund)|(?:haven'?t|have\s+not)\s+(?:planned|thought\s+about|arranged|decided)|(?:(?<!\b(?:won'?t|will\s+not|never|don'?t|do\s+not)\s+)leave\s+(?:it|them|him|her|the\s+pet)\s+alone|figure\s+it\s+out\s+later|play\s+it\s+by\s+ear|won'?t\s+(?:arrange|hire|book)|will\s+not\s+(?:arrange|hire|book)|not\s+planning\s+to\s+(?:save|arrange|hire|book)|not\s+sure\s+who\s+will\s+care))\b/i;

const NEGATION_EN_CARE_RE =
  /\b(?:will\s+not|won'?t|do\s+not|don'?t|does\s+not|doesn'?t|cannot|can'?t|would\s+not|wouldn'?t|not\s+going\s+to|not\s+planning\s+to|refuse\s+to|never)(?:\s+(?:really|always|ever|personally|regularly|daily|bother\s+to|try\s+to|want\s+to|plan\s+to))*\s+(?:feed|walk|water|clean\s+(?:the\s+)?litter|scoop\s+(?:the\s+)?litter|medicate|vaccinate|care\s+for|look\s+after|supervise|provide\s+(?:food|water|care|vet|medical)|pay\s+for\s+(?:vet|medical|food|care)|(?:take|bring)\s+(?:it|them|him|her|the\s+pet|my\s+(?:cat|dog|pet))\s+(?:to\s+(?:the\s+)?(?:vet|veterinarian|clinic|doctor|hospital)|for\s+(?:a\s+)?walks?)|(?:visit|go\s+to)\s+(?:the\s+)?(?:vet|veterinarian|clinic))\b/i;

const NEGATION_EN_NO_HELPER_RE =
  /\b(?:no\s+one|nobody)\s+(?:can|to|will)\s+(?:help|care|watch|feed|look\s+after)\b/i;

const TRAVEL_CARE_ARRANGEMENT_RE =
  /(?:照顧|照護|看顧|看照|代養|代顧|寄養|託付|委託|接手|輪流|分擔|後援|暫住|幫忙(?:顧|餵|遛|溜|清|換水|看)|協助(?:顧|餵|遛|溜|清|換水|看)|\b(?:care(?:\s+for)?|look(?:ing|s)?\s+after|watch(?:ing|es)?|babysit(?:ting|s)?|pet[\s-]?sit(?:ting|s)?|house[\s-]?sit(?:ting|s)?|drop[\s-]?ins?|check[\s-]?ins?|check\s+on|take\s+care\s+of|leave\s+(?:it|them|him|her|the\s+pet|my\s+(?:cat|dog|pet))\s+with|(?:the\s+pet|it|them|him|her|my\s+(?:cat|dog|pet))\s+(?:will\s+)?stay\s+with)\b)/iu;

interface SignalGroup {
  id: string;
  zh: string[];
  en: RegExp[];
  zhPatterns?: RegExp[];
}

const SIGNAL_GROUPS: SignalGroup[] = [
  {
    id: "action",
    zh: [
      "散步",
      "遛狗",
      "溜狗",
      "餵食",
      "餵飯",
      "換水",
      "給水",
      "清砂",
      "貓砂",
      "鏟屎",
      "清潔",
      "清理",
      "梳毛",
      "陪玩",
      "陪伴",
      "訓練",
      "互動",
      "餵藥",
      "刷牙",
      "洗澡",
      "日常作息",
      "作息",
      "看顧",
    ],
    en: [
      /\bwalks?\b/i,
      /\bwalking\b/i,
      /\bfeed(?:ing|s)?\b/i,
      /\blitter\b/i,
      /\bclean(?:ing)?\b/i,
      /\bgroom(?:ing)?\b/i,
      /\bplay(?:time|ing)?\b/i,
      /\bcompanionship\b/i,
      /\btrain(?:ing)?\b/i,
      /\bdaily\s+care\b/i,
      /\broutine\b/i,
      /\bmedication\b/i,
      /\bsupervis(?:e|ion)\b/i,
      /\bcheck[\s-]?ins?\b/i,
      /\bvisits?\b/i,
    ],
  },
  {
    id: "person",
    zh: [
      "家人",
      "父母",
      "爸媽",
      "爸爸",
      "媽媽",
      "伴侶",
      "配偶",
      "先生",
      "太太",
      "老公",
      "老婆",
      "男友",
      "女友",
      "室友",
      "親友",
      "親戚",
      "朋友",
      "友人",
      "鄰居",
      "同事",
      "姐姐",
      "姊姊",
      "哥哥",
      "弟弟",
      "妹妹",
      "手足",
      "阿姨",
      "叔叔",
      "伯伯",
      "姑姑",
      "舅舅",
      "阿公",
      "阿嬤",
      "爺爺",
      "奶奶",
      "公公",
      "婆婆",
      "岳父",
      "岳母",
    ],
    en: [
      /\bfamily\b/i,
      /\bparents?\b/i,
      /\bmom\b/i,
      /\bdad\b/i,
      /\bmother\b/i,
      /\bfather\b/i,
      /\bpartner\b/i,
      /\bspouse\b/i,
      /\bhusband\b/i,
      /\bwife\b/i,
      /\bboyfriend\b/i,
      /\bgirlfriend\b/i,
      /\broommate\b/i,
      /\bfriends?\b/i,
      /\brelatives?\b/i,
      /\bneighbou?rs?\b/i,
      /\bsisters?\b/i,
      /\bbrothers?\b/i,
      /\bsiblings?\b/i,
      /\baunts?\b/i,
      /\buncles?\b/i,
      /\bcousins?\b/i,
      /\bcolleagues?\b/i,
      /\bcoworkers?\b/i,
    ],
  },
  {
    id: "careService",
    zh: [
      "保姆",
      "保母",
      "寵物旅館",
      "寵物住宿",
      "寵物寄宿",
      "安親",
      "寄宿",
      "代養",
      "代顧",
      "寄養",
      "託育",
      "後援",
      "到府照顧",
      "到府照護",
      "到府餵食",
      "到府清砂",
      "到府換水",
      "到府看顧",
      "寵物友善",
    ],
    en: [
      /\b(?:pet[\s-]?)?sitter\b/i,
      /\bboarding\b/i,
      /\bkennel\b/i,
      /\bdaycare\b/i,
      /\bbackup\b/i,
      /\bin[\s-]?home\s+(?:pet\s+)?care\b/i,
      /\bhouse[\s-]?sit(?:ter|ting)?\b/i,
      /\bpet[\s-]?sit(?:ter|ting)?\b/i,
      /\bshare\s+(?:daily\s+)?care\b/i,
      /\btake\s+turns\b/i,
      /\bpet[\s-]?friendly\b/i,
      /\b(?:bring|take)\s+(?:the\s+pet|it|them|him|her|my\s+(?:cat|dog|pet))\s+(?:along|with)\b/i,
    ],
  },
  {
    id: "medical",
    zh: [
      "醫療",
      "獸醫",
      "看診",
      "就醫",
      "就診",
      "動物醫院",
      "獸醫院",
      "看醫生",
      "健檢",
      "疫苗",
      "預防針",
      "結紮",
      "絕育",
      "驅蟲",
      "基金",
      "預備金",
      "存款",
      "儲蓄",
      "存錢",
      "保險",
      "預算",
      "提撥",
      "專款",
      "急診",
      "醫藥費",
    ],
    zhPatterns: [
      /(?:每[月年週周]|定期|固定)?存\s*[\d,一二三四五六七八九十百千萬兩]+(?:塊|元|千|萬)?/u,
    ],
    en: [
      /\bvets?\b/i,
      /\bveterinar(?:y|ian)\b/i,
      /\bcheck[\s-]?ups?\b/i,
      /\bvaccin(?:e|es|ation)\b/i,
      /\bmedical\b/i,
      /\bemergenc(?:y|ies)\b/i,
      /\bfunds?\b/i,
      /\bsavings?\b/i,
      /\bbudget\b/i,
      /\binsurance\b/i,
      /\breserve\b/i,
      /\bclinic\b/i,
    ],
  },
  {
    id: "stability",
    zh: [
      "穩定",
      "搬家",
      "同住",
      "帶走",
      "帶著",
      "不棄養",
      "不會棄養",
      "終身",
      "租屋",
      "自有",
      "遠距",
      "居家工作",
      "居家辦公",
      "彈性工時",
      "工作",
      "退休",
      "長期",
      "住處",
    ],
    en: [
      /\bstabl(?:e|ility)\b/i,
      /\bmov(?:e|ing)\b/i,
      /\brelocat(?:e|ing|ion)\b/i,
      /\blease\b/i,
      /\bhomeowner\b/i,
      /\bremote\b/i,
      /\bwork\s+from\s+home\b/i,
      /\bwfh\b/i,
      /\bflexible\b/i,
      /\blong[\s-]?term\b/i,
      /\blifelong\b/i,
      /\bpermanent\b/i,
      /\bcareer\b/i,
      /\bschedule\b/i,
      /\bjob\b/i,
    ],
  },
];

const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CJK_PARTICLES_RE =
  /[的會與和並由請若時在有為可已也將每都把給讓到去於及或且但而]/u;

function countKeywordMatches(text: string): {
  totalDistinct: number;
  byGroup: Record<string, number>;
  maxSingleOccurrences: number;
} {
  const lower = text.toLowerCase();
  const byGroup: Record<string, number> = {};
  let totalDistinct = 0;
  let maxSingleOccurrences = 0;

  for (const group of SIGNAL_GROUPS) {
    let groupHits = 0;
    for (const kw of group.zh) {
      let idx = 0;
      let count = 0;
      while ((idx = text.indexOf(kw, idx)) !== -1) {
        count += 1;
        idx += kw.length;
      }
      if (count > 0) {
        groupHits += 1;
        totalDistinct += 1;
        if (count > maxSingleOccurrences) maxSingleOccurrences = count;
      }
    }
    for (const re of group.zhPatterns ?? []) {
      const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
      const globalRe = new RegExp(re.source, flags);
      const matches = text.match(globalRe);
      if (matches && matches.length > 0) {
        groupHits += 1;
        totalDistinct += 1;
        if (matches.length > maxSingleOccurrences) {
          maxSingleOccurrences = matches.length;
        }
      }
    }
    for (const re of group.en) {
      const globalRe = new RegExp(re.source, "gi");
      const matches = lower.match(globalRe);
      if (matches && matches.length > 0) {
        groupHits += 1;
        totalDistinct += 1;
        if (matches.length > maxSingleOccurrences) {
          maxSingleOccurrences = matches.length;
        }
      }
    }
    byGroup[group.id] = groupHits;
  }

  return { totalDistinct, byGroup, maxSingleOccurrences };
}

const CJK_KINSHIP_REDUPLICATION = new Set([
  "爸爸",
  "媽媽",
  "姐姐",
  "姊姊",
  "哥哥",
  "弟弟",
  "妹妹",
  "爺爺",
  "奶奶",
  "公公",
  "婆婆",
  "太太",
  "叔叔",
  "伯伯",
  "姑姑",
  "舅舅",
]);

function isGibberish(trimmed: string, lettersOnly: string): boolean {
  const normalized = lettersOnly.toLowerCase();
  if (/(.)\1{3,}/u.test(normalized)) return true;
  if (
    !CJK_KINSHIP_REDUPLICATION.has(normalized) &&
    /^(.{1,6})\1+$/u.test(normalized)
  ) {
    return true;
  }

  for (const mash of KEYBOARD_MASH) {
    if (normalized.includes(mash)) return true;
  }

  const hasCjk = CJK_RE.test(normalized);
  if (!hasCjk) {
    const asciiLetters = normalized.replace(/[^a-z]/g, "");
    if (asciiLetters.length >= 6) {
      const vowels = (asciiLetters.match(/[aeiouy]/g) ?? []).length;
      if (vowels / asciiLetters.length < 0.15) return true;
      if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(asciiLetters)) return true;
    }
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    if (
      tokens.length === 1 &&
      asciiLetters.length >= 12 &&
      countKeywordMatches(trimmed).totalDistinct === 0
    ) {
      return true;
    }
  }

  return false;
}

const EN_FUNCTION_WORD_RE =
  /^(?:a|an|the|to|for|with|and|or|in|on|at|of|by|will|would|can|is|are|am|have|has|my|our|we|i|if|when|during|while|that|this|from|as|be|so|but|who|they|them|it|into|over|under|each|every)$/i;

function isKeywordStuffing(
  trimmed: string,
  matches: ReturnType<typeof countKeywordMatches>,
): boolean {
  if (matches.maxSingleOccurrences >= 3) return true;

  const segments = trimmed
    .split(/[\s,，、;；/|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (segments.length >= 4) {
    const lowerSegments = segments.map((s) => s.toLowerCase());
    const uniqueCount = new Set(lowerSegments).size;
    if (uniqueCount / lowerSegments.length <= 0.55) return true;

    const counts = new Map<string, number>();
    for (const seg of lowerSegments) {
      if (seg.length >= 2) {
        const next = (counts.get(seg) ?? 0) + 1;
        if (next >= 3) return true;
        counts.set(seg, next);
      }
    }
  }

  if (segments.length >= 5) {
    const hasCjk = CJK_RE.test(trimmed);
    const avgLen =
      segments.reduce((acc, s) => acc + s.length, 0) / segments.length;
    const keywordSegments = segments.filter(
      (s) => countKeywordMatches(s).totalDistinct > 0,
    ).length;

    if (hasCjk && avgLen <= 3.5 && keywordSegments >= 4) return true;
    if (
      !hasCjk &&
      keywordSegments >= 5 &&
      keywordSegments / segments.length >= 0.8 &&
      !segments.some((s) => EN_FUNCTION_WORD_RE.test(s.replace(/[.!?]+$/, "")))
    ) {
      return true;
    }
  }

  const hasCjk = CJK_RE.test(trimmed);
  if (
    hasCjk &&
    matches.totalDistinct >= 5 &&
    trimmed.length <= 32 &&
    !CJK_PARTICLES_RE.test(trimmed)
  ) {
    return true;
  }

  return false;
}

function hasNegatedCare(trimmed: string, kind?: CareFieldKind): boolean {
  if (NEGATION_ZH_CARE_RE.test(trimmed)) return true;
  if (NEGATION_EN_CARE_RE.test(trimmed)) return true;
  if (kind === "travel") {
    const classified = classifyTravelCarePlan(trimmed);
    if (classified.indicatesUnattended) return true;
    if (classified.hasPositiveCaregiver) return false;
  }
  if (NEGATION_ZH_RE.test(trimmed)) return true;
  if (NEGATION_EN_RE.test(trimmed)) return true;
  if (
    (NEGATION_ZH_NO_HELPER_RE.test(trimmed) ||
      NEGATION_EN_NO_HELPER_RE.test(trimmed)) &&
    !PAID_BACKUP_RE.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function evaluateCareText(
  value: string | undefined,
  kind: CareFieldKind,
): TextEvaluation {
  const prefix = kind === "future" ? "future" : "travel";
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return { valid: false, reason: `${prefix}_empty` };
  }

  const lettersOnly = trimmed.replace(/[^\p{L}]/gu, "");
  if (!lettersOnly) {
    return { valid: false, reason: `${prefix}_gibberish` };
  }

  const normalized = lettersOnly.toLowerCase();
  if (isGibberish(trimmed, lettersOnly)) {
    return { valid: false, reason: `${prefix}_gibberish` };
  }

  if (hasNegatedCare(trimmed, kind)) {
    return { valid: false, reason: `${prefix}_negated` };
  }

  if (
    VAGUE_EXACT.has(normalized) ||
    VAGUE_PLACEHOLDER_RE.test(trimmed) ||
    VAGUE_ZH_RE.test(trimmed) ||
    VAGUE_EN_RE.test(trimmed)
  ) {
    return { valid: false, reason: `${prefix}_vague` };
  }

  const matches = countKeywordMatches(trimmed);
  if (isKeywordStuffing(trimmed, matches)) {
    return { valid: false, reason: `${prefix}_stuffed` };
  }

  if (kind === "future") {
    const nonPersonScore =
      matches.byGroup.careService +
      matches.byGroup.medical +
      matches.byGroup.stability +
      matches.byGroup.action;
    const concreteScore = nonPersonScore + Math.min(matches.byGroup.person, 1);
    if (nonPersonScore === 0) {
      const genericOnly = /(?:照顧|照護|規劃|計畫|計劃|\bcare\b|\bplan\b)/i.test(
        trimmed,
      );
      return {
        valid: false,
        reason: genericOnly ? "future_vague" : "future_irrelevant",
      };
    }
    if (concreteScore < 2) {
      return { valid: false, reason: "future_vague" };
    }
    return { valid: true, reason: null };
  }

  // kind === "travel"
  const hasConcreteTravelService = matches.byGroup.careService >= 1;
  const hasPersonWithCare =
    matches.byGroup.person >= 1 &&
    (matches.byGroup.action >= 1 || TRAVEL_CARE_ARRANGEMENT_RE.test(trimmed));

  if (hasConcreteTravelService || hasPersonWithCare) {
    return { valid: true, reason: null };
  }
  const hasTravelWord =
    /(?:出國|出差|旅遊|旅行|外宿|返鄉|過夜|外出|照顧|安排|\btravel\w*\b|\btrips?\b|\bvacation\b|\bholiday\b|\baway\b)/i.test(
      trimmed,
    );
  return {
    valid: false,
    reason: hasTravelWord ? "travel_vague" : "travel_irrelevant",
  };
}

const CHANGES_NONE_EXACT = new Set([
  "無",
  "沒有",
  "暫無",
  "無變動",
  "沒有變動",
  "暫無變動",
  "目前無",
  "目前沒有",
  "目前無變動",
  "目前沒有變動",
  "暫時沒有",
  "無計畫",
  "無計劃",
  "無規劃",
  "沒計畫",
  "沒計劃",
  "沒規劃",
  "沒有計畫",
  "沒有計劃",
  "沒有規劃",
  "不會變動",
  "不會有變動",
  "沒有什麼變動",
  "沒有重大變動",
  "穩定",
  "很穩定",
  "維持現狀",
  "no",
  "none",
  "na",
  "nothing",
  "nochange",
  "nochanges",
  "noneexpected",
  "notapplicable",
  "nomajorchanges",
  "noplans",
  "stable",
  "staythesame",
]);

const CHANGES_NO_MOVE_RE =
  /(?:(?:無|沒有|暫無|不會有?|不打算|沒打算|暫時沒|目前沒).{0,6}(?:變動|搬家|搬遷|出國|留學|換工作|離職|改變|異動|結婚|生子)|\b(?:no|not|none)\b.{0,20}\b(?:change|changes|move|moving|relocat\w*|major\s+plan)\b)/iu;

const ABANDON_OR_HARM_ZH_RE =
  /(?<!(?:不|絕不|不會|不要|絕不會|決不|決不會|不打算|不想|從不|永不|避免|拒絕)(?:隨意|輕易|隨便|會|用|採|以)?)(?:打罵|體罰|毆打|痛打|關籠懲罰|丟掉|棄養|退養|送回|看狀況再送養)/u;

const ABANDON_OR_HARM_EN_RE =
  /(?<!\b(?:never|no|not|don'?t|do\s+not|won'?t|will\s+not|without|avoid)\s+)(?:\b(?:hit|beat|strike|punish|abandon|dump)\s+(?:the\s+pet|it|them|him|her|the\s+(?:cat|dog))|\b(?:return|give\s+back)\s+(?:the\s+pet|it|them|him|her)\b)/i;

const ROUTINE_CARE_RE =
  /(?:放飯|給飯|加飼料|飼料|鮮食|罐頭|喝水|加水|倒水|鏟砂|砂盆|便盆|逗貓|陪牠|陪他|陪她|陪貓|陪狗|陪毛孩|毛孩|放風|運動|照顧|照護|照料|撫摸|抱抱|出門走走|\b(?:meals?|food|kibble|water\s+bowl|fresh\s+water|scoop(?:ing)?|brush(?:ing)?|exercise|interact(?:ion|ing)?|spend\s+time\s+with|pet\s+care|care\s+for|look\s+after|bond(?:ing)?|cuddle|toys?|cats?|dogs?|pets?|puppy|kitten)\b)/iu;

const COST_EXTRA_RE =
  /(?:送醫|治療|手術|住院|開刀|看病|用藥|費用|開銷|支出|花費|負擔|支付|信用卡|分期|備用金|定存|理財|緊急|突發|醫師|醫生|醫院|診所|親友支援|家人支援|支援|\b(?:hospital|doctor|surgery|treatment|urgent|immediate|credit\s+card|pay(?:ment|ing)?|cover|afford|expenses?|costs?|bills?|save|saving|account|installment|loan|financial|family\s+support)\b)/iu;

const BACKUP_EXTRA_RE =
  /(?:獸醫院|動物醫院|醫院住宿|旅館|住宿|託付|委託|照顧|照護|看顧|幫手|支援|協助|\b(?:vet\s+boarding|clinic\s+boarding|hotel|caregiver|helper|support|trusted\s+person|someone\s+trusted)\b)/iu;

const ILL_EXTRA_RE =
  /(?:請假|休假|居家|在家|輪流|照顧|照護|照料|看顧|陪伴|協助|幫忙|送醫|醫院|醫生|醫師|住院|治療|餵藥|吃藥|隔離|康復|生病|\b(?:take\s+leave|time\s+off|stay\s+home|take\s+turns|care|look\s+after|help|assist|hospital|doctor|nurse|medicine|medication|treat(?:ment)?|recover|sick|illness)\b)/iu;

const BEHAVIOR_EXTRA_RE =
  /(?:正向|引導|行為|訓練師|獎勵|鼓勵|耐心|教導|學習|糾正|溝通|原因|除臭|擦拭|尿布墊|尿墊|便盆|砂盆|調整|收好|保護|防護|圍欄|玩具|抓板|貓抓板|啃咬|精力|消耗|不打罵|不體罰|不處罰|不責罵|不棄養|檢查|健康|焦慮|壓力|諮詢|醫師|專家|環境|習慣|改善|修復|包覆|隔離|\b(?:positive|reinforce\w*|guide|redirect|behaviou?r|trainer|reward|patien(?:t|ce)|teach|reason|cause|odor|enzyme|pee\s+pad|tray|adjust|protect|pet[\s-]?proof|gate|toys?|scratch\w*|chew\w*|energy|exercise|gentle|calm|check|health|anxiety|stress|consult|specialist|habit|environment|accident|furniture|damage|urine|pee)\b)/iu;

const ADJUST_EXTRA_RE =
  /(?:適應|熟悉|空間|獨立|安靜|安全感|躲藏|窩|籠|慢慢|循序漸進|不強迫|不逼迫|耐心|溫柔|輕聲|信任|零食|食物|氣味|毛巾|玩具|觀察|固定|訪客|壓力|安撫|費洛蒙|隔離|緩衝|引導|鼓勵|放鬆|環境|磨合|建立|給予|尊重|\b(?:adjust\w*|acclimat\w*|adapt\w*|settle|space|room|quiet|safe|hid(?:e|ing)|bed|crate|slow\w*|gradual\w*|pace|patien(?:t|ce)|gentle|calm|trust|bond\w*|treats?|food|scent|toys?|observ\w*|consistent|stress|comfort|soothe|pheromone|separate|decompression|force|respect|environment|new\s+home)\b)/iu;

const CHANGES_EXTRA_RE =
  /(?:變動|搬遷|移居|結婚|婚後|懷孕|生子|育兒|小孩|換工作|轉職|升學|留學|出國|買房|購屋|置產|定居|現狀|生活|規劃|計畫|計劃|安排|照顧|照護|毛孩|寵物|不會棄養|一起|帶著|\b(?:changes?|marry|marriage|wedding|baby|child|children|kids|study|graduate|abroad|overseas|buy\s+a\s+house|home|house|apartment|life|plans?|pets?|cats?|dogs?|care|bring|together|stay|current|expected|expect)\b)/iu;

const MOTIVATION_EXTRA_RE =
  /(?:領養|認養|代替購買|毛孩|貓|狗|牠|他|她|寵物|溫馨|可愛|個性|性格|緣分|投緣|照顧|照護|終老|一輩子|溫暖|幸福|收容所|浪浪|流浪|幫忙|幫助|研究|準備|喜歡|愛|生活|空間|經驗|適合|契合|故事|介紹|親人|溫馴|活潑|安靜|給牠一個家|給一個家|家|\b(?:adopt\w*|rescue\w*|shelter|pets?|cats?|dogs?|kitten|puppy|animal|home|love|loving|care|life|forever|personality|temperament|gentle|friendly|active|calm|ready|prepared|research\w*|experience|bond|help|fit|match|lifestyle|want\s+to\s+give|sweet|cute)\b)/iu;

function hasInterviewRelevance(
  trimmed: string,
  field: InterviewFieldKind,
  matches: ReturnType<typeof countKeywordMatches>,
): boolean {
  switch (field) {
    case "routine":
      return (
        matches.byGroup.action >= 1 ||
        matches.byGroup.careService >= 1 ||
        ROUTINE_CARE_RE.test(trimmed)
      );
    case "cost":
      return matches.byGroup.medical >= 1 || COST_EXTRA_RE.test(trimmed);
    case "backup":
      return (
        matches.byGroup.person >= 1 ||
        matches.byGroup.careService >= 1 ||
        BACKUP_EXTRA_RE.test(trimmed)
      );
    case "ill":
      return (
        matches.byGroup.person >= 1 ||
        matches.byGroup.careService >= 1 ||
        matches.byGroup.medical >= 1 ||
        ILL_EXTRA_RE.test(trimmed)
      );
    case "behavior":
      return (
        matches.byGroup.action >= 1 ||
        matches.byGroup.medical >= 1 ||
        BEHAVIOR_EXTRA_RE.test(trimmed)
      );
    case "adjust":
      return matches.byGroup.action >= 1 || ADJUST_EXTRA_RE.test(trimmed);
    case "changes":
      return (
        matches.byGroup.stability >= 1 ||
        matches.byGroup.person >= 1 ||
        matches.byGroup.careService >= 1 ||
        CHANGES_EXTRA_RE.test(trimmed)
      );
    case "motivation":
      return (
        matches.byGroup.action >= 1 ||
        matches.byGroup.person >= 1 ||
        matches.byGroup.stability >= 1 ||
        MOTIVATION_EXTRA_RE.test(trimmed)
      );
  }
}

export function evaluateInterviewText(
  value: string | undefined,
  field: InterviewFieldKind,
): InterviewTextEvaluation {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return { valid: false, issue: "vague" };
  }

  const lettersOnly = trimmed.replace(/[^\p{L}]/gu, "");
  if (!lettersOnly) {
    return { valid: false, issue: "gibberish" };
  }

  const normalized = lettersOnly.toLowerCase();
  if (isGibberish(trimmed, lettersOnly)) {
    return { valid: false, issue: "gibberish" };
  }

  const hasHarmOrAbandon =
    ABANDON_OR_HARM_ZH_RE.test(trimmed) ||
    ABANDON_OR_HARM_EN_RE.test(trimmed) ||
    NEGATION_ZH_CARE_RE.test(trimmed) ||
    NEGATION_EN_CARE_RE.test(trimmed);

  if (field === "changes") {
    if (hasHarmOrAbandon) {
      return { valid: false, issue: "negated" };
    }
    if (CHANGES_NONE_EXACT.has(normalized) || CHANGES_NO_MOVE_RE.test(trimmed)) {
      return { valid: true, issue: null };
    }
  } else if (hasHarmOrAbandon || hasNegatedCare(trimmed)) {
    return { valid: false, issue: "negated" };
  }

  if (
    VAGUE_EXACT.has(normalized) ||
    VAGUE_PLACEHOLDER_RE.test(trimmed) ||
    VAGUE_ZH_RE.test(trimmed) ||
    VAGUE_EN_RE.test(trimmed)
  ) {
    return { valid: false, issue: "vague" };
  }

  const matches = countKeywordMatches(trimmed);
  if (isKeywordStuffing(trimmed, matches)) {
    return { valid: false, issue: "stuffed" };
  }

  if (!hasInterviewRelevance(trimmed, field, matches)) {
    return { valid: false, issue: "irrelevant" };
  }

  return { valid: true, issue: null };
}

export function isMeaningfulFuturePlan(value: string | undefined): boolean {
  return evaluateCareText(value, "future").valid;
}

export function isMeaningfulTravelPlan(value: string | undefined): boolean {
  return evaluateCareText(value, "travel").valid;
}

function normalizeForComparison(value: string | undefined): string {
  return (value ?? "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

function bigrams(s: string): Set<string> {
  const result = new Set<string>();
  for (let i = 0; i < s.length - 1; i += 1) {
    result.add(s.slice(i, i + 2));
  }
  return result;
}

function areNormalizedTextsSimilar(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (
    shorter.length >= 6 &&
    longer.includes(shorter) &&
    shorter.length / longer.length >= 0.8
  ) {
    return true;
  }
  if (shorter.length >= 8) {
    const setA = bigrams(a);
    const setB = bigrams(b);
    let intersection = 0;
    for (const gram of setA) {
      if (setB.has(gram)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    if (union > 0 && intersection / union >= 0.78) return true;
  }
  return false;
}

export function areCareAnswersDuplicated(
  future: string | undefined,
  travel: string | undefined,
): boolean {
  return areNormalizedTextsSimilar(
    normalizeForComparison(future),
    normalizeForComparison(travel),
  );
}

function maxRepeatedTextCluster(
  answers: Record<string, string | undefined>,
  keys: readonly string[],
): number {
  const normalizedValues: string[] = [];
  for (const key of keys) {
    const trimmed = answers[key]?.trim();
    if (!trimmed) continue;
    const norm = normalizeForComparison(trimmed);
    normalizedValues.push(norm || trimmed.replace(/\s+/g, "").toLowerCase());
  }
  let maxCluster = 0;
  for (let i = 0; i < normalizedValues.length; i += 1) {
    let count = 1;
    for (let j = 0; j < normalizedValues.length; j += 1) {
      if (i !== j && areNormalizedTextsSimilar(normalizedValues[i], normalizedValues[j])) {
        count += 1;
      }
    }
    if (count > maxCluster) maxCluster = count;
  }
  return maxCluster;
}

function pushUnique<T>(list: T[], item: T) {
  if (!list.includes(item)) list.push(item);
}

export function assessResponseQuality(
  answers: Record<string, string | undefined>,
): ResponseQualityAssessment {
  const reasons: QualityReasonCode[] = [];
  const prompts: FollowUpPromptCode[] = [];
  const hardFlags: string[] = [];

  const futureEval = evaluateCareText(answers.future, "future");
  const travelEval = evaluateCareText(answers.travel, "travel");
  const duplicated = areCareAnswersDuplicated(answers.future, answers.travel);

  if (!futureEval.valid && futureEval.reason) {
    pushUnique(reasons, futureEval.reason);
    pushUnique(prompts, "clarify_future_plan");
    pushUnique(hardFlags, "future");
  }
  if (!travelEval.valid && travelEval.reason) {
    pushUnique(reasons, travelEval.reason);
    pushUnique(prompts, "clarify_travel_plan");
    pushUnique(hardFlags, "travel");
  }
  if (duplicated) {
    pushUnique(reasons, "copied_answers");
    pushUnique(prompts, "clarify_distinct_plans");
    pushUnique(hardFlags, "copied");
  }

  let crossCheckCount = 0;

  // Cross-check 1: Home & alone hours
  const homeRaw = answers.home?.trim();
  const aloneRaw = answers.alone?.trim();
  const peopleRaw = answers.people?.trim();
  const home = homeRaw ? Number(homeRaw) : Number.NaN;
  const alone = aloneRaw ? Number(aloneRaw) : Number.NaN;
  const people = peopleRaw ? Number(peopleRaw) : Number.NaN;

  if (Number.isFinite(home) && Number.isFinite(alone)) {
    if (home + alone > 24) {
      pushUnique(reasons, "hours_exceed_24");
      pushUnique(prompts, "verify_daily_schedule");
      pushUnique(hardFlags, "schedule");
      crossCheckCount += 1;
    } else if (Number.isFinite(people) && people === 1 && home === 0 && alone === 0) {
      pushUnique(reasons, "hours_zero_single");
      pushUnique(prompts, "verify_daily_schedule");
      pushUnique(hardFlags, "schedule");
      crossCheckCount += 1;
    }
  }

  // Cross-check 2: Rental permission & home safety
  const housingAllowed = answers.housing === "1";
  const rental = answers.rental === "1";
  const permission = answers.permission === "1";
  if (housingAllowed && rental && !permission) {
    pushUnique(reasons, "housing_rental_conflict");
    pushUnique(prompts, "verify_housing_permission");
    pushUnique(hardFlags, "permission");
    crossCheckCount += 1;
  }
  if (housingAllowed && answers.community === "0") {
    pushUnique(reasons, "housing_community_conflict");
    pushUnique(prompts, "verify_housing_permission");
    pushUnique(hardFlags, "permission");
    crossCheckCount += 1;
  }
  if (answers.outdoor === "1" && answers.safe === "0") {
    pushUnique(reasons, "outdoor_safety_gap");
    pushUnique(prompts, "verify_home_safety");
    pushUnique(hardFlags, "safety_risk");
    crossCheckCount += 1;
  }

  // Cross-check 3: Budget, reserve, and optional affordability (never infer lying from low budget)
  if (answers.budgetAffordable === "0") {
    pushUnique(reasons, "budget_not_affordable");
    pushUnique(prompts, "discuss_care_budget");
    pushUnique(hardFlags, "affordability");
    crossCheckCount += 1;
  }
  if (answers.budget === "0" && answers.reserve === "0") {
    pushUnique(reasons, "budget_reserve_unplanned");
    pushUnique(prompts, "discuss_care_budget");
    pushUnique(hardFlags, "preparation_gap");
    crossCheckCount += 1;
  }

  // Interview answers quality check (only evaluate provided non-empty fields; never penalize missing legacy fields)
  const interviewIssues: {
    field: InterviewFieldKind;
    issue: InterviewIssueKind;
  }[] = [];
  for (const key of INTERVIEW_ANSWER_KEYS) {
    const raw = answers[key];
    if (raw === undefined || raw.trim() === "") continue;
    const evaluation = evaluateInterviewText(raw, key);
    if (!evaluation.valid && evaluation.issue) {
      interviewIssues.push({ field: key, issue: evaluation.issue });
    }
  }

  const repeatedCluster = maxRepeatedTextCluster(answers, ALL_TEXT_ANSWER_KEYS);
  const hasRepeatedInterview = repeatedCluster >= 3;
  const badInterviewCount = interviewIssues.length;
  const severeInterviewIssues = interviewIssues.filter(
    (item) => item.issue !== "irrelevant",
  );

  const issueToReason: Record<InterviewIssueKind, QualityReasonCode> = {
    gibberish: "interview_gibberish",
    negated: "interview_negated",
    vague: "interview_vague",
    stuffed: "interview_stuffed",
    irrelevant: "interview_irrelevant",
  };

  if (hasRepeatedInterview) {
    pushUnique(reasons, "interview_repeated");
    pushUnique(prompts, "clarify_interview_answers");
    pushUnique(hardFlags, "interview_repeated");
  }

  if (badInterviewCount >= 2) {
    for (const item of interviewIssues) {
      pushUnique(reasons, issueToReason[item.issue]);
    }
    pushUnique(prompts, "clarify_interview_answers");
    pushUnique(hardFlags, "interview_quality");
  } else if (badInterviewCount === 1 && severeInterviewIssues.length === 1) {
    pushUnique(reasons, issueToReason[severeInterviewIssues[0].issue]);
    pushUnique(prompts, "clarify_interview_answers");
    crossCheckCount += 1;
  }

  let qualityBreakdown: QualityBreakdown = {
    completeness: QUALITY_MAXIMA.completeness,
    consistency: QUALITY_MAXIMA.consistency,
    specificity: QUALITY_MAXIMA.specificity,
    reasonableness: QUALITY_MAXIMA.reasonableness,
  };
  const deductions: QualityDeduction[] = [];
  const deduct = (
    dimension: QualityDimension,
    points: number,
    reasonCode: QualityReasonCode,
  ) => {
    if (points <= 0) return;
    qualityBreakdown[dimension] = Math.max(
      0,
      qualityBreakdown[dimension] - points,
    );
    deductions.push({ dimension, points, reasonCode });
  };

  // Evaluate scenario cross-checks from shared helper (avoiding duplicates with core checks)
  const scenarioHints = evaluateCrossContradictions(answers);
  const scenarioRiskCodes = new Set<string>([
    "scenario_vet20k_conflict",
    "scenario_vet20k_reverse_conflict",
    "scenario_move_conflict",
    "scenario_family_conflict",
    "scenario_family_reverse_conflict",
    "scenario_long_away_conflict",
    "scenario_long_away_reverse_conflict",
    "scenario_commitment_conflict",
    "scenario_pet_conflict_risk",
  ]);
  for (const hint of scenarioHints) {
    if (!scenarioRiskCodes.has(hint.code)) continue;
    pushUnique(reasons, hint.code as QualityReasonCode);
    pushUnique(prompts, "clarify_interview_answers");
    pushUnique(hardFlags, hint.code);
    crossCheckCount += 1;
    if (hint.code === "scenario_pet_conflict_risk") {
      deduct("reasonableness", 10, "scenario_pet_conflict_risk");
    } else {
      deduct("consistency", 8, hint.code as QualityReasonCode);
    }
  }

  // Direct scenario risk deductions (when explicitly selected as high risk)
  if (answers.scenarioLongAway === "0") {
    pushUnique(reasons, "scenario_long_away_unattended");
    pushUnique(hardFlags, "scenario_long_away_unattended");
    deduct("reasonableness", 10, "scenario_long_away_unattended");
    crossCheckCount += 1;
  }
  if (answers.scenarioMoveBan === "0") {
    pushUnique(reasons, "scenario_move_return_risk");
    pushUnique(hardFlags, "scenario_move_return_risk");
    deduct("reasonableness", 8, "scenario_move_return_risk");
    crossCheckCount += 1;
  }
  if (answers.scenarioVet20k === "0") {
    pushUnique(reasons, "scenario_vet20k_unprepared");
    pushUnique(hardFlags, "scenario_vet20k_unprepared");
    deduct("reasonableness", 5, "scenario_vet20k_unprepared");
    crossCheckCount += 1;
  }
  if (answers.scenarioSeniorCare === "0") {
    pushUnique(reasons, "scenario_senior_unwilling");
    pushUnique(hardFlags, "scenario_senior_unwilling");
    deduct("reasonableness", 5, "scenario_senior_unwilling");
    crossCheckCount += 1;
  }
  if (answers.scenarioBehavior === "0") {
    pushUnique(reasons, "scenario_behavior_giveup");
    pushUnique(hardFlags, "scenario_behavior_giveup");
    deduct("reasonableness", 5, "scenario_behavior_giveup");
    crossCheckCount += 1;
  }
  if (answers.scenarioFamilyOppose === "0") {
    pushUnique(reasons, "scenario_family_oppose_rehome");
    pushUnique(hardFlags, "scenario_family_oppose_rehome");
    deduct("reasonableness", 5, "scenario_family_oppose_rehome");
    crossCheckCount += 1;
  }

  // Completeness deductions (max 25)
  if (!futureEval.valid && futureEval.reason === "future_empty") {
    deduct("completeness", 10, "future_empty");
  }
  if (!travelEval.valid && travelEval.reason === "travel_empty") {
    deduct("completeness", 10, "travel_empty");
  }
  if (answers.budget === "0" && answers.reserve === "0") {
    deduct("completeness", 5, "budget_reserve_unplanned");
  }

  // Consistency deductions (max 30)
  if (duplicated) {
    deduct("consistency", 12, "copied_answers");
  }
  if (hasRepeatedInterview) {
    deduct("consistency", 12, "interview_repeated");
  }
  if (reasons.includes("hours_exceed_24")) {
    deduct("consistency", 10, "hours_exceed_24");
  } else if (reasons.includes("hours_zero_single")) {
    deduct("consistency", 10, "hours_zero_single");
  }
  if (reasons.includes("housing_rental_conflict")) {
    deduct("consistency", 10, "housing_rental_conflict");
  }
  if (reasons.includes("housing_community_conflict")) {
    deduct("consistency", 10, "housing_community_conflict");
  }

  // Specificity deductions (max 20) — based on concrete signals, NOT raw char count
  if (
    !futureEval.valid &&
    futureEval.reason &&
    futureEval.reason !== "future_empty" &&
    futureEval.reason !== "future_negated"
  ) {
    deduct("specificity", 10, futureEval.reason);
  }
  if (
    !travelEval.valid &&
    travelEval.reason &&
    travelEval.reason !== "travel_empty" &&
    travelEval.reason !== "travel_negated"
  ) {
    deduct("specificity", 10, travelEval.reason);
  }
  const nonNegatedInterviewIssues = interviewIssues.filter(
    (item) => item.issue !== "negated",
  );
  if (nonNegatedInterviewIssues.length >= 2) {
    deduct("specificity", 10, issueToReason[nonNegatedInterviewIssues[0].issue]);
  } else if (
    nonNegatedInterviewIssues.length === 1 &&
    nonNegatedInterviewIssues[0].issue !== "irrelevant"
  ) {
    deduct("specificity", 5, issueToReason[nonNegatedInterviewIssues[0].issue]);
  }

  // Reasonableness deductions (max 25)
  if (!futureEval.valid && futureEval.reason === "future_negated") {
    deduct("reasonableness", 15, "future_negated");
  }
  if (!travelEval.valid && travelEval.reason === "travel_negated") {
    deduct("reasonableness", 15, "travel_negated");
  }
  if (interviewIssues.some((item) => item.issue === "negated")) {
    deduct("reasonableness", 15, "interview_negated");
  }
  if (reasons.includes("outdoor_safety_gap")) {
    deduct("reasonableness", 8, "outdoor_safety_gap");
  }
  if (reasons.includes("budget_not_affordable")) {
    deduct("reasonableness", 8, "budget_not_affordable");
  }

  qualityBreakdown = {
    completeness: Math.max(0, Math.min(QUALITY_MAXIMA.completeness, qualityBreakdown.completeness)),
    consistency: Math.max(0, Math.min(QUALITY_MAXIMA.consistency, qualityBreakdown.consistency)),
    specificity: Math.max(0, Math.min(QUALITY_MAXIMA.specificity, qualityBreakdown.specificity)),
    reasonableness: Math.max(0, Math.min(QUALITY_MAXIMA.reasonableness, qualityBreakdown.reasonableness)),
  };

  const hasInterviewLowIssue = hasRepeatedInterview || badInterviewCount >= 2;
  const hasTextIssue =
    !futureEval.valid ||
    !travelEval.valid ||
    duplicated ||
    hasInterviewLowIssue;

  const qualityScore =
    qualityBreakdown.completeness +
    qualityBreakdown.consistency +
    qualityBreakdown.specificity +
    qualityBreakdown.reasonableness;

  let level: CredibilityLevel;
  let maxScore: number | null = null;

  if (hasTextIssue || crossCheckCount >= 2) {
    level = "low";
    maxScore = 59;
  } else if (crossCheckCount === 1) {
    level = "medium";
    maxScore = null;
  } else {
    level = "high";
    maxScore = null;
  }

  return {
    level,
    qualityScore,
    qualityBreakdown,
    deductions,
    futureValid: futureEval.valid && !duplicated,
    travelValid: travelEval.valid && !duplicated,
    duplicated,
    reasons,
    prompts,
    hardFlags,
    maxScore,
  };
}

type Lang = "zh-TW" | "en";
type Pair = readonly [string, string];

const CREDIBILITY_LABELS: Record<CredibilityStatus, Pair> = {
  high: ["高（內容具體一致）", "High (specific and consistent)"],
  medium: ["中（建議人工確認）", "Medium (manual confirmation recommended)"],
  low: ["低（需優先核對與補件）", "Low (priority review & clarification needed)"],
  unavailable: ["無法評估", "Unable to assess"],
};

const CREDIBILITY_SHORT_LABELS: Record<CredibilityStatus, Pair> = {
  high: ["可信度：高", "Credibility: High"],
  medium: ["可信度：中", "Credibility: Medium"],
  low: ["可信度：低", "Credibility: Low"],
  unavailable: ["可信度：無法評估", "Credibility: Unavailable"],
};

const REASON_LABELS: Record<QualityReasonCode, Pair> = {
  future_empty: [
    "未填寫未來 3–5 年的長期照顧計畫。",
    "3–5 year care continuity plan is empty.",
  ],
  future_vague: [
    "未來 3–5 年照顧計畫過於空泛，缺少具體照護行動、後援或醫療準備。",
    "3–5 year care plan is too vague and lacks concrete care actions, backup, or medical preparation.",
  ],
  future_irrelevant: [
    "未來 3–5 年照顧計畫內容與寵物照護安排無關。",
    "3–5 year care plan appears unrelated to pet care arrangements.",
  ],
  future_gibberish: [
    "未來 3–5 年照顧計畫含重複字元或亂碼。",
    "3–5 year care plan contains repeated characters or gibberish.",
  ],
  future_stuffed: [
    "未來 3–5 年照顧計畫疑似堆疊關鍵字，缺少自然具體說明。",
    "3–5 year care plan appears to be keyword stuffing rather than a concrete plan.",
  ],
  future_negated: [
    "未來 3–5 年照顧計畫表達尚未規劃或無法提供照護安排。",
    "3–5 year care plan indicates no concrete care arrangement or backup is planned.",
  ],
  travel_empty: [
    "未填寫旅行或外出時的代養照顧安排。",
    "Travel care arrangement is empty.",
  ],
  travel_vague: [
    "旅行照顧安排過於空泛，未說明具體代養人選或合法寄宿方式。",
    "Travel care plan is too vague and does not specify a caregiver, sitter, or boarding option.",
  ],
  travel_irrelevant: [
    "旅行照顧安排內容與毛孩代養無關。",
    "Travel care plan appears unrelated to pet care arrangements.",
  ],
  travel_gibberish: [
    "旅行照顧安排含重複字元或亂碼。",
    "Travel care plan contains repeated characters or gibberish.",
  ],
  travel_stuffed: [
    "旅行照顧安排疑似堆疊關鍵字，缺少自然具體說明。",
    "Travel care plan appears to be keyword stuffing rather than a concrete plan.",
  ],
  travel_negated: [
    "旅行照顧安排表達無人代養或未規劃外出照護。",
    "Travel care plan indicates no backup caregiver or leaving the pet unattended.",
  ],
  copied_answers: [
    "未來長期照顧計畫與旅行照顧安排內容高度重複，疑似直接複製貼上。",
    "Long-term care plan and travel care plan are nearly identical or copied across fields.",
  ],
  hours_exceed_24: [
    "每天在家時數與最長連續獨處時數合計超過 24 小時。",
    "Daily hours at home and longest hours alone exceed 24 hours combined.",
  ],
  hours_zero_single: [
    "單人同住但填寫每天在家 0 小時且獨處 0 小時，時數填寫待核對。",
    "Single-person household reports 0 hours at home and 0 hours alone.",
  ],
  housing_rental_conflict: [
    "資格快篩勾選住處允許養寵，但租屋尚未取得房東同意。",
    "Eligibility states pets are allowed, but landlord permission for a rental is not confirmed.",
  ],
  housing_community_conflict: [
    "資格快篩勾選住處允許養寵，但社區規約不允許養寵。",
    "Eligibility states pets are allowed, but community rules do not permit pets.",
  ],
  outdoor_safety_gap: [
    "家中有陽台或庭院，但尚未備妥防墜網、圍籬或安全牽繩動線。",
    "Home has a balcony or yard, but safety screening, fencing, or secure leash routes are not in place.",
  ],
  budget_not_affordable: [
    "申請人勾選每月可支配收入尚不足以負擔照護預算，建議面談確認可行性。",
    "Applicant indicated monthly disposable income may not cover the care budget; discuss feasibility.",
  ],
  budget_reserve_unplanned: [
    "每月照護預算與緊急醫療預備金目前皆為規劃中。",
    "Both monthly care budget and emergency medical reserve are still undecided.",
  ],
  interview_repeated: [
    "至少 3 題領養問答填寫相同或高度重複的內容，疑似複製貼上。",
    "At least three adoption interview answers contain identical or heavily repeated text.",
  ],
  interview_gibberish: [
    "領養問答包含亂碼或無意義重複字元。",
    "Adoption interview answers contain gibberish or repeated meaningless characters.",
  ],
  interview_vague: [
    "領養問答過於敷衍或空泛，缺少具體照護說明。",
    "Adoption interview answers are vague or perfunctory without concrete care details.",
  ],
  interview_irrelevant: [
    "多題領養問答內容與該題寵物照護主題無關。",
    "Multiple adoption interview answers appear unrelated to the pet care questions asked.",
  ],
  interview_negated: [
    "領養問答內容表達不願照護、不願就醫或不當對待風險。",
    "Adoption interview answers indicate unwillingness to provide care, veterinary attention, or humane handling.",
  ],
  interview_stuffed: [
    "領養問答疑似堆疊關鍵字，缺少自然具體說明。",
    "Adoption interview answers appear to be keyword stuffing rather than concrete explanations.",
  ],
  scenario_vet20k_conflict: [
    "2 萬元醫療情境勾選已備妥急用金／保險，但緊急醫療預備金欄位仍為規劃中或負擔不足。",
    "NT$20,000 emergency vet scenario says covered, conflicting with undecided reserve or unaffordable budget.",
  ],
  scenario_vet20k_reverse_conflict: [
    "緊急醫療預備金勾選已備妥，但 2 萬元醫療情境選為尚無把握支付；請核對可用額度、保險理賠範圍或自費差額。",
    "Emergency reserve is marked Prepared, yet the NT$20,000 vet scenario says unsure; verify available funds, insurance coverage, or out-of-pocket gap.",
  ],
  scenario_move_conflict: [
    "搬家禁養情境選擇可能退回或另覓飼主，與長期穩定照護承諾存在差異。",
    "Move-ban scenario indicates returning/rehoming, conflicting with long-term care continuity.",
  ],
  scenario_family_conflict: [
    "家人反對情境選擇另覓飼主，但目前家庭共識欄位勾選皆同意。",
    "Family opposition scenario indicates rehoming, conflicting with household agreement.",
  ],
  scenario_family_reverse_conflict: [
    "同住成員皆同意勾選為否，但家人反對情境選為已取得全體共識；請核對家庭共識與分工。",
    "Everyone at home agrees is marked No, yet the family opposition scenario says full agreement is settled; verify household consensus.",
  ],
  scenario_long_away_conflict: [
    "長時間離家情境選擇留在家多放飼料水，與旅行照顧欄位填寫的代養安排矛盾。",
    "Long-away scenario leaves the pet unattended, conflicting with travel caregiver plans.",
  ],
  scenario_long_away_reverse_conflict: [
    "長時間離家情境選為已確認代養安排，但旅行照顧欄位寫明無人照顧或只留飼料與水。",
    "Long-away scenario says a caregiver is confirmed, yet travel care plan indicates unattended or food and water only.",
  ],
  scenario_commitment_conflict: [
    "行為問題或高齡照護情境表達可能放棄，與終身照顧承諾勾選矛盾。",
    "Behavior or senior care scenario conflicts with the lifelong care commitment pledge.",
  ],
  scenario_pet_conflict_risk: [
    "家中有現有寵物，但衝突處置選擇直接混養並在失敗時分開送養，風險偏高。",
    "With existing pets at home, mixing directly and rehoming on conflict poses high safety risk.",
  ],
  scenario_long_away_unattended: [
    "長時間離家超過 2 天計畫只留飼料與水，缺少照護與安全確認。",
    "Plans to leave the pet with extra food and water for trips over 2 days without a caregiver.",
  ],
  scenario_move_return_risk: [
    "未來搬家若禁養寵物可能退回或另覓飼主，建議討論穩定住居計畫。",
    "May return or rehome the pet if future housing bans pets.",
  ],
  scenario_vet20k_unprepared: [
    "突發醫療費用 2 萬元尚無把握支付，建議面談確認醫療預備方式。",
    "Not sure how to cover an unexpected NT$20,000 vet bill yet.",
  ],
  scenario_senior_unwilling: [
    "毛孩高齡或長期用藥照護可能難以負荷，建議面談討論長期準備。",
    "Concerned about handling long-term senior or medication care.",
  ],
  scenario_behavior_giveup: [
    "面臨分離焦慮、亂尿或吠叫等行為問題時可能考慮放棄。",
    "May consider giving up when facing separation anxiety, accidents, or barking.",
  ],
  scenario_family_oppose_rehome: [
    "若家人日後反對飼養，預計另覓飼主。",
    "Would rehome the pet if a household member later objects.",
  ],
  data_unavailable: [
    "無法讀取加密申請內容，無法進行完整回答品質與交叉檢核。",
    "Readable application answers are unavailable for full response quality and cross-check evaluation.",
  ],
};

const PROMPT_LABELS: Record<FollowUpPromptCode, Pair> = {
  clarify_future_plan: [
    "請申請人補充未來 3–5 年的居住穩定度、日常照護分工、醫療預備金與緊急後援人選。",
    "Ask the applicant to detail housing stability, daily care routines, medical savings, and emergency backup over the next 3–5 years.",
  ],
  clarify_travel_plan: [
    "請申請人補充出差或旅遊時的具體代養方式（同住親友、到府保姆或合法寵物旅館）。",
    "Ask the applicant to specify who will care for the pet during travel (household/family, in-home sitter, or licensed boarding).",
  ],
  clarify_distinct_plans: [
    "請申請人分別說明長期生活規劃與短期旅行代養安排，避免兩欄共用同一段文字。",
    "Ask the applicant to provide distinct details for long-term care continuity and short-term travel backup.",
  ],
  clarify_interview_answers: [
    "請申請人針對領養問答各題（日常照護、行為處理、突發醫療與緊急後援等）分別補充具體作法，避免重複貼上或敷衍填寫。",
    "Ask the applicant to provide specific, distinct answers for each adoption interview question (daily care, behavior handling, unexpected medical care, and backup support).",
  ],
  verify_daily_schedule: [
    "請核對申請人平日作息、每天在家陪伴時數與毛孩最長獨處時數。",
    "Verify the applicant’s daily routine, hours at home, and longest continuous hours the pet would be alone.",
  ],
  verify_housing_permission: [
    "請申請人補附房東同意書或社區規約允許養寵證明。",
    "Request written landlord permission or confirmation that community rules permit pets.",
  ],
  verify_home_safety: [
    "請於家訪或補件時確認陽台、門窗防墜網、圍籬與外出牽繩防護措施。",
    "Request photos or verify balcony/window guards, fencing, and secure leash routes before placement.",
  ],
  discuss_care_budget: [
    "請於面談時與申請人討論每月基本照護開銷與突發醫療費用的因應方式（不需蒐集所得證明）。",
    "Discuss monthly care expenses and emergency veterinary contingency plans in an interview (no income proof required).",
  ],
  request_resubmission: [
    "此舊案缺少可讀取的完整作答資料，建議先與申請人聯繫確認或請其補充說明，勿直接核准。",
    "Complete readable answers are unavailable for this record; contact the applicant for clarification before making a decision.",
  ],
};

export function credibilityLabel(status: CredibilityStatus, lang: Lang): string {
  return CREDIBILITY_LABELS[status][lang === "en" ? 1 : 0];
}

export function credibilityShortLabel(
  status: CredibilityStatus,
  lang: Lang,
): string {
  return CREDIBILITY_SHORT_LABELS[status][lang === "en" ? 1 : 0];
}

export function qualityReasonText(code: QualityReasonCode, lang: Lang): string {
  return REASON_LABELS[code][lang === "en" ? 1 : 0];
}

export function followUpPromptText(code: FollowUpPromptCode, lang: Lang): string {
  return PROMPT_LABELS[code][lang === "en" ? 1 : 0];
}

export function credibilityDisclaimer(lang: Lang): string {
  return lang === "en"
    ? "Response credibility checks specificity and cross-field consistency by rule only. It is not a truthfulness judgment; human shelter staff make all adoption decisions."
    : "回答可信度僅依規則檢核填寫具體度與欄位一致性，並非對申請人真偽或誠信之認定；最終領養結果一律由審核人員綜合決定。";
}

export function credibilityShortDisclaimer(lang: Lang): string {
  return lang === "en"
    ? "Scores and credibility levels assist review only—they are not truth judgments; staff make all decisions."
    : "分數與回答可信度僅供輔助檢視，非真偽認定，最終審核結果由人員決定。";
}
