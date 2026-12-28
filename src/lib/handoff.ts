import { z } from "zod";

export type HandoffRole = "rehomer" | "adopter";

export interface HandoffMessage {
  id: string;
  role: HandoffRole;
  body: string;
  sentAt: string;
}

export interface HandoffSchedule {
  scheduledAt: string;
  location: string;
  updatedAt: string;
  updatedBy: HandoffRole;
}

export interface HandoffConfirmations {
  rehomerConfirmedAt: string | null;
  adopterConfirmedAt: string | null;
}

export interface HandoffPlan {
  schedule: HandoffSchedule | null;
  messages: HandoffMessage[];
  confirmations: HandoffConfirmations;
}

export const HANDOFF_MESSAGE_MAX = 500;
export const HANDOFF_LOCATION_MAX = 200;
export const MAX_HANDOFF_MESSAGES = 30;
const TAIPEI_OFFSET_MS = 8 * 3_600_000;

export const handoffMessageSchema = z
  .string()
  .trim()
  .min(1)
  .max(HANDOFF_MESSAGE_MAX);

export const handoffLocationSchema = z
  .string()
  .trim()
  .min(1)
  .max(HANDOFF_LOCATION_MAX);

export const handoffRevisionSchema = z.coerce
  .number()
  .int()
  .min(0)
  .max(1_000_000);

export function emptyHandoffPlan(): HandoffPlan {
  return {
    schedule: null,
    messages: [],
    confirmations: {
      rehomerConfirmedAt: null,
      adopterConfirmedAt: null,
    },
  };
}

function isIsoDateString(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isHandoffRole(value: unknown): value is HandoffRole {
  return value === "rehomer" || value === "adopter";
}

export function parseHandoffPlan(raw: unknown): HandoffPlan {
  if (!raw || typeof raw !== "object") return emptyHandoffPlan();
  const obj = raw as Record<string, unknown>;

  let schedule: HandoffSchedule | null = null;
  if (obj.schedule && typeof obj.schedule === "object") {
    const s = obj.schedule as Record<string, unknown>;
    if (
      isIsoDateString(s.scheduledAt) &&
      typeof s.location === "string" &&
      s.location.trim().length > 0 &&
      isIsoDateString(s.updatedAt) &&
      isHandoffRole(s.updatedBy)
    ) {
      schedule = {
        scheduledAt: new Date(s.scheduledAt).toISOString(),
        location: s.location.trim().slice(0, HANDOFF_LOCATION_MAX),
        updatedAt: new Date(s.updatedAt).toISOString(),
        updatedBy: s.updatedBy,
      };
    }
  }

  const messages: HandoffMessage[] = [];
  if (Array.isArray(obj.messages)) {
    for (const item of obj.messages) {
      if (!item || typeof item !== "object") continue;
      const m = item as Record<string, unknown>;
      if (
        typeof m.id === "string" &&
        m.id.length > 0 &&
        isHandoffRole(m.role) &&
        typeof m.body === "string" &&
        m.body.trim().length > 0 &&
        isIsoDateString(m.sentAt)
      ) {
        messages.push({
          id: m.id.slice(0, 80),
          role: m.role,
          body: m.body.trim().slice(0, HANDOFF_MESSAGE_MAX),
          sentAt: new Date(m.sentAt).toISOString(),
        });
      }
    }
  }

  const confRaw =
    obj.confirmations && typeof obj.confirmations === "object"
      ? (obj.confirmations as Record<string, unknown>)
      : {};

  return {
    schedule,
    messages: messages.slice(-MAX_HANDOFF_MESSAGES),
    confirmations: {
      rehomerConfirmedAt: isIsoDateString(confRaw.rehomerConfirmedAt)
        ? new Date(confRaw.rehomerConfirmedAt).toISOString()
        : null,
      adopterConfirmedAt: isIsoDateString(confRaw.adopterConfirmedAt)
        ? new Date(confRaw.adopterConfirmedAt).toISOString()
        : null,
    },
  };
}

export function taipeiLocalToUtcIso(local: string): string | null {
  const trimmed = local.trim();
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (
    year < 2000 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return null;
  }

  return new Date(check.getTime() - TAIPEI_OFFSET_MS).toISOString();
}

export function utcIsoToTaipeiLocal(iso: string | null | undefined): string {
  if (!iso || !isIsoDateString(iso)) return "";
  const shifted = new Date(Date.parse(iso) + TAIPEI_OFFSET_MS);
  return shifted.toISOString().slice(0, 16);
}

export function formatTaipeiDateTime(iso: string, en: boolean): string {
  if (!isIsoDateString(iso)) return "—";
  return new Intl.DateTimeFormat(en ? "en" : "zh-TW", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Taipei",
  }).format(new Date(iso));
}

export function canConfirmHandoffTime(
  schedule: HandoffSchedule | null,
  now = new Date(),
): boolean {
  if (!schedule || !isIsoDateString(schedule.scheduledAt)) return false;
  return Date.parse(schedule.scheduledAt) <= now.getTime();
}

export function isHandoffErrorCode(code: string | undefined): boolean {
  return Boolean(
    code &&
      [
        "stale",
        "too_early",
        "no_schedule",
        "already_confirmed",
        "invalid",
        "unauthorized",
        "unavailable",
      ].includes(code),
  );
}

export function handoffFeedbackText(
  code: string | undefined,
  en: boolean,
): string | null {
  if (!code) return null;
  const messages: Record<string, [string, string]> = {
    message_saved: ["訊息已傳送給對方。", "Message sent."],
    schedule_saved: [
      "已更新交接時間與地點，雙方需重新確認交接。",
      "Handoff time and place updated. Both sides must confirm again.",
    ],
    confirmed: [
      "已記錄你的確認，待對方確認後完成交接。",
      "Your confirmation is saved. Waiting for the other party to confirm.",
    ],
    completed: [
      "雙方已確認完成交接，領養後近況追蹤已啟動。",
      "Both sides confirmed the handoff. Post-adoption check-ins have started.",
    ],
    stale: [
      "交接資料已被更新，請重新整理後再送出。",
      "This handoff plan was updated. Please reload and try again.",
    ],
    too_early: [
      "尚未到達預約的交接時間，時間到了再確認完成。",
      "The scheduled handoff time has not arrived yet.",
    ],
    no_schedule: [
      "尚未安排交接時間與地點，請由送養人先預約。",
      "Schedule the handoff time and location before confirming.",
    ],
    already_confirmed: [
      "你已經確認過這次交接。",
      "You have already confirmed this handoff.",
    ],
    invalid: [
      "輸入內容格式不正確或超出字數限制，請確認後重試。",
      "Check the input format and length, then try again.",
    ],
    unauthorized: [
      "你沒有權限執行這個操作。",
      "You do not have permission to perform this action.",
    ],
    unavailable: [
      "此案件目前無法進行交接操作。",
      "This case is no longer open for handoff updates.",
    ],
  };
  const pair = messages[code];
  if (!pair) return null;
  return en ? pair[1] : pair[0];
}
