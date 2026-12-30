import {
  emitGasEmailWarning,
  escapeHtml,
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

export type ApplicationEmailStatus =
  (typeof APPLICATION_EMAIL_STATUSES)[number];

export interface ApplicationStatusEmailContext {
  kind: "application_status";
  status: ApplicationEmailStatus;
  petName: string;
}

export interface SendApplicationStatusEmailOptions {
  config: Extract<FollowupEmailConfigResult, { status: "ready" }>;
  notificationId: string;
  user: FollowupEmailRecipient;
  context: ApplicationStatusEmailContext;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limiter?: FollowupEmailLimiter;
  onWarn?: (warning: GasEmailWarning) => void;
}

interface StatusCopy {
  subject: string;
  summary: (petName: string) => string;
}

interface LocaleChrome {
  lang: "zh-Hant" | "en";
  greetingLine: string;
  manualGuide: string;
  signOff: string;
}

const UNSAFE_APPLICATION_CONTROL_PATTERN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const UNSAFE_APPLICATION_UNICODE_DOMAIN_PATTERN =
  /[\p{L}\p{N}-]+(?:[.。｡][\p{L}\p{N}-]+)+|(?:^|\s)[.。｡][\p{L}\p{N}-]+|\bxn--/iu;
const UNSAFE_APPLICATION_PHONE_PATTERN = /(?:\d[\s\-_–—−()+./·・]*){6,}/;
const UNSAFE_APPLICATION_PUNCTUATION_PATTERN = /[:;]/;

const LOCALE_CHROME: Readonly<Record<"zh" | "en", LocaleChrome>> = {
  zh: {
    lang: "zh-Hant",
    greetingLine: "您好，",
    manualGuide: "您可以在浪抵家的「我的帳戶」→「領養進度」查看申請。",
    signOff: "浪抵家 領養關懷中心",
  },
  en: {
    lang: "en",
    greetingLine: "Hello,",
    manualGuide:
      "You can view your application in LangDiJia under My account → Applications.",
    signOff: "LangDiJia Adoption Care",
  },
};

const STATUS_COPY: Readonly<
  Record<ApplicationEmailStatus, { zh: StatusCopy; en: StatusCopy }>
> = {
  IN_REVIEW: {
    zh: {
      subject: "浪抵家｜領養申請已開始審核",
      summary: (petName) =>
        `送養方已開始審核您領養 ${petName} 的申請。您目前不需要補充資料。`,
    },
    en: {
      subject: "LangDiJia | Adoption application in review",
      summary: (petName) =>
        `The rehoming party has started reviewing your application to adopt ${petName}. No extra information is needed right now.`,
    },
  },
  NEED_INFO: {
    zh: {
      subject: "浪抵家｜領養申請需要補充資料",
      summary: (petName) =>
        `送養方需要更多資料才能繼續審核您領養 ${petName} 的申請。請在申請頁查看補件說明並送出回覆。`,
    },
    en: {
      subject: "LangDiJia | Adoption application needs details",
      summary: (petName) =>
        `The rehoming party needs more details to continue reviewing your application to adopt ${petName}. Please check the application page and send your reply.`,
    },
  },
  HOME_VISIT: {
    zh: {
      subject: "浪抵家｜領養申請進入家訪階段",
      summary: (petName) =>
        `您領養 ${petName} 的申請已進入家訪階段，家訪時間仍待雙方確認。請與送養方確認方便的時段。`,
    },
    en: {
      subject: "LangDiJia | Adoption application moved to home visit",
      summary: (petName) =>
        `Your application to adopt ${petName} has moved to the home visit stage. The time still needs to be confirmed with the rehoming party.`,
    },
  },
  APPROVED: {
    zh: {
      subject: "浪抵家｜領養申請已核准",
      summary: (petName) =>
        `您領養 ${petName} 的申請已獲核准，後續交接時間與方式仍待安排。請與送養方確認交接細節。`,
    },
    en: {
      subject: "LangDiJia | Adoption application approved",
      summary: (petName) =>
        `Your application to adopt ${petName} has been approved. Handoff details still need to be arranged with the rehoming party.`,
    },
  },
  REJECTED: {
    zh: {
      subject: "浪抵家｜領養申請未通過",
      summary: (petName) =>
        `謝謝您願意給 ${petName} 一個家。很遺憾，這次申請未通過審核。您可以在申請頁查看審核結果。`,
    },
    en: {
      subject: "LangDiJia | Adoption application not approved",
      summary: (petName) =>
        `Thank you for offering ${petName} a home. Unfortunately, this application was not approved. You can view the review result on the application page.`,
    },
  },
};

function sanitizeApplicationPetName(rawPetName: unknown, isEn: boolean): string {
  const fallback = isEn ? "the pet" : "毛孩";
  if (typeof rawPetName !== "string") return fallback;
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(rawPetName)) return fallback;
  const normalized = rawPetName.normalize("NFKC");
  if (UNSAFE_APPLICATION_CONTROL_PATTERN.test(normalized)) return fallback;
  const normalizedCleaned = normalized.replace(/\s+/g, " ").trim();
  if (!normalizedCleaned) return fallback;
  if (
    UNSAFE_APPLICATION_PUNCTUATION_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_UNICODE_DOMAIN_PATTERN.test(normalizedCleaned) ||
    UNSAFE_APPLICATION_PHONE_PATTERN.test(normalizedCleaned)
  ) {
    return fallback;
  }
  const sanitized = sanitizePetNameForEmail(rawPetName, isEn);
  if (isEn && sanitized === "your pet") return fallback;
  return sanitized;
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
}): { subject: string; text: string; html: string } {
  const { locale, context } = params;
  if (!isValidApplicationStatusContext(context)) {
    throw new RangeError("Invalid application email status");
  }
  const isEn =
    typeof locale === "string" && locale.toLowerCase().startsWith("en");
  const langKey = isEn ? "en" : "zh";
  const chrome = LOCALE_CHROME[langKey];
  const copy = STATUS_COPY[context.status][langKey];
  const safePetName = sanitizeApplicationPetName(context.petName, isEn);

  const paragraphs: readonly string[] = [
    chrome.greetingLine,
    copy.summary(safePetName),
    chrome.manualGuide,
    chrome.signOff,
  ];

  const text = paragraphs.join("\n\n");
  const html = [
    `<!doctype html><html lang="${chrome.lang}"><head><meta charset="utf-8" /></head><body>`,
    ...paragraphs.map((line) => `<p>${escapeHtml(line)}</p>`),
    "</body></html>",
  ].join("");

  return { subject: copy.subject, text, html };
}

export async function sendApplicationStatusEmail(
  options: SendApplicationStatusEmailOptions,
): Promise<FollowupEmailSendResult> {
  const {
    config,
    notificationId,
    user,
    context,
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
      }),
    fetchImpl,
    timeoutMs,
    now,
    sleep,
    limiter,
    onWarn,
  });
}
