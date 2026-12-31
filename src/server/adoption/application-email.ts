import {
  emitGasEmailWarning,
  escapeHtml,
  formatTaipeiDate,
  isValidGasNotificationId,
  sanitizePetNameForEmail,
  sendGasEmail,
  type FollowupEmailConfigResult,
  type FollowupEmailLimiter,
  type FollowupEmailRecipient,
  type FollowupEmailSendResult,
  type GasEmailWarning,
} from "./followup-email";

export const APPLICATION_EMAIL_STATUSES = [
  "IN_REVIEW",
  "NEED_INFO",
  "HOME_VISIT",
  "APPROVED",
  "REJECTED",
] as const;

export const APPLICATION_EMAIL_URGENT_STATUSES = [
  "NEED_INFO",
  "APPROVED",
  "REJECTED",
] as const;

export const APPLICATION_EMAIL_NORMAL_STATUSES = [
  "IN_REVIEW",
  "HOME_VISIT",
] as const;

export const APPLICATION_EMAIL_NORMAL_INTERVAL_MS = 10 * 60 * 1000;

export type ApplicationEmailStatus =
  (typeof APPLICATION_EMAIL_STATUSES)[number];

export type ApplicationEmailFormat = "text" | "multipart";

export interface ApplicationStatusEmailRecipient extends FollowupEmailRecipient {
  name?: string | null;
  nickname?: string | null;
}

export interface ApplicationStatusEmailContext {
  kind: "application_status";
  status: ApplicationEmailStatus;
  petName: string;
  applicationId?: string;
  submittedAt?: Date | null;
  recipientName?: string | null;
}

export interface SendApplicationStatusEmailOptions {
  config: Extract<FollowupEmailConfigResult, { status: "ready" }>;
  notificationId: string;
  user: ApplicationStatusEmailRecipient;
  context: ApplicationStatusEmailContext;
  format?: ApplicationEmailFormat;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limiter?: FollowupEmailLimiter;
  onWarn?: (warning: GasEmailWarning) => void;
}

interface StatusCopy {
  subject: (safePetName: string | null) => string;
  summary: (petName: string, submittedDate: string | null) => string;
  closing: string;
}

interface LocaleChrome {
  lang: "zh-Hant" | "en";
  greeting: (safeName: string | null) => string;
  signOff: string;
}

const MAX_SAFE_RECIPIENT_NAME_LENGTH = 24;
const UNSAFE_APPLICATION_CONTROL_PATTERN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const UNSAFE_APPLICATION_UNICODE_DOMAIN_PATTERN =
  /[\p{L}\p{N}-]+(?:[.。｡][\p{L}\p{N}-]+)+|(?:^|\s)[.。｡][\p{L}\p{N}-]+|\bxn--/iu;
const UNSAFE_APPLICATION_PHONE_PATTERN = /(?:\d[\s\-_–—−()+./·・]*){6,}/;
const UNSAFE_APPLICATION_PUNCTUATION_PATTERN = /[:;]/;

const LOCALE_CHROME: Readonly<Record<"zh" | "en", LocaleChrome>> = {
  zh: {
    lang: "zh-Hant",
    greeting: (safeName) => (safeName ? `${safeName} 您好，` : "您好，"),
    signOff: "浪抵家 領養關懷中心",
  },
  en: {
    lang: "en",
    greeting: (safeName) => (safeName ? `Hello ${safeName},` : "Hello,"),
    signOff: "LangDiJia Adoption Care",
  },
};

const STATUS_COPY: Readonly<
  Record<ApplicationEmailStatus, { zh: StatusCopy; en: StatusCopy }>
