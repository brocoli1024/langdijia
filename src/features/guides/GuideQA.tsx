import Link from "next/link";

const entries = [
  {
    slug: "first-steps",
    zh: [
      "看到想領養的毛孩，第一步要做什麼？",
      "先看牠的個性與照護需求。確認住處允許養寵物、家人也同意後，登入並在毛孩檔案點選「我想領養」。",
    ],
    en: [
      "I found a pet I would like to adopt. Where do I start?",
      "Read the pet’s profile, check that your home allows pets and talk with everyone you live with. Then sign in and apply from the pet’s profile.",
    ],
  },
  {
    slug: "starter-kit",
    zh: [
      "接貓咪回家前，要先準備哪些用品？",
      "準備外出籠、貓砂盆、食碗和水碗。留一個能躲藏的安靜角落，把砂盆和食物分開放。",
    ],
    en: [
      "What should I have ready before bringing a cat home?",
      "Have a carrier, litter tray, food and water bowls, and a quiet hiding place ready. Keep the litter tray away from food.",
    ],
  },
  {
    slug: "microchip",
    zh: [
      "交接時要向收容所確認哪些資料？",
      "索取現有的健康與晶片紀錄，詢問晶片登記如何轉移。完成後核對聯絡電話，方便走失時聯繫。",
    ],
    en: [
      "Which records should I ask for at handover?",
      "Ask for the available health and microchip records, and how to transfer the registration. Check the contact number once the transfer is complete.",
    ],
  },
  {
    slug: "why-adopt",
    zh: [
      "第一次見面，可以問收容所什麼？",
      "可以問：「牠在安靜的地方通常做什麼？遇到陌生人會靠近還是退開？」這些日常觀察能幫你判斷彼此是否合適。",
    ],
    en: [
      "What can I ask the shelter when we first meet?",
      "Ask what the pet does in a quiet room and whether they approach new people or keep their distance. These everyday details help you picture life together.",
    ],
  },
  {
    slug: "first-week",
    zh: [
      "毛孩剛到家一直躲起來，我可以怎麼陪牠？",
      "先留一個安靜、可以躲藏的地方，讓牠自己決定何時靠近。每天留意吃喝、排泄與休息，有健康疑慮時請教獸醫。",
    ],
    en: [
      "My new pet keeps hiding. How can I help?",
      "Offer a quiet hiding place and let your pet choose when to approach. Keep track of food, water, toileting and rest, and ask a vet about health concerns.",
    ],
  },
];

export function GuideQA({
  english,
  slug,
}: {
  english: boolean;
  slug?: string;
}) {
  return (
    <section className="guide-qa" aria-labelledby="guide-qa-heading">
      <h2 id="guide-qa-heading">{english ? "Adoption Q&A" : "領養 Q&A"}</h2>
      {entries
        .filter((entry) => !slug || entry.slug === slug)
        .map((entry) => {
          const [question, answer] = english ? entry.en : entry.zh;
          return (
            <details key={entry.slug}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          );
        })}
      <p>
        <Link href="/play#care_quiz">
          {english ? "Try the daily pet care quiz" : "挑戰養寵小學堂每日 3 題"}
        </Link>
      </p>
    </section>
  );
}
