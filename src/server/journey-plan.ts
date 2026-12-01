import type { AdoptionJourney } from "@prisma/client";

type Snapshot = Pick<
  AdoptionJourney,
  "species" | "ageMonths" | "neutered" | "vaccinated" | "microchipped"
>;
const day = 86_400_000;
export const photoMonths = [1, 2, 3, 6, 9, 12];

export function monthAnniversary(handoff: Date, months: number) {
  // Retain the Taipei wall-clock time and clamp dates such as January 31.
  const offset = 8 * 3_600_000;
  const local = new Date(handoff.getTime() + offset);
  const date = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + months + 1, 0);
  local.setUTCDate(Math.min(date, local.getUTCDate()));
  return new Date(local.getTime() - offset);
}

export function carePlan(pet: Snapshot, start: Date) {
  const cat = pet.species.toUpperCase() === "CAT";
  const young = pet.ageMonths < 12;
  const senior = pet.ageMonths >= 84;
  const labels = {
    day1: ["到家第 1 天", "Arrival day"],
    day3: ["到家第 3 天", "Day 3"],
    week1: ["第一週", "Week 1"],
    month1: ["第一個月", "Month 1"],
    month3: ["第三個月", "Month 3"],
    month6: ["半年", "Month 6"],
    year1: ["一週年", "First anniversary"],
  };
  const dates = {
    day1: start,
    day3: new Date(+start + 2 * day),
    week1: new Date(+start + 7 * day),
    month1: monthAnniversary(start, 1),
    month3: monthAnniversary(start, 3),
    month6: monthAnniversary(start, 6),
    year1: monthAnniversary(start, 12),
  };
  function row(
    milestone: keyof typeof labels,
    key: string,
    zh: string,
    en: string,
  ) {
    return {
      milestone,
      key,
      kind: "CARE",
      dueAt: dates[milestone],
      label: labels[milestone],
      zh,
      en,
    };
  }
  return [
    row(
      "day1",
      "safe-place",
      cat
        ? "準備安靜的小房間和紙箱，讓牠自己決定何時走出來。"
        : "留一個安靜的休息角落，讓牠可以離開人群、安心躲藏。",
      cat
        ? "Set up a quiet room with a box to hide in. Let your cat choose when to come out."
        : "Give your dog a quiet resting spot where they can retreat from people.",
    ),
    row(
      "day1",
      "hazards",
      cat
        ? "收起藥品、清潔劑、洋蔥與巧克力，移走百合並檢查紗窗。"
        : "收好藥品、清潔劑、巧克力、葡萄及含木糖醇的口香糖。",
      cat
        ? "Secure medicines, cleaners, onions and chocolate. Remove lilies and check window screens."
        : "Secure medicines, cleaners, chocolate, grapes and gum containing xylitol.",
    ),
    row(
      "day1",
      "emergency",
      "存好夜間動物醫院電話。呼吸困難、失去意識或疑似中毒時，立即聯絡急診。",
      "Save the number of a local emergency vet. Call immediately for breathing trouble, loss of consciousness or suspected poisoning.",
    ),
    row(
      "day3",
      "food",
      young
        ? "向收容所確認原本的幼齡配方。需要換糧時，逐步混入新食物，記下食慾與便便變化。"
        : "先延續原本的食物和用餐時間。需要換糧時，逐步混入新食物，觀察食慾與便便。",
      young
        ? "Confirm the growth diet with the shelter. Introduce any new food gradually and note appetite and stool changes."
        : "Keep meals familiar. Introduce new food gradually and note appetite and stool changes.",
    ),
    row(
      "day3",
      "toilet",
      cat
        ? "在安靜、容易到達的位置放貓砂盆，記下排尿與排便情形。"
        : "起床與飯後帶牠到固定地點排泄，完成時立即給予獎勵。",
      cat
        ? "Offer an accessible litter tray in a quiet spot and note urine and stool patterns."
        : "Visit the same toilet area after waking and meals. Reward your dog as soon as they finish.",
    ),
    row(
      "week1",
      "vaccines",
      pet.vaccinated
        ? "帶疫苗紀錄就診，和獸醫確認下一次補強時間。"
        : "帶現有健康資料就診，和獸醫安排適齡疫苗計畫。",
      pet.vaccinated
        ? "Take vaccination records to your vet and check the next booster date."
        : "Bring available health records and plan age-appropriate vaccinations with your vet.",
    ),
    row(
      "week1",
      "parasites",
      "帶驅蟲紀錄給獸醫，依體重、活動環境確認體內外寄生蟲預防計畫。",
      "Bring parasite records to the vet and discuss prevention for your pet’s weight and environment.",
    ),
    row(
      "week1",
      "training",
      cat
        ? "用短時間遊戲練習靠近外出籠，主動靠近時給一點獎勵。"
        : "在安靜處用獎勵練習叫名回應，每次只練幾分鐘。",
      cat
        ? "Practice approaching the carrier during short play sessions and reward voluntary steps toward it."
        : "Practice responding to their name with rewards in a quiet place for a few minutes at a time.",
    ),
    row(
      "month1",
      "chip",
      pet.microchipped
        ? "核對晶片號碼與登記資料，確認電話和飼主資料已更新。"
        : "詢問獸醫晶片植入與寵物登記流程，留下可聯絡到你的電話。",
      pet.microchipped
        ? "Confirm the microchip number and update the registered owner and phone number."
        : "Ask your vet about microchipping and registration using your current contact details.",
    ),
    row(
      "month1",
      "neuter",
      pet.neutered
        ? "將已結紮的紀錄放入健康手冊，供以後看診使用。"
        : "和獸醫討論是否適合結紮及時機，記下回診安排。",
      pet.neutered
        ? "Keep the neutering record with the health documents for future visits."
        : "Discuss suitability and timing for neutering with your vet and record the follow-up plan.",
    ),
    row(
      "month3",
      "alone",
      "從短暫離開開始，觀察獨處時是否持續哀叫或躁動。若反覆出現，請獸醫協助。",
      "Begin with brief absences. Ask your vet for help if vocalizing or restlessness persists while alone.",
    ),
    row(
      "month6",
      "groom",
      cat
        ? "用適合毛長的梳子輕梳，同時查看是否有打結或皮膚紅腫。"
        : "依毛質選擇梳子，輕梳時檢查皮膚、腳掌與趾甲。",
      cat
        ? "Use a coat-appropriate brush and check for mats or irritated skin."
        : "Choose a brush for the coat and check skin, paws and nails as you groom.",
    ),
    row(
      "month6",
      "teeth",
      "請獸醫示範刷牙，從短暫接觸開始，使用寵物專用牙膏。",
      "Ask your vet to demonstrate brushing. Start with brief contact and use pet toothpaste.",
    ),
    row(
      "year1",
      "wellness",
      senior
        ? "帶著一年來的飲食、活動與行動力紀錄，和獸醫討論熟齡健檢。"
        : "整理一年的體重、飲食及照護紀錄，和獸醫安排下一年度健檢。",
      senior
        ? "Bring notes on appetite, activity and mobility to discuss a senior health check."
        : "Bring weight, diet and care notes to plan the next annual health check with your vet.",
    ),
  ];
}
