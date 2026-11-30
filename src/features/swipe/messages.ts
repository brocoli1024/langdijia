import zh from "../../../messages/discovery.zh-TW.json";
import en from "../../../messages/discovery.en.json";
export function swipeText(english: boolean) {
  return english ? en : zh;
}
export type SwipeText = typeof zh;
