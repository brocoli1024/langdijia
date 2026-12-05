import { matchText } from "./copy";
import type { Answers, Lang } from "../../features/forms/fields";
export interface Candidate {
  id: string;
  species: string;
  size: string;
  breed: string;
  coatColors: string;
  energy: number;
  independence: number;
  noise: number;
  friendliness: number;
  grooming: number;
  trainability: number;
  specialNeeds: boolean;
  status: string;
}
export function rankPets(
  answers: Answers,
  pets: Candidate[],
  weights: Record<string, number> = {},
  lang: Lang = "zh-TW",
) {
  const t = (text: string) => matchText(text, lang === "en");
  const value = (key: string, neutral: number) =>
    answers[key] === undefined || answers[key] === ""
      ? neutral
      : Number(answers[key]);
  return pets
    .filter((p) => p.status === "AVAILABLE")
    .map((p) => {
      let score = 100;
      const reasons: string[] = [];
      const cautions: string[] = [];
      const assess = (penalty: number, match: string, caution: string) => {
        score -= penalty;
        if (penalty >= 3) cautions.push(caution);
        else reasons.push(match);
      };
      const time = value("hours", 1);
      const play = value("play", 1);
      const area = value("area", 1);
      assess(
        Math.max(0, 4 - time * 1.5 - p.independence) * 6,
        t("陪伴需求與作息接近"),
        t("需要安排更多陪伴"),
      );
      assess(
        Math.max(0, p.energy - 1.5 - play * 1.5) * 7,
        t("活動量相近"),
        t("需安排更多散步與遊戲"),
      );
      assess(
        p.size === "L" && area === 0 ? 15 : 0,
        t("居住空間相合"),
        t("空間較小，需規劃動線"),
      );
      const highShed = p.grooming >= 4;
      const allergy = value("allergy", 0);
      const hard =
        (highShed && allergy === 2) ||
        (time === 0 && area === 0 && p.size === "L" && p.energy >= 4);
      assess(
        highShed
          ? (allergy === 2 ? 45 : allergy === 1 ? 15 : 0) +
              Math.max(0, 2 - value("groom", 1)) * 3 +
              Math.max(0, 2 - value("shed", 2)) * 2 +
              (value("money", 1) === 0 ? 2 : 0)
          : 0,
        t("日常整理負擔相合"),
        allergy ? t("過敏與毛髮照護需要先討論") : t("需要較頻繁的梳理"),
      );
      assess(
        Math.max(0, p.noise - 1 - value("noise", 2)) * 3,
        t("聲量與生活偏好相合"),
        t("可能較常發出聲音"),
      );
      assess(
        (value("experience", 0) === 0
          ? Math.max(0, 3 - p.trainability) * 3
          : 0) + (p.specialNeeds && !value("skill2", 0) ? 4 : 0),
        t("照護技能與需求相合"),
        t("請先與收容所討論照護支持"),
      );
      assess(
        (value("kids", 0) || value("other", 0)) && p.friendliness < 4 ? 9 : 0,
        t("家庭互動需求相近"),
        t("建議安排家庭互動評估"),
      );
      if (value("independent", 0) === 1)
        score -= Math.max(0, 4 - p.independence);
      if (value("appearance", 1)) {
        const colors: string[] = JSON.parse(p.coatColors);
        const preference =
          (weights["品種=" + p.breed] || 0) +
          Math.max(0, ...colors.map((color) => weights["毛色=" + color] || 0));
        score += Math.min(3, Math.max(0, preference));
      }
      return {
        petId: p.id,
        fitScore: Math.max(0, Math.min(hard ? 45 : 100, Math.round(score))),
        hard,
        reasons: reasons.slice(0, 3),
        cautions: cautions.slice(0, 3),
        firstWeekTips: [t("先準備固定休息處，依照毛孩的步調認識新家。")],
      };
    })
    .sort((a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId));
}