> = {
  IN_REVIEW: {
    zh: {
      subject: (petName) =>
        petName
          ? `浪抵家｜${petName} 領養申請已開始審核`
          : "浪抵家｜領養申請已開始審核",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `收容與送養團隊已收到並開始閱讀您於 ${submittedDate} 送出的 ${petName} 領養申請。目前無須補充其他資料，有新進展會再通知您。`
          : `收容與送養團隊已開始閱讀您領養 ${petName} 的申請資料。目前無須補充其他資料，有新進展會再通知您。`,
      closing: "想隨時查看審核進度，可前往浪抵家的「我的帳戶」→「領養進度」。",
    },
    en: {
      subject: (petName) =>
        petName
          ? `LangDiJia | ${petName} adoption application in review`
          : "LangDiJia | Adoption application in review",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `The rehoming team has started reviewing your ${petName} adoption application submitted on ${submittedDate}. Nothing else is needed from you right now, and we will update you when there is news.`
          : `The rehoming team has started reviewing your application to adopt ${petName}. Nothing else is needed from you right now, and we will update you when there is news.`,
      closing:
        "Whenever you want to check progress, open My account → Applications in LangDiJia.",
    },
  },
  NEED_INFO: {
    zh: {
      subject: (petName) =>
        petName
          ? `浪抵家｜${petName} 領養申請待補件`
          : "浪抵家｜領養申請待補件",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `您在 ${submittedDate} 送出的 ${petName} 領養申請，目前進度為「請補件」。`
          : `您送出的 ${petName} 領養申請，目前進度為「請補件」。`,
      closing:
        "請到浪抵家的「我的帳戶」→「領養進度」查看送養方的說明，在「補充資料」欄填寫回覆，按「送出補件」。請勿直接回信提供個人資料。",
    },
    en: {
      subject: (petName) =>
        petName
          ? `LangDiJia | ${petName} adoption application information requested`
          : "LangDiJia | Adoption application information requested",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `Your adoption application for ${petName} submitted on ${submittedDate} is now marked as Information requested.`
          : `Your adoption application for ${petName} is now marked as Information requested.`,
      closing:
        "Please open My account → Applications in LangDiJia to review the message from the rehoming party, enter your reply in the Additional information field, and select Send information. Please do not reply to this email with personal information.",
    },
  },
  HOME_VISIT: {
    zh: {
      subject: (petName) =>
        petName
          ? `浪抵家｜${petName} 領養申請進入家訪階段`
          : "浪抵家｜領養申請進入家訪階段",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `您於 ${submittedDate} 送出的 ${petName} 領養申請已推進至家訪階段。家訪時間與方式仍待雙方協調，請與送養方確認方便的時段。`
          : `您領養 ${petName} 的申請已推進至家訪階段。家訪時間與方式仍待雙方協調，請與送養方確認方便的時段。`,
      closing: "後續安排與紀錄都整理在浪抵家的「我的帳戶」→「領養進度」。",
    },
    en: {
      subject: (petName) =>
        petName
          ? `LangDiJia | ${petName} adoption application moved to home visit`
          : "LangDiJia | Adoption application moved to home visit",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `Your ${petName} adoption application submitted on ${submittedDate} has moved into the home visit stage. Scheduling is still open, so please coordinate a suitable time with the rehoming party.`
          : `Your application to adopt ${petName} has moved into the home visit stage. Scheduling is still open, so please coordinate a suitable time with the rehoming party.`,
      closing:
        "You can follow the latest arrangements anytime under My account → Applications in LangDiJia.",
    },
  },
  APPROVED: {
    zh: {
      subject: (petName) =>
        petName
          ? `浪抵家｜${petName} 領養申請已核准`
          : "浪抵家｜領養申請已核准",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `恭喜您，您於 ${submittedDate} 送出的 ${petName} 領養申請已獲核准。接下來的交接時間與方式仍需與送養方共同安排。`
          : `恭喜您，您領養 ${petName} 的申請已獲核准。接下來的交接時間與方式仍需與送養方共同安排。`,
      closing: "請至浪抵家的「我的帳戶」→「領養進度」確認後續交接步驟。",
    },
    en: {
      subject: (petName) =>
        petName
          ? `LangDiJia | ${petName} adoption application approved`
          : "LangDiJia | Adoption application approved",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `Congratulations, your ${petName} adoption application submitted on ${submittedDate} has been approved. Handoff timing and details still need to be arranged with the rehoming party.`
          : `Congratulations, your application to adopt ${petName} has been approved. Handoff timing and details still need to be arranged with the rehoming party.`,
      closing:
        "Open My account → Applications in LangDiJia to coordinate the next handoff steps.",
    },
  },
  REJECTED: {
    zh: {
      subject: (petName) =>
        petName
          ? `浪抵家｜${petName} 領養申請未通過`
          : "浪抵家｜領養申請未通過",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `謝謝您於 ${submittedDate} 提出申請，願意給 ${petName} 一個家的機會。很遺憾這次並未通過審核，衷心祝福您未來遇見合適的夥伴。`
          : `謝謝您提出申請，願意給 ${petName} 一個家的機會。很遺憾這次並未通過審核，衷心祝福您未來遇見合適的夥伴。`,
      closing: "審核結果已同步更新於浪抵家的「我的帳戶」→「領養進度」。",
    },
    en: {
      subject: (petName) =>
        petName
          ? `LangDiJia | ${petName} adoption application not approved`
          : "LangDiJia | Adoption application not approved",
      summary: (petName, submittedDate) =>
        submittedDate
          ? `Thank you for applying on ${submittedDate} and offering ${petName} a home. We are sorry to share that this application was not approved, and we appreciate your care for animals.`
          : `Thank you for offering ${petName} a home. We are sorry to share that this application was not approved, and we appreciate your care for animals.`,
      closing:
        "The updated result is available in My account → Applications in LangDiJia.",
    },
  },
};

