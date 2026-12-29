import { tr, type Lang, type Pair } from "../forms/fields";
const labels: Record<string, Pair> = {
  DRAFT: ["草稿", "Draft"],
  SUBMITTED: ["已送件", "Submitted"],
  IN_REVIEW: ["審核中", "In review"],
  NEED_INFO: ["請補件", "Information requested"],
  HOME_VISIT: ["家訪安排", "Home visit"],
  APPROVED: ["已核准", "Approved"],
  REJECTED: ["已婉拒", "Declined"],
  WITHDRAWN: ["已撤回", "Withdrawn"],
  HANDOFF: ["已完成交接", "Handoff completed"],
  age: ["年齡資格", "Age eligibility"],
  permission: ["居住許可", "Housing permission"],
  family: ["家庭共識", "Household agreement"],
  commitments: ["福祉承諾", "Care commitments"],
  history: ["過往棄養", "Previous abandonment"],
  allergy: ["重度過敏", "Severe allergy"],
  future: ["未來照顧計畫過於簡略", "Care continuity plan lacks detail"],
  travel: ["旅行照顧安排過於簡略或不具體", "Travel care plan lacks concrete detail"],
  copied: [
    "長期照顧計畫與旅行安排內容重複",
    "Care continuity and travel plans are duplicated",
  ],
  interview_repeated: [
    "多題領養問答內容重複",
    "Repeated answers across multiple interview questions",
  ],
  interview_quality: [
    "多題領養問答敷衍、無關或含亂碼",
    "Multiple interview answers are vague, irrelevant, or gibberish",
  ],
  schedule: ["在家與獨處時數矛盾", "Contradictory home and alone hours"],
  safety_risk: [
    "陽台或庭院缺少安全防護",
    "Balcony or yard lacks safety measures",
  ],
  affordability: [
    "可支配收入負擔能力待確認",
    "Care budget affordability needs review",
  ],
  preparation_gap: [
    "照護預算與緊急預備金皆未規劃",
    "Both care budget and emergency reserve are unplanned",
  ],
  alone: ["長時間獨處", "Long hours alone"],
  safety: ["居家安全", "Home safety"],
  children: [
    "幼兒與高活力大型毛孩",
    "Small children and high-energy large pet",
  ],
  experience: ["特殊照護經驗", "Special-care experience"],
  environment: ["環境適配", "Environment"],
  economy: ["經濟準備", "Economy"],
  companionship: ["時間陪伴", "Companionship"],
  knowledge: ["照護知識與安全", "Knowledge & safety"],
  commitment: ["家庭與福祉承諾", "Commitment"],
  contingency: ["應變與長期規劃", "Contingency"],
  completeness: ["完整度", "Completeness"],
  consistency: ["一致性", "Consistency"],
  specificity: ["具體度", "Specificity"],
  reasonableness: ["合理性", "Reasonableness"],
  scenario_vet20k_conflict: [
    "2 萬元醫療情境與預備金欄位矛盾",
    "NT$20,000 vet scenario conflicts with reserve field",
  ],
  scenario_vet20k_reverse_conflict: [
    "緊急醫療預備金已備妥與 2 萬元情境無把握矛盾",
    "Prepared emergency reserve conflicts with unsure NT$20,000 vet scenario",
  ],
  scenario_move_conflict: [
    "搬家禁養情境與長期照顧承諾矛盾",
    "Move-ban scenario conflicts with care continuity",
  ],
  scenario_family_conflict: [
    "家人反對情境與目前家庭共識矛盾",
    "Family opposition scenario conflicts with household agreement",
  ],
  scenario_family_reverse_conflict: [
    "同住成員未同意與家人反對情境全體共識矛盾",
    "Household disagreement conflicts with full-agreement family scenario",
  ],
  scenario_long_away_conflict: [
    "長時間離家情境與旅行照顧計畫矛盾",
    "Long-away scenario conflicts with travel care plan",
  ],
  scenario_long_away_reverse_conflict: [
    "長時間離家已確認代養與旅行欄位無人照顧矛盾",
    "Confirmed long-away caregiver conflicts with unattended travel plan",
  ],
  scenario_commitment_conflict: [
    "行為／高齡情境與終身照顧承諾矛盾",
    "Behavior/senior scenario conflicts with lifelong care pledge",
  ],
  scenario_pet_conflict_risk: [
    "現有寵物衝突處置具高度風險",
    "High risk in existing-pet conflict handling",
  ],
  scenario_long_away_unattended: [
    "長時間離家計畫留毛孩獨處",
    "Plans to leave pet unattended during long trips",
  ],
  scenario_move_return_risk: [
    "搬家禁養可能退回或另覓飼主",
    "May return or rehome pet if moving bans pets",
  ],
  scenario_vet20k_unprepared: [
    "突發 2 萬元醫療費用尚無把握支付",
    "Unsure how to cover NT$20,000 emergency vet bill",
  ],
  scenario_senior_unwilling: [
    "高齡長期照護意願或負荷能力待確認",
    "Senior long-term care readiness needs review",
  ],
  scenario_behavior_giveup: [
    "行為問題處置可能放棄",
    "May give up when facing behavioral issues",
  ],
  scenario_family_oppose_rehome: [
    "家人反對可能另覓飼主",
    "Would rehome if family objects later",
  ],
  welfare: ["福祉承諾", "Welfare"],
  continuity: ["飼養經驗與回報意願", "Experience & updates"],
  preparation: ["經濟準備", "Preparation"],
  ENVIRONMENT: ["環境因素", "Environment"],
  CARE: ["照護需求", "Care needs"],
  OTHER: ["其他", "Other"],
};
export const label = (k: string, l: Lang) => (labels[k] ? tr(labels[k], l) : k);
