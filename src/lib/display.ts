const labels: Record<string, string> = {
  青年: "Young",
  熟齡: "Senior",
  低: "Low",
  中: "Medium",
  高: "High",
  "指定毛孩已離所，款項已轉入原收容所動物基金。":
    "The selected pet has left the shelter. Your donation was transferred to the same shelter’s animal fund.",
  不限: "Any purpose",
  飼料: "Food",
  醫療: "Veterinary care",
  絕育與疫苗: "Spaying, neutering and vaccinations",
  住宿與日用品: "Housing and daily supplies",
  台北市: "Taipei City",
  新北市: "New Taipei City",
  桃園市: "Taoyuan City",
  台中市: "Taichung City",
  台南市: "Tainan City",
  高雄市: "Kaohsiung City",
  基隆市: "Keelung City",
  新竹市: "Hsinchu City",
  嘉義市: "Chiayi City",
  新竹縣: "Hsinchu County",
  苗栗縣: "Miaoli County",
  彰化縣: "Changhua County",
  南投縣: "Nantou County",
  雲林縣: "Yunlin County",
  嘉義縣: "Chiayi County",
  屏東縣: "Pingtung County",
  宜蘭縣: "Yilan County",
  花蓮縣: "Hualien County",
  台東縣: "Taitung County",
  澎湖縣: "Penghu County",
  金門縣: "Kinmen County",
  連江縣: "Lienchiang County",
  木棉小屋: "Kapok Cottage",
  山邊動物之家: "Hillside Animal Home",
  暖日中途站: "Sunny Foster Home",
  港灣毛孩之家: "Harbor Pet Haven",
  山海小院: "Mountain and Sea Shelter",
  米克斯: "Mixed breed",
  台灣米克斯: "Taiwanese mixed breed",
  英國短毛貓: "British Shorthair",
  美國短毛貓: "American Shorthair",
  布偶貓: "Ragdoll",
  波斯貓: "Persian",
  暹羅貓: "Siamese",
  孟加拉貓: "Bengal",
  柴犬: "Shiba Inu",
  黃金獵犬: "Golden Retriever",
  拉布拉多: "Labrador Retriever",
  柯基: "Corgi",
  貴賓犬: "Poodle",
  法國鬥牛犬: "French Bulldog",
  比熊犬: "Bichon Frise",
  橘色: "Orange",
  灰色: "Gray",
  黑色: "Black",
  奶油: "Cream",
  白色: "White",
  棕色: "Brown",
  虎斑: "Tabby",
  純色: "Solid",
  乳牛: "Black and white",
  重點色: "Colorpoint",
  斑點: "Spotted",
  雙色: "Bicolor",
  長毛: "Long-haired",
  短毛: "Short-haired",
  未知: "Unknown",
  未提供: "Not provided",
  其他: "Other",
  公: "Male",
  母: "Female",
  貓: "Cat",
  狗: "Dog",
  小型: "Small",
  中型: "Medium",
  大型: "Large",
  幼年: "Young",
  成年: "Adult",
  高齡: "Senior",
  家貓: "Domestic cat",
  東方: "Oriental",
  本土犬: "Native dog",
  尖嘴犬: "Spitz",
  尋回犬: "Retriever",
  牧羊犬: "Herding dog",
  伴侶犬: "Companion dog",
  捐款轉撥: "Donation reallocated",
};
const names: Record<string, string> = {
  小栗: "Xiao Li",
  阿福: "A Fu",
  芝麻: "Zhi Ma",
  咪醬: "Mi Jiang",
  奶茶: "Nai Cha",
  豆花: "Dou Hua",
  小墨: "Xiao Mo",
  柚子: "You Zi",
  麻糬: "Ma Shu",
  栗子: "Li Zi",
  小麥: "Xiao Mai",
  可可: "Ke Ke",
  布丁: "Bu Ding",
  小島: "Xiao Dao",
  米糕: "Mi Gao",
  芋圓: "Yu Yuan",
  拿鐵: "Na Tie",
  冬瓜: "Dong Gua",
  松露: "Song Lu",
  奇奇: "Qi Qi",
  斑斑: "Ban Ban",
  米粒: "Mi Li",
  咚咚: "Dong Dong",
  露露: "Lu Lu",
};
const suffix: Record<string, string> = {
  "": "",
  仔: "Zai",
  寶: "Bao",
  丸: "Wan",
  糖: "Tang",
  醬: "Jiang",
  兒: "Er",
  豆: "Dou",
  球: "Qiu",
  果: "Guo",
};
const stories = [
  [
    "喜歡跟著你探索新玩具，玩累了就在窗邊歇一會兒。",
    "loves exploring new toys with you and resting by the window after playtime.",
  ],
  [
    "喜歡在安靜的角落陪伴你，熟悉後會主動靠近打招呼。",
    "enjoys quiet moments by your side and will come over to say hello once you get to know each other.",
  ],
];
export function display(value: string, en: boolean): string {
  if (!en || !value) return value;
  const key = value.replace(/^臺/, "台");
  if (Object.hasOwn(labels, key)) return labels[key];
  const base = value.slice(0, 2),
    end = value.slice(2);
  if (Object.hasOwn(names, base) && Object.hasOwn(suffix, end))
    return (
      [names[base], suffix[end]].filter(Boolean).join(" ") + " (" + value + ")"
    );
  for (const [zh, english] of stories) {
    if (value.endsWith(zh)) {
      const name = value.slice(0, -zh.length);
      if (
        Object.hasOwn(names, name.slice(0, 2)) &&
        Object.hasOwn(suffix, name.slice(2))
      )
        return display(name, true) + " " + english;
    }
  }
  return value;
}
export function ageLabel(months: number, en: boolean) {
  const y = Math.floor(months / 12),
    m = months % 12;
  if (!en) {
    if (!y) return `${m} 個月`;
    return m ? `${y} 歲 ${m} 個月` : `${y} 歲`;
  }
  return [
    y ? y + (y === 1 ? " year" : " years") : "",
    m || !y ? m + (m === 1 ? " month" : " months") : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function accountName(id: string, name: string, en: boolean) {
  if (!en) return name;
  const alias: Record<string, string> = {
    "demo-adopter": "Xiao He",
    "demo-staff": "Kapok caregiver",
    "demo-admin": "Administrator",
  };
  return Object.hasOwn(alias, id) ? alias[id] + " (" + name + ")" : name;
}
export function reasonLabel(token: string, en: boolean) {
  const at = token.indexOf("=");
  if (at < 0) return display(token, en);
  const field = token.slice(0, at),
    value = token.slice(at + 1);
  const levels: Record<string, string> = {
    活力: "Energy",
    親人: "Sociability",
  };
  if (Object.hasOwn(levels, field))
    return (en ? levels[field] + ": " : field + "：") + display(value, en);
  const codes: Record<string, [string, string]> = {
    CAT: ["貓", "Cat"],
    DOG: ["狗", "Dog"],
    M: ["中型", "Medium"],
    S: ["小型", "Small"],
    L: ["大型", "Large"],
  };
  if (field === "性別" && ["M", "F"].includes(value))
    return display(value === "M" ? "公" : "母", en);
  if (Object.hasOwn(codes, value)) return codes[value][en ? 1 : 0];
  return display(value, en);
}