export function readApplicationEmailFormat(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ApplicationEmailFormat {
  const raw = env.APPLICATION_EMAIL_FORMAT;
  if (typeof raw !== "string") return "text";
  return raw.trim().toLowerCase() === "multipart" ? "multipart" : "text";
}

export function isUrgentApplicationEmailStatus(
  status: ApplicationEmailStatus,
): boolean {
  return (APPLICATION_EMAIL_URGENT_STATUSES as readonly string[]).includes(
    status,
  );
}

export function getApplicationEmailPriority(
  status: ApplicationEmailStatus,
): 0 | 1 {
  return isUrgentApplicationEmailStatus(status) ? 1 : 0;
}

function sanitizeSafeEmailLabel(
  rawValue: unknown,
  maxLength: number,
): string | null {
  if (typeof rawValue !== "string") return null;
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(rawValue)) return null;
  const normalized = rawValue.normalize("NFKC");
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(normalized)) return null;
  const normalizedCleaned = normalized.replace(/\s+/g, " ").trim();
  if (!normalizedCleaned) return null;
  if (
    UNSAFE_APPLICATION_PUNCTUATION_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_UNICODE_DOMAIN_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_PHONE_PATTERN.test(normalizedCleaned)
  ) {
    return null;
  }
  const sentinel = "__UNSAFE_FALLBACK__";
  const sanitized = sanitizePetNameForEmail(rawValue, false);
  if (sanitized === "毛孩" && rawValue.trim() !== "毛孩") return null;
  if (!sanitized || sanitized === sentinel) return null;
  const shortened = Array.from(sanitized)
    .slice(0, maxLength)
    .join("")
    .trim();
  return shortened || null;
}

function sanitizeApplicationPetName(
  rawPetName: unknown,
  isEn: boolean,
): string | null {
  if (typeof rawPetName !== "string") return null;
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(rawPetName)) return null;
  const normalized = rawPetName.normalize("NFKC");
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(normalized)) return null;
  const normalizedCleaned = normalized.replace(/\s+/g, " ").trim();
  if (!normalizedCleaned) return null;
  if (
    UNSAFE_APPLICATION_PUNCTUATION_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_UNICODE_DOMAIN_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_PHONE_PATTERN.test(normalizedCleaned)
  ) {
    return null;
  }
  const rawCleaned = rawPetName.replace(/\s+/g, " ").trim();
  const sanitized = sanitizePetNameForEmail(rawPetName, isEn);
  if (!isEn && sanitized === "毛孩" && rawCleaned !== "毛孩") return null;
  if (isEn && sanitized === "your pet") return null;
  return sanitized || null;
}

