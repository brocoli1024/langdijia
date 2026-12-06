import { label } from "@/features/adoption/labels";
import { display } from "./display";

// Older notifications store both languages in one field. Only split known
// system formats, never arbitrary member comments.
export function noticeTitle(title: string, en: boolean) {
  const pair = title.match(/^(.+) (?:·|\/) ([A-Z][A-Za-z -]+)$/);
  if (!pair) return display(title, en);
  if (!en) return pair[1];
  const pet = pair[1].match(/^(.+) 的(?:生活相簿|照護提醒)$/);
  return pet ? display(pet[1], true) + " · " + pair[2] : pair[2];
}
export function noticeBody(text: string, en: boolean) {
  const status = text.match(/^(.+) · ([A-Z_]+)$/);
  if (status)
    return (
      display(status[1], en) + " · " + label(status[2], en ? "en" : "zh-TW")
    );
  const split = text.lastIndexOf("。 ");
  if (split < 0) return display(text, en);
  const zh = text.slice(0, split + 1),
    english = text.slice(split + 2);
  if (!en) return zh;
  if (english === "Your scheduled adoption check-in is ready.")
    return "Your check-in is due. Share an update at /me/followups.";
  if (english === "A new request is ready to review.")
    return "Review the new help request at /shelter/followups.";
  return english.replace(/ checklist:$/, " checklist");
}

export function checkinPath(message: string) {
  return message.match(/(?:^|\s)(\/me\/followups#report-[\w-]+)$/)?.[1];
}
