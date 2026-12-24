import type { Answers, Lang } from "@/features/forms/fields";

export interface CandidateProfile {
  id: string;
  species: string;
  size: string;
  ageMonths?: number;
  breed?: string;
  energy: number;
  independence: number;
  noise: number;
  friendliness: number;
  grooming: number;
  trainability: number;
  specialNeeds: boolean;
}

export interface RankedItem {
  petId: string;
  fitScore: number;
  hard: boolean;
  reasons: string[];
  cautions: string[];
  firstWeekTips: string[];
}

function num(answers: Answers, key: string): number | undefined {
  const raw = answers[key];
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function ageStageLabel(months: number | undefined, en: boolean): string {
  if (months === undefined || months < 0) return en ? "unknown age" : "年齡未詳";
  if (months < 6) return en ? "young kitten/puppy" : "幼齡";
  if (months < 24) return en ? "young adult" : "青年";
  if (months < 84) return en ? "adult" : "成年";
  return en ? "senior" : "熟齡";
}

export function formatCandidateFacts(p: CandidateProfile, lang: Lang) {
  const en = lang === "en";
  return {
    species:
      p.species === "CAT"
        ? en
          ? "cat"
          : "貓"
        : p.species === "DOG"
          ? en
            ? "dog"
            : "狗"
          : p.species,
    size: p.size,
    ageStage: ageStageLabel(p.ageMonths, en),
    energy: `${p.energy}/5`,
    independence: `${p.independence}/5`,
    noise: `${p.noise}/5`,
    friendliness: `${p.friendliness}/5`,
    grooming: `${p.grooming}/5`,
    trainability: `${p.trainability}/5`,
    specialNeeds: p.specialNeeds,
  };
}

export function buildPersonalizedSpeciesAdvice(
  answers: Answers,
  ranked: readonly RankedItem[],
  profiles: readonly CandidateProfile[],
  lang: Lang,
): string {
  const en = lang === "en";
  const hours = num(answers, "hours");
  const play = num(answers, "play");
  const area = num(answers, "area");
  const allergy = num(answers, "allergy");
  const noise = num(answers, "noise");
  const quiet = num(answers, "quiet");
  const out = num(answers, "out");
  const independent = num(answers, "independent");
  const checkup = answers.careCheckup === "1";

  const byId = new Map(profiles.map((p) => [p.id, p]));
  const topProfiles = ranked
    .slice(0, 5)
    .map((r) => byId.get(r.petId))
    .filter((p): p is CandidateProfile => Boolean(p));
  const cats = topProfiles.filter((p) => p.species === "CAT").length;
  const dogs = topProfiles.filter((p) => p.species === "DOG").length;

  const parts: string[] = [];

  if (allergy === 2) {
    parts.push(
      en
        ? "Because severe allergies were noted, confirm coat care and allergen management with household members and a doctor before choosing either a cat or a dog."
        : "由於填答為重度過敏，無論考慮貓或狗，建議先與家人及醫師討論過敏管理與毛髮整理、環境清潔方式。",
    );
  }

  if (hours === 0 || (area === 0 && play === 0) || independent === 1) {
    parts.push(
      en
        ? "With limited time at home or compact living space, calmer, more independent companions—often adult cats or low-energy small dogs—tend to settle more comfortably."
        : "考量你在家時間較精簡、偏好獨立或空間較小，性格穩定且較能獨處的毛孩（常見為成貓或低活動量小型犬）通常較容易磨合。",
    );
  } else if (play === 2 && (out === 1 || area === 2)) {
    parts.push(
      en
        ? "Since you can offer generous daily play or outdoor time, active dogs that enjoy walks as well as energetic cats can both thrive with your routine."
        : "由於你每天能安排較長的散步或陪玩時間且偏好互動，喜歡出門的狗狗或活動力較高的貓咪都能融入你的生活節奏。",
    );
  } else {
    parts.push(
      en
        ? "Both cats and dogs can fit a balanced routine; focus on each animal's energy, companionship, and noise traits rather than species alone."
        : "貓與狗都有機會配合你目前的作息；建議優先比較個別毛孩的活動量、陪伴需求與聲量，而不必只用物種決定。",
    );
  }

  if (quiet === 1 || (noise !== undefined && noise <= 1)) {
    parts.push(
      en
        ? "With a quiet preference or lower noise tolerance, ask the shelter about vocal habits during feeding, doorbell rings, and alone time."
        : "你偏好安靜或對噪音容忍度較低，見面時建議詢問收容所牠在獨處、門鈴響或等吃飯時的發聲習慣。",
    );
  }

  if (cats > 0 && dogs === 0) {
    parts.push(
      en
        ? `Among your top matches, all ${cats} are cats—verify indoor window safety and litter-box placement.`
        : `這次前段推薦皆為貓咪（${cats} 隻），準備時可優先確認門窗防墜與貓砂區動線。`,
    );
  } else if (dogs > 0 && cats === 0) {
    parts.push(
      en
        ? `Among your top matches, all ${dogs} are dogs—confirm safe walking routes and toilet training support.`
        : `這次前段推薦皆為狗狗（${dogs} 隻），見面時可確認散步路線與如廁習慣。`,
    );
  } else if (cats > 0 && dogs > 0) {
    parts.push(
      en
        ? `Your top list includes both cats (${cats}) and dogs (${dogs}), giving you room to compare daily routines side by side.`
        : `這次前段推薦同時涵蓋貓咪（${cats} 隻）與狗狗（${dogs} 隻），適合先比較各自作息需求。`,
    );
  }

  if (checkup) {
    parts.push(
      en
        ? "Your willingness to schedule regular vet check-ups is especially helpful for adult, senior, or special-care companions."
        : "你願意定期帶毛孩健檢，對熟齡或需要持續追蹤照護的貓狗非常有幫助。",
    );
  }

  parts.push(
    en
      ? "When you visit, ask shelter staff about each animal's daily routine and temperament."
      : "見面時也可與收容所人員聊聊毛孩的日常作息與互動習慣。",
  );

  return parts.join(en ? " " : "");
}

export function buildPersonalizedSummary(
  answers: Answers,
  ranked: readonly RankedItem[],
  profiles: readonly CandidateProfile[],
  lang: Lang,
): string {
  const en = lang === "en";
  const hoursMap = en
    ? ["under 4 hours/day", "4–8 hours/day", "over 8 hours/day"]
    : ["每日在家少於 4 小時", "每日在家 4–8 小時", "每日在家超過 8 小時"];
  const playMap = en
    ? ["under 15 min/day of play", "15–45 min/day of play", "45+ min/day of play"]
    : ["每日陪玩／散步 15 分鐘以下", "每日陪玩／散步 15–45 分鐘", "每日陪玩／散步 45 分鐘以上"];
  const areaMap = en
    ? ["under 33 m²", "33–83 m²", "over 83 m²"]
    : ["室內未滿 10 坪", "室內 10–25 坪", "室內超過 25 坪"];

  const traits: string[] = [];
  const hours = num(answers, "hours");
  const play = num(answers, "play");
  const area = num(answers, "area");
  if (hours !== undefined && hoursMap[hours]) traits.push(hoursMap[hours]);
  if (play !== undefined && playMap[play]) traits.push(playMap[play]);
  if (area !== undefined && areaMap[area]) traits.push(areaMap[area]);
  if (answers.experience === "0") {
    traits.push(en ? "first-time caregiver" : "初次飼養");
  } else if (answers.experience === "1") {
    traits.push(en ? "experienced caregiver" : "有飼養經驗");
  }
  if (answers.kids === "1") {
    traits.push(en ? "young children at home" : "家有幼兒");
  }
  if (answers.other === "1") {
    traits.push(en ? "other pets at home" : "家有其他動物");
  }
  if (answers.quiet === "1") {
    traits.push(en ? "prefers a quiet companion" : "偏好安靜");
  }
  if (answers.allergy === "2") {
    traits.push(en ? "severe allergy" : "重度過敏");
  } else if (answers.allergy === "1") {
    traits.push(en ? "mild allergy" : "輕度過敏");
  }
  if (answers.careCheckup === "1") {
    traits.push(en ? "open to regular vet check-ups" : "可配合定期健檢");
  }

  const profileNote = traits.length
    ? en
      ? `Based on your answers (${traits.join(", ")}), `
      : `依你目前的條件（${traits.join("、")}），`
    : en
      ? "Based on your lifestyle questionnaire, "
      : "依你填寫的生活問卷，";

  if (!ranked.length) {
    return (
      profileNote +
      (en
        ? "no currently available pets match all active filters. Try relaxing optional saved preferences, rerunning after editing answers, or asking shelter staff about alternatives."
        : "目前沒有同時符合所有啟用條件的可領養毛孩。建議放寬非必要偏好或修改問卷後重新配對，或洽詢收容所人員了解其他合適對象。")
    );
  }

  const top = ranked.slice(0, 5);
  const scores = top.map((r) => r.fitScore);
  const high = Math.max(...scores);
  const low = Math.min(...scores);
  const hardCount = top.filter((r) => r.hard).length;
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const specialCount = top.filter((r) => byId.get(r.petId)?.specialNeeds).length;

  const scorePhrase =
    high === low
      ? en
        ? `${high}% compatibility`
        : `契合度 ${high}%`
      : en
        ? `${low}%–${high}% compatibility`
        : `契合度 ${low}%–${high}%`;

  const cautionPhrase =
    hardCount > 0
      ? en
        ? ` ${hardCount} candidate(s) have key constraints that require extra discussion before meeting.`
        : `其中 ${hardCount} 隻有需要優先討論的重要限制。`
      : specialCount > 0
        ? en
          ? ` ${specialCount} candidate(s) have special care needs.`
          : `其中 ${specialCount} 隻有特殊照護需求。`
        : en
          ? " No major hard conflicts appeared in this top group."
          : "前段名單未出現重大條件衝突。";

  return (
    profileNote +
    (en
      ? `this rules-based analysis found ${top.length} featured candidate(s) (${scorePhrase}).${cautionPhrase} When you meet, confirm care details and daily habits with shelter staff.`
      : `規則分析已為你整理出 ${top.length} 隻前段候選毛孩（${scorePhrase}）。${cautionPhrase}見面時可與收容所人員確認照護細節與實際生活習慣。`)
  );
}
