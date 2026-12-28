import { matchText } from "./copy";
import type { Answers, Lang } from "../../features/forms/fields";
import { lifestyleGroups } from "../../features/forms/lifestyle";

const lifestyleOptionByKey = new Map(
  lifestyleGroups
    .flatMap((g) => g.fields)
    .filter((f) => f.values)
    .map((f) => [f.key, f.values!] as const),
);

const lifestyleOptionText = (
  key: string,
  index: number,
  fallbackIndex: number,
  en: boolean,
) => {
  const options = lifestyleOptionByKey.get(key);
  if (!options || options.length === 0) return "";
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : fallbackIndex;
  const clamped = Math.max(0, Math.min(options.length - 1, safeIndex));
  return options[clamped][en ? 1 : 0];
};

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

export const MATCH_WEIGHTS = {
  companionship: 22,
  activity: 20,
  space: 14,
  grooming: 14,
  noise: 12,
  careTraining: 10,
  household: 8,
} as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface ScoredNote {
  fit: number;
  text: string;
}

const REQUIRED_CONFIDENCE_KEYS = [
  "hours",
  "play",
  "area",
  "experience",
  "allergy",
] as const;

const OPTIONAL_SELECT_KEYS = [
  "work",
  "trips",
  "sleep",
  "exercise",
  "out",
  "type",
  "lift",
  "yard",
  "rent",
  "clean",
  "groom",
  "patience",
  "noise",
  "shed",
  "money",
  "independent",
  "quiet",
  "kids",
  "other",
] as const;

