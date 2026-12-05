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
];
export function matchText(text: string, en: boolean) {
  const pair = pairs.find(([zh, eng]) => text === zh || text === eng);
  return pair ? pair[en ? 1 : 0] : text;
}
