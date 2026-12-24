export type StoryLocaleText = readonly [zh: string, en: string];

export type AdoptionStoryArt = "sofa" | "walk" | "play" | "family" | "brush";

export interface AdoptionStory {
  id: string;
  species: "CAT" | "DOG";
  art: AdoptionStoryArt;
  title: StoryLocaleText;
  timeline: StoryLocaleText;
  adopter: StoryLocaleText;
  petName: StoryLocaleText;
  summary: StoryLocaleText;
  adjustment: readonly StoryLocaleText[];
  dailyLife: StoryLocaleText;
  paragraphs: readonly StoryLocaleText[];
  takeaway: StoryLocaleText;
}

export const adoptionStories: readonly AdoptionStory[] = [
  {
    id: "chai-sofa",
    species: "CAT",
    art: "sofa",
    title: [
      "茶茶從沙發底下走出來",
      "Chai steps out from under the sofa",
    ],
    timeline: ["交接後第 1–30 天", "Days 1–30 after handoff"],
    adopter: ["林小姐（虛構示範）", "Ms. Lin (fictional demo)"],
    petName: ["茶茶 · 三歲成貓", "Chai · 3-year-old cat"],
    summary: [
      "剛回家的茶茶整整一週只肯待在沙發底下。領養人改用安靜隔離房與定時放飯，一個月後茶茶終於在工作桌旁打起呼嚕。",
      "Chai spent her first week hiding under the sofa. With a quiet starter room and steady meal times, she began napping beside her adopter's desk within a month.",
    ],
    adjustment: [
      [
        "第 1–7 天：把貓砂、飲水與躲藏紙箱放在同一間安靜房間，不強行抱出。",
        "Days 1–7: Kept litter, water, and a hiding box in one quiet room without forcing contact.",
      ],
      [
        "第 8–16 天：每次放飯後坐在門口低聲唸書，讓茶茶把人聲和安心感連結在一起。",
        "Days 8–16: Read softly by the doorway after each meal so human presence felt safe.",
      ],
      [
        "第 17–30 天：茶茶開始在傍晚巡視客廳，並主動嗅聞手指與紙袋玩具。",
        "Days 17–30: Chai began exploring the living room at dusk and sniffing offered hands.",
      ],
    ],
    dailyLife: [
      "現在每晚九點，茶茶會先在窗台看車燈，再跳上書桌旁的毛毯陪林小姐收尾工作，週末則固定在下午曬太陽午睡。",
      "Now Chai watches street lights from the sill around nine each night, then curls up on a blanket next to Ms. Lin's desk while she wraps up work.",
    ],
    paragraphs: [
      [
        "接回茶茶的第一個晚上，客廳安靜得只聽得見電扇聲。牠從外出籠衝出去後，就躲進沙發最深處的陰影裡，連最香的肉泥都沒碰。",
        "On the first night home, the living room hummed quietly with the fan. Chai darted straight from her carrier beneath the sofa and ignored every treat.",
      ],
      [
        "林小姐沒有掀開沙發找牠，而是依中途站建議，先把房間燈光調暗，只在門口留一盞暖黃小燈，每早晚固定時間補飯與清理貓砂。第三天清晨，碗第一次空了一半。",
        "Instead of lifting the sofa, Ms. Lin dimmed the lights, left a warm lamp by the door, and kept feeding and scooping on a calm schedule. By day three, half the bowl was empty.",
      ],
      [
        "第二週開始，林小姐帶著書坐在門檻外，什麼也不要求，只是靜靜翻頁。某個下著毛毛雨的週五，茶茶悄悄探出耳朵，把下巴靠在門邊的拖鞋上睡了十分鐘。",
        "In week two, Ms. Lin sat outside the doorway with a book and asked nothing of her. One drizzly Friday, Chai peeked out and rested her chin on a slipper for ten minutes.",
      ],
      [
        "滿一個月那天，茶茶沒有再跑回沙發底下，而是踩著慢吞吞的步子跳上沙發另一端。林小姐照舊沒有伸手打擾，結果幾分鐘後，客廳第一次響起穩穩的呼嚕聲。",
        "One month in, Chai walked right past the sofa gap and hopped onto the far cushion. Ms. Lin stayed still, and minutes later a steady purr filled the room for the first time.",
      ],
    ],
    takeaway: [
      "給膽小毛孩「自己決定靠近」的距離與時間，往往比急著擁抱更快建立信任。",
      "Letting a shy companion choose when to approach builds trust faster than rushing cuddles.",
    ],
  },
  {
    id: "ale-walk",
    species: "DOG",
    art: "walk",
    title: [
      "阿樂的第一條散步路線",
      "A-Le's first walking route",
    ],
    timeline: ["交接後第 1–8 週", "Weeks 1–8 after handoff"],
    adopter: ["陳先生（虛構示範）", "Mr. Chen (fictional demo)"],
    petName: ["阿樂 · 兩歲米克斯犬", "A-Le · 2-year-old mixed-breed dog"],
    summary: [
      "活力滿滿的阿樂剛回家時一看到牽繩就爆衝。陳先生把長距離快走改成清晨聞嗅散步與固定路線，兩個月後雙方終於找到舒服的節奏。",
      "Energetic A-Le pulled hard whenever he saw a leash at first. Switching to calm morning sniff walks along one steady route brought both of them into sync within two months.",
    ],
    adjustment: [
      [
        "第 1–2 週：避開尖峰人潮時段，只在社區旁安靜巷弄練習穿戴胸背帶。",
        "Weeks 1–2: Avoided busy rush hours and practiced wearing a harness along one quiet lane.",
      ],
      [
        "第 3–5 週：改採「停下來聞草皮」的慢步模式，拉扯時先原地站定再前進。",
        "Weeks 3–5: Shifted to slower sniff walks, pausing whenever the leash went tight.",
      ],
      [
        "第 6–8 週：固定早晚兩趟 25 分鐘散步，回家後立刻給水與安靜啃咬玩具。",
        "Weeks 6–8: Established two 25-minute walks daily followed by water and a quiet chew.",
      ],
    ],
    dailyLife: [
      "如今每天早上七點，阿樂會乖乖坐在玄關等陳先生扣上牽繩；週末兩人會提早去河濱草地慢走，回家後阿樂大多安穩睡到傍晚。",
      "Now A-Le waits calmly by the entry mat at seven each morning for his harness. After weekend riverside strolls, he happily naps straight through the afternoon.",
    ],
    paragraphs: [
      [
        "阿樂在收容所總是最熱情的那一隻，但真正把牠牽回家後，陳先生才發現牠對機車聲與轉角招牌非常緊張，前兩週一走出大門就往前猛拉。",
        "A-Le looked fearless at the shelter, yet scooter noises and street corners startled him during his first two weeks home, turning every walk into a tug-of-war.",
      ],
      [
        "透過領養後追蹤諮詢，陳先生先縮短每趟外出時間，不再硬逼牠走滿一小時，並把散步時間往前挪到清晨六點半。人車變少後，阿樂終於開始低頭聞草地。",
        "Following a check-in tip, Mr. Chen shortened each outing and moved walks to 6:30 a.m. With fewer cars around, A-Le finally dropped his nose to sniff the grass.",
      ],
      [
        "第六週的某個早晨，對面突然走來一隻大狗，阿樂先是豎起耳朵，下一秒卻回頭看了陳先生一眼。那一刻陳先生馬上遞出零食，兩人笑著轉進熟悉的小巷。",
        "In week six, another dog rounded the corner. A-Le froze, then glanced back at Mr. Chen for a cue—earning praise, a treat, and a relaxed turn down their usual lane.",
      ],
    ],
    takeaway: [
      "散步不是把距離走長就好；穩定路線、低壓力時段與聞嗅時間更能幫狗狗放心。",
      "Good walks are about safety and sniffing—not just covering distance.",
    ],
  },
  {
    id: "tofu-zoomies",
    species: "CAT",
    art: "play",
    title: [
      "豆花的半夜跑酷交涉記",
      "Tofu's midnight zoomies compromise",
    ],
    timeline: ["交接後第 1–3 週", "Weeks 1–3 after handoff"],
    adopter: ["張同學（虛構示範）", "Alex Chang (fictional demo)"],
    petName: ["豆花 · 一歲年輕母貓", "Tofu · 1-year-old cat"],
    summary: [
      "剛滿一歲的豆花每晚凌晨兩點準時在臥室衝刺。領養人調整為睡前 20 分鐘逗貓互動加宵夜後，三週內成功把雙方作息對齊。",
      "One-year-old Tofu sprinted across the bedroom every night at 2 a.m. Adding 20 minutes of structured wand play before a late meal aligned their sleep schedules in three weeks.",
    ],
    adjustment: [
      [
        "第 1 週：記錄夜間醒來時間，確認豆花其實是白天睡太久、晚上能量沒處放。",
        "Week 1: Logged wake-up times and noticed Tofu simply had leftover energy at night.",
      ],
      [
        "第 2 週：每晚十點半固定玩逗貓棒 20 分鐘，結束後立即給少量主食罐。",
        "Week 2: Added a 20-minute wand-play routine at 10:30 p.m., followed by a small meal.",
      ],
      [
        "第 3 週：半夜不再回應拍門叫聲，只在白天與睡前主動陪伴互動。",
        "Week 3: Kept midnight quiet without rewarding door-scratching, saving attention for daytime and dusk.",
      ],
    ],
    dailyLife: [
      "豆花現在十一點吃完宵夜就開始理毛打盹，早上六點半準時坐在床尾等張同學起床煮咖啡。",
      "Tofu now grooms herself and curls up right after her 11 p.m. snack, waiting patiently at the foot of the bed until morning coffee.",
    ],
    paragraphs: [
      [
        "年輕貓咪有多會跑，張同學在領養豆花第三天就親身體會到了。凌晨兩點，從衣櫃跳到床尾再衝進走廊，短短五分鐘能來回折返十幾趟。",
        "Alex learned how fast a young cat could move on night three: wardrobe to footboard to hallway and back again, a dozen laps in five minutes.",
      ],
      [
        "試過白天補覺無效後，張同學把「狩獵、吃飯、睡覺」排進睡前流程。每晚先用逗貓棒模擬追逐，讓豆花跑跳到略微喘氣，再立刻端出晚餐。",
        "Instead of chasing sleep, Alex added a hunt-eat-sleep routine every night: lively wand play until Tofu was ready to wind down, followed straight away by dinner.",
      ],
      [
        "第十二天開始，半夜走廊安靜了下來。直到現在偶爾下雨沒窗邊小鳥看時，豆花才會多討一次十分鐘的遊戲，但再也沒有把臥室當跑道。",
        "By day twelve, the hallway stayed quiet overnight. On rainy days without window birds, Tofu still asks for an extra ten minutes of play—and then sleeps soundly.",
      ],
    ],
    takeaway: [
      "把年輕貓咪的精力引導到固定遊戲時段，是對人和貓都最溫柔的夜間休戰。",
      "Scheduled evening play gives young cats an outlet so everyone gets rest.",
    ],
  },
  {
    id: "mochi-family",
    species: "DOG",
    art: "family",
    title: [
      "米糕與兩位小室友",
      "Mochi and two young roommates",
    ],
    timeline: ["交接後第 1–6 週", "Weeks 1–6 after handoff"],
    adopter: ["吳家（虛構示範）", "The Wu family (fictional demo)"],
    petName: ["米糕 · 八歲熟齡犬", "Mochi · 8-year-old senior dog"],
    summary: [
      "家有幼兒也能迎接熟齡犬。吳家先替米糕保留不受打擾的休息墊，並教孩子用輕聲打招呼，六週後成了全家最安心的傍晚夥伴。",
      "Welcoming a senior dog with young children takes thoughtful boundaries. The Wus set up a child-free rest mat and gentle greetings, building calm evenings in six weeks.",
    ],
    adjustment: [
      [
        "第 1 週：在客廳角落設置米糕專屬睡墊，約定牠躺著時全家都不伸手打擾。",
        "Week 1: Created a quiet corner mat where nobody touches Mochi while he rests.",
      ],
      [
        "第 2–4 週：大人全程陪同簡短互動，並排定第一次熟齡犬健康檢查紀錄本。",
        "Weeks 2–4: Supervised short greetings and started a senior check-up notebook.",
      ],
      [
        "第 5–6 週：孩子學會輕放飯碗與等米糕自己靠近，互動時間愈來愈自然。",
        "Weeks 5–6: Children learned to set bowls gently and wait for Mochi to step closer.",
      ],
    ],
    dailyLife: [
      "現在每天晚飯後，全家會一起散步二十分鐘；讀繪本時米糕會安靜趴在書櫃旁，每半年也固定帶去健檢追蹤關節。",
      "After dinner, the family enjoys a 20-minute stroll together. Mochi lounges beside the bookshelf during story time and keeps a steady semi-annual vet check-up routine.",
    ],
    paragraphs: [
      [
        "吳家原本擔心孩子太活潑會嚇到熟齡犬，但見面時米糕溫和的步調讓夫妻倆決定好好規劃空間。領養前三天，他們先把防滑地墊和專屬休息區鋪好。",
        "The Wus worried energetic kids might overwhelm a senior dog, so they laid down non-slip mats and a protected rest corner before bringing Mochi home.",
      ],
      [
        "前兩週，米糕每天都會確認休息區是不是「真的沒人吵」。只要牠走回墊子，大人就會溫柔提醒孩子揮揮手就好，把空間還給牠。",
        "During the first two weeks, Mochi tested whether his mat stayed peaceful. Whenever he stepped onto it, the parents reminded the kids to wave instead of following.",
      ],
      [
        "一個多月後，米糕開始在客廳鋪故事書時主動把頭靠在沙發邊。孩子也學到一件重要的事：真正的喜歡，是懂得尊重毛孩想休息的時候。",
        "Six weeks later, Mochi began wandering over during picture-book time on his own—showing the children that caring means respecting quiet boundaries.",
      ],
    ],
    takeaway: [
      "替毛孩劃出一塊絕對安靜的休息區，能大幅降低家庭互動與幼兒相處的壓力。",
      "A protected quiet zone makes family life calmer for both pets and children.",
    ],
  },
  {
    id: "sesame-brush",
    species: "CAT",
    art: "brush",
    title: [
      "芝麻的梳毛與陽台安全網",
      "Sesame, brushing time, and the balcony net",
    ],
    timeline: ["交接後第 1–6 週", "Weeks 1–6 after handoff"],
    adopter: ["許先生（虛構示範）", "Mr. Hsu (fictional demo)"],
    petName: ["芝麻 · 長毛黑灰貓", "Sesame · Long-haired cat"],
    summary: [
      "為了迎接掉毛量大的芝麻，許先生先完成窗戶防墜網，再從每天兩分鐘的輕柔梳毛練習起，六週後週日早晨變成兩人最期待的保養時光。",
      "Ahead of bringing long-haired Sesame home, Mr. Hsu installed window safety screens and built up from two-minute brushing sessions to relaxed Sunday grooming.",
    ],
    adjustment: [
      [
        "入住前：先安裝陽台與氣窗防墜網，備齊空氣清淨機與寬齒排梳。",
        "Before move-in: Fitted window safety screens and prepared a wide-tooth comb and air purifier.",
      ],
      [
        "第 1–3 週：每次只梳兩分鐘、避開敏感肚子，結束就立刻給小零食鼓勵。",
        "Weeks 1–3: Brushed for just two minutes at a time, skipping the tummy and ending with a treat.",
      ],
      [
        "第 4–6 週：搭配每週清潔與每季健檢筆記，將換毛季打結狀況降到最低。",
        "Weeks 4–6: Paired steady weekly brushing with a care log to prevent mats during shedding season.",
      ],
    ],
    dailyLife: [
      "每個週日早上，許先生泡完茶一拿出木梳，芝麻就會主動走過來轉圈坐下；陽台安全網旁也放了一張矮凳，讓牠能放心吹風看雲。",
      "Every Sunday morning when the wooden comb comes out, Sesame trots over and sits ready. Next to the screened balcony sits a low stool where he watches clouds roll past.",
    ],
    paragraphs: [
      [
        "第一次養長毛貓，許先生在填寫配對問卷時最擔心的就是掉毛與打結。中途站提醒他，關鍵不是一次梳很久，而是把梳毛變成輕鬆的小習慣。",
        "As a first-time long-haired cat adopter, Mr. Hsu worried most about shedding and mats. The foster caregiver suggested short, calm sessions instead of long marathons.",
      ],
      [
        "頭兩週芝麻只要聽到梳子拿起來就會甩尾巴走開。許先生改先讓牠聞梳子、輕輕刷兩下臉頰就停手，三天後芝麻居然自己把下巴靠過來。",
        "At first Sesame flicked his tail and walked off whenever the comb appeared. Mr. Hsu switched to two gentle strokes on the cheek, and three days later Sesame leaned in himself.",
      ],
      [
        "第六週整理完毛髮後，許先生把一疊整齊的毛球拍下來留作紀念。他發現做好防墜安全與日常清潔準備後，照護其實沒有想像中難。",
        "After six weeks, grooming felt effortless—and Mr. Hsu realized careful prep made daily life with a long-haired cat far calmer than expected.",
      ],
    ],
    takeaway: [
      "把防墜網、梳毛節奏與健檢紀錄提前準備好，能讓長毛毛孩更快適應安心生活。",
      "Installing safety screens early and easing into grooming keeps care stress-free.",
    ],
  },
];
