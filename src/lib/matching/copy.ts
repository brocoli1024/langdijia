// Saved results may have been generated in either locale. Preserve custom explanations and scores.
const pairs = [
  [
    "依照你能提供的空間、時間與照護條件進行配對。",
    "Matches reflect the care needs you can meet.",
  ],
  ["陪伴需求與作息接近", "Companionship fits your schedule"],
  ["需要安排更多陪伴", "Plan more companionship"],
  ["活動量相近", "Activity levels align"],
  ["需安排更多散步與遊戲", "Allow extra walks and play"],
  ["居住空間相合", "Fits your space"],
  ["空間較小，需規劃動線", "Plan room for movement"],
  ["日常整理負擔相合", "Grooming routine fits"],
  ["過敏與毛髮照護需要先討論", "Discuss allergies and coat care first"],
  ["需要較頻繁的梳理", "Plan more frequent grooming"],
  ["聲量與生活偏好相合", "Noise level fits"],
  ["可能較常發出聲音", "May be vocal"],
  ["照護技能與需求相合", "Care skills align"],
  ["請先與收容所討論照護支持", "Discuss care support with the shelter"],
  ["家庭互動需求相近", "Household fit aligns"],
  ["建議安排家庭互動評估", "Arrange a supervised introduction"],
  [
    "先準備固定休息處，依照毛孩的步調認識新家。",
    "Prepare a quiet resting place and let your companion explore at their own pace.",
  ],
  [
    "可先預約第一次健檢並準備日常照護紀錄。",
    "Book a first vet check-up and start a simple daily care log.",
  ],
  [
    "每天安排固定散步或互動遊戲，協助消耗體力。",
    "Schedule daily walks or structured play to release energy calmly.",
  ],
  [
    "若須獨處，可先分階段練習並備妥安全啃咬或藏食玩具。",
    "Practice short alone-time sessions and leave safe enrichment toys.",
  ],
  [
    "建議從短時間、低壓力的梳理互動開始，減少掉毛壓力。",
    "Start with short, gentle brushing sessions to build comfort and manage shedding.",
  ],
  [
    "建議安排受監督的家庭認識時間，並保留毛孩不受打擾的角落。",
    "Plan supervised family introductions and protect a quiet retreat zone.",
  ],
  [
    "見面時先向收容所確認特殊照護流程、飲食與追蹤頻率。",
    "Confirm special-care routines, diet, and check-in timing with the shelter before bringing them home.",
  ],
  [
    "具備定期健檢意願，能協助追蹤照護需求",
    "Willingness for regular vet check-ups supports ongoing care",
  ],
  [
    "整體條件差距較大，建議先與收容所討論相處細節",
    "Overall conditions differ noticeably; discuss fit details with the shelter first",
  ],
  [
    "先在安靜角落設置貓砂盆與固定休息處，讓貓咪依步調熟悉環境並確認門窗防墜。",
    "Set up a quiet resting spot and litter box first, keep windows secured, and let the cat explore at its own pace.",
  ],
  [
    "先建立固定休息處與如廁時段，前幾天以低刺激的短程牽繩散步熟悉環境。",
    "Establish a resting spot and potty schedule, starting with calm, short leash walks.",
  ],
  [
    "每天安排短時間逗貓棒互動或垂直活動，協助消耗體力。",
    "Schedule short wand-play sessions or vertical enrichment daily to release energy.",
  ],
  [
    "每天安排固定散步或嗅聞遊戲，協助穩定消耗體力。",
    "Schedule daily walks or sniff games to release energy calmly.",
  ],
  [
    "留意進食前或獨處時的叫聲時機，以固定作息與安靜陪伴建立安全感。",
    "Note when vocalizing occurs (feeding or alone time) and use predictable routines to build calm.",
  ],
  [
    "觀察門鈴或窗外聲響是否引起吠叫，適度減少刺激並獎勵平靜表現。",
    "Watch for doorbell or window triggers, reduce stimulation, and reward calm behavior.",
  ],
  [
    "建議從短時間、低壓力的梳理互動開始，逐步建立日常毛髮整理習慣。",
    "Start with short, gentle brushing sessions to build comfort with regular coat care.",
  ],
];
export function matchText(text: string, en: boolean) {
  const pair = pairs.find(([zh, eng]) => text === zh || text === eng);
  return pair ? pair[en ? 1 : 0] : text;
}
