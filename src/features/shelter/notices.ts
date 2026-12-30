export const SHELTER_NOTICE_CODES = {
  "pet-forbidden": {
    tone: "alert",
    zh: "您沒有權限修改此毛孩。",
    en: "You do not have permission to edit this pet.",
  },
  "application-forbidden": {
    tone: "alert",
    zh: "您沒有權限審核此申請。",
    en: "You do not have permission to review this application.",
  },
  "application-stale": {
    tone: "status",
    zh: "此申請狀態已更新或已處理，請檢視最新內容。",
    en: "This application was already updated or processed. Please review the latest status.",
  },
  "application-conflict": {
    tone: "status",
    zh: "此申請同時有其他異動，請確認最新狀態後再試。",
    en: "This application changed concurrently. Please check the latest status and try again.",
  },
} as const;

export type ShelterNoticeCode = keyof typeof SHELTER_NOTICE_CODES;

export function parseShelterNotice(value: string | undefined) {
  if (!value || !Object.hasOwn(SHELTER_NOTICE_CODES, value)) return null;
  return SHELTER_NOTICE_CODES[value as ShelterNoticeCode];
}
