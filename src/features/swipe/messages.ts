import zh from "../../../messages/discovery.zh-TW.json";
import en from "../../../messages/discovery.en.json";

const extraZh = {
  superHint:
    "★ 超級喜歡（上滑或 ↑ 鍵）會以 2 倍權重影響推薦，並在喜歡紀錄標星，不會自動收藏。",
  superLiked: "剛剛超級喜歡了",
  superLikedNote: "已提高相似毛孩的推薦權重，如需收藏請點下方按鈕。",
  allLikes: "全部喜歡",
  superOnly: "只看超級喜歡",
  superBadge: "超級喜歡",
  emptySuper: "還沒有超級喜歡的毛孩。",
};

const extraEn = {
  superHint:
    "★ Super like (swipe up or ↑ key) counts 2× toward recommendations and stars the pet in your history, without auto-saving to favorites.",
  superLiked: "You super liked",
  superLikedNote:
    "Boosted similar companions in your feed. Use the button below to save to favorites.",
  allLikes: "All likes",
  superOnly: "Super likes only",
  superBadge: "Super like",
  emptySuper: "No super likes yet.",
};

const fullZh = { ...zh, ...extraZh };
const fullEn = { ...en, ...extraEn };

export function swipeText(english: boolean) {
  return english ? fullEn : fullZh;
}
export type SwipeText = typeof fullZh;