export function rankPets(
  answers: Answers,
  pets: Candidate[],
  weights: Record<string, number> = {},
  lang: Lang = "zh-TW",
) {
  const en = lang === "en";
  const t = (text: string) => matchText(text, en);
  const value = (key: string, neutral: number) =>
    answers[key] === undefined || answers[key] === ""
      ? neutral
      : Number(answers[key]);
  const hasAnswer = (key: string) =>
    answers[key] !== undefined && answers[key] !== "";

  const missingTotal =
    REQUIRED_CONFIDENCE_KEYS.filter((k) => !hasAnswer(k)).length +
    OPTIONAL_SELECT_KEYS.filter((k) => !hasAnswer(k)).length;
  const confidenceFactor = Math.max(
    0.88,
    1 - Math.max(0, missingTotal - 2) * 0.005,
  );

  const hours = value("hours", 1);
  const work = value("work", 1);
  const trips = value("trips", 1);
  const sleep = value("sleep", 1);
  const play = value("play", 1);
  const exercise = value("exercise", 1);
  const out = hasAnswer("out") ? value("out", 0) : undefined;
  const area = value("area", 1);
  const homeType = hasAnswer("type") ? value("type", area) : area;
  const lift = value("lift", 0);
  const yard = value("yard", 0);
  const rent = value("rent", 0.5);
  const experience = value("experience", 0);
  const clean = value("clean", 0.5);
  const hasGroom = hasAnswer("groom");
  const groom = value("groom", 1);
  const hasPatience = hasAnswer("patience");
  const patienceIndex = value("patience", 2);
  const patienceLevel = patienceIndex + 1;
  const patienceText = lifestyleOptionText("patience", patienceIndex, 2, en);
  const hasNoise = hasAnswer("noise");
  const noiseIndex = value("noise", 2);
  const noiseLevel = noiseIndex + 1;
  const noiseText = lifestyleOptionText("noise", noiseIndex, 2, en);
  const shedLevel = value("shed", 2) + 1;
  const money = value("money", 1);
  const careCheckup = value("careCheckup", 0);
  const skill1 = value("skill1", 0);
  const skill2 = value("skill2", 0);
  const skill4 = value("skill4", 0);
  const skill5 = value("skill5", 0);
  const independent = value("independent", 0);
  const quiet = value("quiet", 0);
  const kids = value("kids", 0);
  const other = value("other", 0);
  const allergy = value("allergy", 0);

  const hoursText = (
    en
      ? ["under 4h/day home", "4–8h/day home", "over 8h/day home"]
      : ["在家少於 4 小時", "在家 4–8 小時", "在家超過 8 小時"]
  )[hours] ?? (en ? "4–8h/day home" : "在家 4–8 小時");
  const playText = (
    en
      ? ["under 15 min/day", "15–45 min/day", "45+ min/day"]
      : ["每日 15 分鐘以下", "每日 15–45 分鐘", "每日 45 分鐘以上"]
  )[play] ?? (en ? "15–45 min/day" : "每日 15–45 分鐘");
  const areaText = (
    en
      ? ["under 33 m²", "33–83 m²", "over 83 m²"]
      : ["未滿 10 坪", "10–25 坪", "超過 25 坪"]
  )[area] ?? (en ? "33–83 m²" : "10–25 坪");
  const groomText = (
    en
      ? ["weekly", "every-other-day", "daily"]
      : ["每週", "隔天", "每天"]
  )[groom] ?? (en ? "every-other-day" : "隔天");
  const expText = experience === 1
    ? en
      ? "prior experience"
      : "有飼養經驗"
    : en
      ? "first-time caregiver"
      : "初次飼養";
  const houseText =
    kids && other
      ? en
        ? "kids and other pets"
        : "幼兒與其他動物"
      : kids
        ? en
          ? "young children"
          : "幼兒"
        : other
          ? en
            ? "other pets"
            : "其他動物"
          : en
            ? "household"
            : "居家";

  const baseTargetInd =
    (hours === 0 ? 4.5 : hours === 1 ? 3.2 : 2.0) +
    trips * 0.4 +
    (work === 0 ? -0.4 : work === 2 ? 0.3 : work === 3 ? 0.1 : 0) +
    (skill4 === 1 ? -0.4 : 0);
  const targetIndependence = Math.max(
    1.5,
    Math.min(5, independent === 1 ? Math.max(baseTargetInd, 4.5) : baseTargetInd),
  );

  const targetEnergy = Math.max(
    1.2,
    Math.min(
      5,
      (play === 0 ? 1.8 : play === 1 ? 3.0 : 4.4) +
        (hasAnswer("exercise") ? (exercise - 1) * 0.35 : 0) +
        (out === undefined ? 0 : out === 1 ? 0.25 : -0.15),
    ),
  );

  const baseSpaceCap =
    (area === 0 ? 1.3 : area === 1 ? 2.5 : 3.4) +
    (homeType === 0 ? -0.2 : homeType === 2 ? 0.3 : 0) +
    (yard === 1 ? 0.3 : 0) +
    (rent === 1 ? -0.15 : rent === 0.5 ? -0.075 : 0);

  const groomCap =
    (1.6 +
      groom * 1.4 +
      (clean === 0 ? -0.4 : clean === 0.5 ? -0.2 : 0) +
      (money === 0 ? -0.3 : money === 2 ? 0.2 : 0)) *
      0.65 +
    shedLevel * 0.35;

  const noiseTol = quiet === 1 ? Math.min(noiseLevel, 2.2) : noiseLevel;
  const minTrain = Math.max(
    1,
    Math.min(
      5,
      (experience === 0 ? 3.8 : 2.0) -
        (patienceLevel - 3) * 0.4 -
        (skill1 === 1 ? 0.6 : 0),
    ),
  );

  return pets
    .filter((p) => p.status === "AVAILABLE")
    .map((p) => {
      const reasons: ScoredNote[] = [];
      const cautions: string[] = [];

      // 1. Companionship & schedule (22)
      let compFit: number;
      if (p.independence < targetIndependence) {
        compFit = clamp01(1 - (targetIndependence - p.independence) / 3.0);
      } else {
        compFit =
          independent === 1
            ? 1
            : clamp01(1 - (p.independence - targetIndependence) * 0.04);
      }
      if (compFit < 0.72) {
        cautions.push(t("需要安排更多陪伴"));
      } else {
        reasons.push({
          fit: compFit,
          text: en
            ? `Independence ${p.independence}/5 fits your schedule (${hoursText}${independent === 1 ? ", preferring independence" : ""})`
            : `獨立度 ${p.independence}/5，符合你${hoursText}${independent === 1 ? "且偏好獨立" : ""}的作息`,
        });
      }

      // 2. Activity & play (20)
      let actFit: number;
      if (p.energy > targetEnergy) {
        actFit = clamp01(1 - (p.energy - targetEnergy) / 2.8);
      } else if (play === 2 && out === 1) {
        actFit = clamp01(Math.max(0.88, 1 - (targetEnergy - p.energy) * 0.05));
      } else if (hasAnswer("play") && p.energy < targetEnergy - 1.5) {
        actFit = clamp01(1 - (targetEnergy - 1.5 - p.energy) * 0.06);
      } else {
        actFit = 1;
      }
      if (actFit < 0.74) {
        cautions.push(t("需安排更多散步與遊戲"));
      } else {
        reasons.push({
          fit: actFit,
          text: en
            ? `Energy ${p.energy}/5 matches your daily play/walk time (${playText})`
            : `活動量 ${p.energy}/5，與你${playText}的陪玩／散步時間相符`,
        });
      }

      // 3. Space & size (14)
      const spaceCap =
        baseSpaceCap + (p.size === "L" && lift === 0 && homeType !== 2 ? -0.2 : 0);
      const sizeReq =
        (p.size === "L" ? 3 : p.size === "M" ? 2 : 1) +
        (p.energy >= 4 && area === 0 ? 0.35 : 0);
      const sizeDiff = sizeReq - spaceCap;
      const spaceBase = p.size === "S" ? 1 : 0.94;
      const spaceFit =
        sizeDiff > 0
          ? clamp01(spaceBase - sizeDiff * 0.42)
          : p.size === "S"
            ? 1
            : clamp01(spaceBase + Math.min(0.06, -sizeDiff * 0.04));
      const sizeLabel = en
        ? p.size
        : p.size === "S"
          ? "小型 (S)"
          : p.size === "M"
            ? "中型 (M)"
            : "大型 (L)";
      if (sizeDiff > 0.25) {
        cautions.push(t("空間較小，需規劃動線"));
      } else {
        reasons.push({
          fit: spaceFit,
          text: en
            ? `Size ${p.size} suits your indoor space (${areaText})`
            : `體型${sizeLabel}，適合你${areaText}的室內空間`,
        });
      }

      // 4. Coat care & allergy (14)
      const highGroom = p.grooming >= 4;
      const hard =
        (highGroom && allergy === 2) ||
        (hours === 0 && area === 0 && p.size === "L" && p.energy >= 4);
      const groomGap = Math.max(0, p.grooming - groomCap);
      let groomFit =
        groomGap > 0
          ? clamp01(1 - groomGap / 2.8)
          : p.grooming <= 2
            ? 1
            : clamp01(1 - (p.grooming - 2) * 0.03);
      let allergyPenalty = 0;
      if (allergy === 2 && highGroom) {
        allergyPenalty = 30;
        groomFit = Math.min(groomFit, 0.2);
      } else if (allergy === 2 && p.grooming >= 3) {
        allergyPenalty = 10;
        groomFit = Math.min(groomFit, 0.55);
      } else if (allergy === 1 && highGroom) {
        allergyPenalty = 10;
        groomFit = Math.min(groomFit, 0.55);
      } else if (allergy === 1 && p.grooming === 3) {
        allergyPenalty = 4;
        groomFit = Math.min(groomFit, 0.78);
      }
      if (allergy === 2) {
        cautions.push(
          en
            ? "Severe allergies noted: do not assume low-grooming pets are hypoallergenic; discuss allergies and coat care with a doctor and shelter first."
            : "重度過敏警示：請勿依梳理需求斷定低敏，過敏與毛髮照護請先諮詢醫師與收容所。",
        );
        if (groomGap >= 0.6) {
          cautions.push(t("需要較頻繁的梳理"));
        }
      } else if (allergyPenalty > 0) {
        cautions.push(t("過敏與毛髮照護需要先討論"));
      } else if (groomGap >= 0.6) {
        cautions.push(t("需要較頻繁的梳理"));
      } else {
        reasons.push({
          fit: groomFit,
          text: hasGroom
            ? en
              ? `Grooming ${p.grooming}/5 aligns with your ${groomText} coat-care routine`
              : `梳理需求 ${p.grooming}/5，與你${groomText}整理頻率相近`
            : en
              ? `Grooming ${p.grooming}/5 is within the default coat-care estimate`
              : `梳理需求 ${p.grooming}/5，符合預設整理頻率評估`,
        });
      }

      // 5. Noise & quiet preference (12)
      let noiseFit: number;
      if (quiet === 1) {
        if (p.noise <= 1 && noiseTol >= 1) {
          noiseFit = 1;
        } else if (p.noise <= 2 && noiseTol >= 2) {
          noiseFit = 0.9;
        } else {
          noiseFit = clamp01(1 - (p.noise - noiseTol) * 0.28);
        }
      } else {
        noiseFit =
          p.noise <= noiseTol
            ? p.noise <= 1
              ? 1
              : clamp01(1 - (p.noise - 1) * 0.035)
            : clamp01(1 - (p.noise - noiseTol) * 0.25);
      }
      if (sleep === 0 && p.noise >= 4) {
        noiseFit = clamp01(noiseFit - 0.08);
      }
      if (p.noise > noiseTol + 0.5) {
        cautions.push(t("可能較常發出聲音"));
      } else {
        reasons.push({
          fit: noiseFit,
          text: hasNoise
            ? en
              ? `Noise ${p.noise}/5 fits your ${quiet === 1 ? "quiet preference and " : ""}noise tolerance (${noiseText})`
              : `聲量 ${p.noise}/5，符合你${quiet === 1 ? "偏好安靜且" : ""}噪音容忍度（${noiseText}）的需求`
            : en
              ? quiet === 1
                ? `Noise ${p.noise}/5 fits your quiet preference`
                : `Noise ${p.noise}/5 is within the default noise estimate`
              : quiet === 1
                ? `聲量 ${p.noise}/5，符合你偏好安靜的需求`
                : `聲量 ${p.noise}/5，符合預設聲量評估`,
        });
      }

      // 6. Experience, training & special care (10)
      const trainFit =
        p.trainability >= minTrain
          ? p.trainability >= 4
            ? 1
            : clamp01(1 - (4 - p.trainability) * 0.05)
          : clamp01(Math.max(0.15, 1 - (minTrain - p.trainability) * 0.28));
      let carePenalty = 0;
      if (p.specialNeeds) {
        if (skill2 === 1 && careCheckup === 1) {
          carePenalty = 0;
        } else if (skill2 === 1) {
          carePenalty = 1;
        } else if (careCheckup === 1) {
          carePenalty = 3;
        } else {
          carePenalty = 6;
        }
        if (money === 0) {
          carePenalty += 2;
        }
      }
      if (p.specialNeeds && careCheckup === 1) {
        reasons.push({
          fit: 0.92,
          text: t("具備定期健檢意願，能協助追蹤照護需求"),
        });
      }
      if (carePenalty >= 3 || trainFit < 0.72) {
        cautions.push(t("請先與收容所討論照護支持"));
      } else {
        reasons.push({
          fit: trainFit,
          text: hasPatience
            ? en
              ? `Trainability ${p.trainability}/5 fits your ${expText} profile and patience (${patienceText})`
              : `可訓練度 ${p.trainability}/5，搭配你${expText}與訓練耐心（${patienceText}）`
            : en
              ? `Trainability ${p.trainability}/5 fits your ${expText} profile`
              : `可訓練度 ${p.trainability}/5，搭配你${expText}的條件`,
        });
      }

      // 7. Household & friendliness (8)
      let houseFit: number;
      if (kids || other) {
        const targetFriend = kids && other ? 4.8 : 4.4;
        houseFit =
          p.friendliness >= targetFriend
            ? 1
            : clamp01(Math.max(0.1, 1 - (targetFriend - p.friendliness) * 0.28));
      } else if (skill5 === 1 && p.friendliness <= 3) {
        houseFit = 0.95;
      } else {
        houseFit = clamp01(0.85 + p.friendliness * 0.03);
      }
      if (
        ((kids || other) && p.friendliness < 4) ||
        (!kids && !other && experience === 0 && p.friendliness <= 2 && skill5 !== 1)
      ) {
        cautions.push(t("建議安排家庭互動評估"));
      } else if (kids || other || p.friendliness >= 4) {
        reasons.push({
          fit: houseFit,
          text: en
            ? `Friendliness ${p.friendliness}/5 supports your ${houseText} interaction needs`
            : `友善度 ${p.friendliness}/5，能配合你${houseText}的互動需求`,
        });
      }

      const score =
        compFit * MATCH_WEIGHTS.companionship +
        actFit * MATCH_WEIGHTS.activity +
        spaceFit * MATCH_WEIGHTS.space +
        groomFit * MATCH_WEIGHTS.grooming +
        noiseFit * MATCH_WEIGHTS.noise +
        trainFit * MATCH_WEIGHTS.careTraining +
        houseFit * MATCH_WEIGHTS.household -
        allergyPenalty -
        carePenalty;

      let appearanceBonus = 0;
      if (value("appearance", 1)) {
        const colors: string[] = JSON.parse(p.coatColors);
        const preference =
          (weights["品種=" + p.breed] || 0) +
          Math.max(0, ...colors.map((color) => weights["毛色=" + color] || 0));
        appearanceBonus = Math.min(3, Math.max(0, preference));
      }

      const scaledRaw = Math.max(
        0,
        hard ? Math.min(45, score) : Math.min(100, score) * confidenceFactor,
      );
      const roundedBase = Math.round(scaledRaw);
      const baseScore =
        !hard &&
        roundedBase === 100 &&
        (missingTotal > 0 || scaledRaw < 99.95)
          ? 99
          : roundedBase;
      const maxWithAppearance = hard
        ? 45
        : baseScore >= 100 && missingTotal === 0
          ? 100
          : 99;
      const fitScore =
        appearanceBonus > 0
          ? Math.max(
              0,
              Math.min(maxWithAppearance, baseScore + Math.round(appearanceBonus)),
            )
          : baseScore;

      const orderedReasons = reasons
        .sort((a, b) => b.fit - a.fit)
        .map((r) => r.text)
        .slice(0, 3);
      if (orderedReasons.length === 0) {
        orderedReasons.push(t("整體條件差距較大，建議先與收容所討論相處細節"));
      }

      // Species- & need-specific first-week tips (no shedding or medical-history speculation)
      const firstWeekTips: string[] = [];
      if (p.species === "CAT") {
        firstWeekTips.push(t("先在安靜角落設置貓砂盆與固定休息處，讓貓咪依步調熟悉環境並確認門窗防墜。"));
      } else if (p.species === "DOG") {
        firstWeekTips.push(t("先建立固定休息處與如廁時段，前幾天以低刺激的短程牽繩散步熟悉環境。"));
      } else {
        firstWeekTips.push(t("先準備固定休息處，依照毛孩的步調認識新家。"));
      }

      if (p.energy >= 4 && firstWeekTips.length < 4) {
        firstWeekTips.push(
          p.species === "CAT"
            ? t("每天安排短時間逗貓棒互動或垂直活動，協助消耗體力。")
            : t("每天安排固定散步或嗅聞遊戲，協助穩定消耗體力。"),
        );
      }
      if (p.noise >= 3 && firstWeekTips.length < 4) {
        firstWeekTips.push(
          p.species === "CAT"
            ? t("留意進食前或獨處時的叫聲時機，以固定作息與安靜陪伴建立安全感。")
            : t("觀察門鈴或窗外聲響是否引起吠叫，適度減少刺激並獎勵平靜表現。"),
        );
      }
      if (hours === 0 && p.independence <= 2 && firstWeekTips.length < 4) {
        firstWeekTips.push(
          t("若須獨處，可先分階段練習並備妥安全啃咬或藏食玩具。"),
        );
      }
      if (highGroom && firstWeekTips.length < 4) {
        firstWeekTips.push(
          t("建議從短時間、低壓力的梳理互動開始，逐步建立日常毛髮整理習慣。"),
        );
      }
      if ((kids || other) && firstWeekTips.length < 4) {
        firstWeekTips.push(
          t("建議安排受監督的家庭認識時間，並保留毛孩不受打擾的角落。"),
        );
      }
      if (p.specialNeeds && firstWeekTips.length < 4) {
        firstWeekTips.push(
          t("見面時先向收容所確認特殊照護流程、飲食與追蹤頻率。"),
        );
      }
      if (careCheckup === 1 && firstWeekTips.length < 4) {
        firstWeekTips.push(
          t("可先預約第一次健檢並準備日常照護紀錄。"),
        );
      }

      return {
        petId: p.id,
        fitScore,
        hard,
        reasons: orderedReasons,
        cautions: cautions.slice(0, 4),
        firstWeekTips: firstWeekTips.slice(0, 4),
      };
    })
    .sort((a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId));
}
