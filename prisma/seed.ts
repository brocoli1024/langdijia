import { seedSupplies } from './seed-supplies';
import {seedAftercareFaq} from "../src/lib/aftercare/seed";
import { seedFollowupExample } from "./followup-example";
import { hash } from "bcryptjs";
import { db } from "../src/server/db";
import { avatar } from "../scripts/gen-pet-avatars";
import { quizQuestions } from "./quiz";

export function randomSequence(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
async function seed() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Production seeding is disabled");
  const existing = await db.pet.count({ where: { isDemo: true } });
  if (existing)
    throw new Error(
      "Demo records already exist. To replace local demo data, use db:reset.",
    );
  const random = randomSequence(54123),
    now = Date.now(),
    day = 86400000;
  const shelters = [
    ["台北市", "文山區", "木棉小屋"],
    ["新北市", "三峽區", "山邊動物之家"],
    ["台中市", "北屯區", "暖日中途站"],
    ["高雄市", "左營區", "港灣毛孩之家"],
    ["花蓮縣", "吉安鄉", "山海小院"],
  ].map(([city, district, name], i) => ({
    id: "shelter-" + (i + 1),
    city,
    district,
    name,
    contactEmail: "shelter" + i + "@example.com",
    phone: "示範聯絡資料",
    description: "提供貓狗照護與領養媒合的虛構收容所。",
    isDemo: true,
    verifiedAt: new Date(now - day * 30),
  }));
  const catBreeds = [
    "米克斯",
    "英國短毛貓",
    "美國短毛貓",
    "布偶貓",
    "波斯貓",
    "暹羅貓",
    "孟加拉貓",
  ];
  const dogBreeds = [
    "台灣米克斯",
    "柴犬",
    "黃金獵犬",
    "拉布拉多",
    "柯基",
    "貴賓犬",
    "法國鬥牛犬",
    "比熊犬",
  ];
  const names = [
    "小栗",
    "阿福",
    "芝麻",
    "咪醬",
    "奶茶",
    "豆花",
    "小墨",
    "柚子",
    "麻糬",
    "栗子",
    "小麥",
    "可可",
    "布丁",
    "小島",
    "米糕",
    "芋圓",
    "拿鐵",
    "冬瓜",
    "松露",
    "奇奇",
    "斑斑",
    "米粒",
    "咚咚",
    "露露",
  ];
  const suffix = ["", "仔", "寶", "丸", "糖", "醬", "兒", "豆", "球", "果"];
  const pets = await Promise.all(
    Array.from({ length: 220 }, async (_, i) => {
      const cat = i % 20 < 11,
        group = Math.floor(i / 20),
        breedIndex =
          (Math.floor(i / 3) + (i % 3) + (group % 2) * 2) % (cat ? 7 : 8);
      const breed = (cat ? catBreeds : dogBreeds)[breedIndex],
        species = cat ? "CAT" : "DOG";
      const color = cat
        ? ["橘色", "灰色", "黑色", "奶油", "白色", "棕色"][
            ((breedIndex === 0 ? group : breedIndex) + (i % 4 === 0 ? 1 : 0)) %
              6
          ]
        : ["黑色", "棕色", "奶油", "奶油", "橘色", "棕色", "灰色", "白色"][
            breedIndex
          ];
      const pattern = cat
        ? ["虎斑", "純色", "乳牛", "重點色", "純色", "重點色", "斑點"][
            breedIndex
          ]
        : ["純色", "雙色", "純色"][i % 3];
      const id = "pet-" + String(i + 1).padStart(3, "0"),
        shelter = shelters[i % 5],
        name = names[i % 24] + suffix[Math.floor(i / 24)];
      const energy = 1 + (((cat ? breedIndex : breedIndex + 2) + group) % 5),
        ageMonths =
          i % 6 === 0
            ? 90 + Math.floor(random() * 60)
            : 2 + Math.floor(random() * 76);
      return {
        id,
        shelterId: shelter.id,
        name,
        species,
        breed,
        breedGroup: cat
          ? ["家貓", "短毛", "短毛", "長毛", "長毛", "東方", "短毛"][breedIndex]
          : [
              "本土犬",
              "尖嘴犬",
              "尋回犬",
              "尋回犬",
              "牧羊犬",
              "伴侶犬",
              "伴侶犬",
              "伴侶犬",
            ][breedIndex],
        sex: i % 2 ? "F" : "M",
        ageMonths,
        size: cat ? "S" : ["M", "M", "L", "L", "S", "S", "S", "S"][breedIndex],
        coatColors: JSON.stringify(
          pattern === "乳牛" ? [color, "白色"] : [color],
        ),
        coatPattern: pattern,
        coatLength:
          (cat && [3, 4].includes(breedIndex)) || (!cat && breedIndex === 2)
            ? "長毛"
            : "短毛",
        energy,
        friendliness: 1 + Math.floor(random() * 5),
        trainability: 1 + Math.floor(random() * 5),
        grooming: 1 + Math.floor(random() * 5),
        independence: cat ? 3 + (group % 3) : 1 + (group % 4),
        noise: cat ? 1 + (group % 2) : 1 + (group % 4),
        neutered: i % 11 !== 0,
        vaccinated: i % 9 !== 0,
        microchipped: i % 7 !== 0,
        specialNeeds: i % 19 === 0,
        description:
          name +
          (energy > 3
            ? "喜歡跟著你探索新玩具，玩累了就在窗邊歇一會兒。"
            : "喜歡在安靜的角落陪伴你，熟悉後會主動靠近打招呼。"),
        photoUrls: JSON.stringify(await avatar(id, species, color, pattern, i)),
        fundGoal: 5000 + (i % 6) * 1000,
        arrivedAt: new Date(now - (5 + Math.floor(random() * 180)) * day),
        isDemo: true,
      };
    }),
  );
  const passwordHash = await hash("Passw0rd!demo", 10),
    disabledHash = await hash(crypto.randomUUID(), 10);
  const demoUsers = ["adopter", "staff", "admin"].map((name, i) => ({
    id: "demo-" + name,
    email: name + "@example.com",
    name: ["小禾", "木棉照護員", "管理員"][i],
    role: ["ADOPTER", "SHELTER_STAFF", "ADMIN"][i],
    shelterId: i === 1 ? shelters[0].id : null,
    passwordHash,
    isDemo: true,
  }));
  const users = Array.from({ length: 300 }, (_, i) => ({
    id: "synthetic-" + i,
    email: "synthetic-" + i + "@example.invalid",
    name: "合成使用者 " + (i + 1),
    passwordHash: disabledHash,
    isDemo: true,
  }));
  const swipes = users.flatMap((u, i) => {
    const shuffled = [...pets];
    for (let j = shuffled.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
    }
    return shuffled.slice(0, i < 200 ? 67 : 66).map((p, j) => {
      const cat = p.species === "CAT",
        loved = [
          cat && p.coatColors.includes("橘色"),
          !cat && p.size === "L",
          cat && p.coatColors.includes("黑色"),
          !cat && p.ageMonths >= 84,
          cat && p.coatLength === "長毛",
          false,
        ][i % 6];
      const partial = [cat, !cat, cat, !cat, cat, false][i % 6];
      const liked =
        random() < (i % 6 === 5 ? 0.43 : loved ? 0.96 : partial ? 0.14 : 0.045);
      return {
        userId: u.id,
        petId: p.id,
        action: liked ? (random() < 0.2 ? "SUPERLIKE" : "LIKE") : "PASS",
        source: "ranked",
        dwellMs: Math.floor(random() * 5500),
        createdAt: new Date(now - (70 - j) * day),
        isDemo: true,
      };
    });
  });
  const tasks = [
    ["daily_checkin", "每日簽到", "DAILY", 10, 1],
    ["swipe_10", "認識十隻毛孩", "DAILY", 20, 1],
    ["care_quiz", "養寵小學堂", "DAILY", 10, 3],
    ["complete_profile", "完成生活問卷", "ONCE", 50, 1],
    ["read_guide", "閱讀領養指南", "REPEAT", 20, 5],
    ["share_pet", "分享毛孩", "DAILY", 15, 3],
    ["volunteer_pledge", "志工意願", "ONCE", 30, 1],
    ["donate_any", "支持毛孩", "REPEAT", 50, 1],
  ] as const;
  await db.$transaction(
    async (tx) => {
      await tx.shelter.createMany({ data: shelters });
      await tx.pet.createMany({ data: pets });
      await tx.user.createMany({ data: [...demoUsers, ...users] });
      await seedFollowupExample(tx);
      for (let i = 0; i < swipes.length; i += 500)
        await tx.swipeEvent.createMany({ data: swipes.slice(i, i + 500) });
      await tx.quizQuestion.createMany({ data: quizQuestions });
      await tx.task.createMany({
        data: tasks.map(([key, title, type, rewardPoints, dailyCap]) => ({
          key,
          title,
          type,
          rewardPoints,
          dailyCap,
          isDemo: true,
        })),
      });
      await tx.badge.createMany({
        data: [
          ["first_checkin", "第一次簽到"],
          ["streak_7", "七日同行"],
          ["meals_10", "十餐陪伴"],
          ["meals_100", "百餐陪伴"],
        ].map(([key, title]) => ({ key, title, rule: key, isDemo: true })),
      });
    },
    { timeout: 120000 },
  );
  await seedAftercareFaq(db);
  await seedSupplies();
  console.log(
    "Seeded 5 demo shelters, 220 pets, 300 synthetic users, 20,000 swipes, 60 quiz questions.",
  );
}
seed()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