export function sanitizeRecipientGreetingName(
  rawNickname: unknown,
  rawName?: unknown,
): string | null {
  const safeNickname = sanitizeSafeEmailLabel(
    rawNickname,
    MAX_SAFE_RECIPIENT_NAME_LENGTH,
  );
  if (safeNickname) return safeNickname;
  return sanitizeSafeEmailLabel(rawName, MAX_SAFE_RECIPIENT_NAME_LENGTH);
}

function formatOptionalSubmittedDate(
  submittedAt: Date | null | undefined,
): string | null {
  if (!(submittedAt instanceof Date)) return null;
  if (!Number.isFinite(submittedAt.getTime())) return null;
  return formatTaipeiDate(submittedAt);
}

export function isApplicationEmailStatus(
  value: unknown,
): value is ApplicationEmailStatus {
  return (
    typeof value === "string" &&
    (APPLICATION_EMAIL_STATUSES as readonly string[]).includes(value)
  );
}

export function isValidApplicationStatusContext(
  context: ApplicationStatusEmailContext,
): boolean {
  return (
    context.kind === "application_status" &&
    isApplicationEmailStatus(context.status)
  );
}

export function renderApplicationStatusEmail(params: {
  locale: string;
  context: ApplicationStatusEmailContext;
  format?: ApplicationEmailFormat;
  recipientNickname?: string | null;
  recipientName?: string | null;
}): { subject: string; text: string; html?: string } {
  const {
    locale,
    context,
    format = "text",
    recipientNickname,
    recipientName,
  } = params;
  if (!isValidApplicationStatusContext(context)) {
    throw new RangeError("Invalid application email status");
  }
  const isEn =
    typeof locale === "string" && locale.toLowerCase().startsWith("en");
  const langKey = isEn ? "en" : "zh";
  const chrome = LOCALE_CHROME[langKey];
  const copy = STATUS_COPY[context.status][langKey];
  const safeSubjectPetName = sanitizeApplicationPetName(context.petName, isEn);
  const safePetName = safeSubjectPetName ?? (isEn ? "the pet" : "毛孩");
  const subject = copy.subject(safeSubjectPetName);
  const safeRecipient = sanitizeRecipientGreetingName(
    recipientNickname ?? context.recipientName,
    recipientName,
  );
  const submittedDate = formatOptionalSubmittedDate(context.submittedAt);

  const paragraphs: readonly string[] = [
    chrome.greeting(safeRecipient),
    copy.summary(safePetName, submittedDate),
    copy.closing,
    chrome.signOff,
  ];

  const text = paragraphs.join("\n\n");
  if (format !== "multipart") {
    return { subject, text };
  }

  const html = [
    `<!doctype html><html lang="${chrome.lang}"><head><meta charset="utf-8" /></head><body>`,
    ...paragraphs.map((line) => `<p>${escapeHtml(line)}</p>`),
    "</body></html>",
  ].join("");

  return { subject, text, html };
}

export async function sendApplicationStatusEmail(
  options: SendApplicationStatusEmailOptions,
): Promise<FollowupEmailSendResult> {
  const {
    config,
    notificationId,
    user,
    context,
    format = readApplicationEmailFormat(process.env),
    fetchImpl,
    timeoutMs,
    now,
    sleep,
    limiter,
    onWarn = emitGasEmailWarning,
  } = options;

  if (!isValidGasNotificationId(notificationId)) {
    onWarn({
      event: "application_email_skipped",
      reason: "invalid_notification_id",
    });
    return { ok: false, skipped: true, reason: "invalid_notification_id" };
  }

  if (!isValidApplicationStatusContext(context)) {
    onWarn({ event: "application_email_skipped", reason: "invalid_context" });
    return { ok: false, skipped: true, reason: "invalid_context" };
  }

  return sendGasEmail({
    eventPrefix: "application_email",
    config,
    notificationId,
    user,
    render: () =>
      renderApplicationStatusEmail({
        locale: user.locale,
        context,
        format,
        recipientNickname: user.nickname,
        recipientName: user.name,
      }),
    fetchImpl,
    timeoutMs,
    now,
    sleep,
    limiter,
    onWarn,
  });
}
