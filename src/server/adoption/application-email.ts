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
  subject: (petName: string) => string;
  heading: string;
  summary: (petName: string) => string;
  action: string;
  cta: string;
}

interface LocaleChrome {
  lang: "zh-Hant" | "en";
  fontFamily: string;
  brand: string;
  greetingLine: string;
  linkLead: string;
  manualGuide: string;
  reasonLine: string;
  privacyLine: string;
  signOff: string;
}

const LOCALE_CHROME: Readonly<Record<"zh" | "en", LocaleChrome>> = {
  zh: {
    lang: "zh-Hant",
    fontFamily:
      "-apple-system,BlinkMacSystemFont,Segoe UI,PingFang TC,Microsoft JhengHei,sans-serif",
    brand: "浪抵家 · 領養進度通知",
    greetingLine: "您好，",
    linkLead: "登入後查看",
    manualGuide:
      "若無法開啟連結，請登入浪抵家後進入「我的」，再開啟「我的領養申請」。",
    reasonLine: "您會收到這封信，是因為您的領養申請有新進度。",
    privacyLine: "信件不會附上審核備註、拒絕理由、聯絡資料或問卷內容。",
    signOff: "浪抵家",
  },
  en: {
    lang: "en",
    fontFamily: "-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif",
    brand: "LangDiJia · Adoption updates",
    greetingLine: "Hello,",
    linkLead: "Sign in to view it at",
    manualGuide:
      "If the link does not open, sign in to LangDiJia, go to My account, and open My applications.",
    reasonLine:
      "You received this email because your adoption application has an update.",
    privacyLine:
      "Reviewer notes, rejection reasons, contact details, and questionnaire answers stay inside your account.",
    signOff: "LangDiJia",
  },
};

const STATUS_COPY: Readonly<
  Record<ApplicationEmailStatus, { zh: StatusCopy; en: StatusCopy }>
> = {
  IN_REVIEW: {
    zh: {
      subject: (petName) => `浪抵家｜${petName} 領養申請已開始審核`,
      heading: "領養申請已開始審核",
      summary: (petName) =>
        `送養方已開始審核您對 ${petName} 的領養申請，目前不需要額外操作。`,
      action: "您可以隨時登入「我的領養申請」查看最新審核進度。",
      cta: "查看我的領養申請",
    },
    en: {
      subject: (petName) =>
        `LangDiJia | Adoption application for ${petName} is in review`,
      heading: "Application review started",
      summary: (petName) =>
        `The rehoming party has started reviewing the adoption application for ${petName}. Nothing is needed from you right now.`,
      action: "Sign in to My applications anytime to check progress.",
      cta: "View my applications",
    },
  },
  NEED_INFO: {
    zh: {
      subject: (petName) => `浪抵家｜${petName} 領養申請需要補充資料`,
      heading: "領養申請需要補充資料",
      summary: (petName) =>
        `送養方希望您為 ${petName} 的領養申請補充一些資料，具體說明可登入站內查看。`,
      action: "請至「我的領養申請」查看補件內容並提交回覆。",
      cta: "前往補充資料",
    },
    en: {
      subject: (petName) =>
        `LangDiJia | Application for ${petName} needs more details`,
      heading: "Additional details requested",
      summary: (petName) =>
        `The rehoming party would like a few more details on the adoption application for ${petName}. You can read the exact request inside your account.`,
      action: "Sign in to My applications to view the note and send your reply.",
      cta: "Open my applications",
    },
  },
  HOME_VISIT: {
    zh: {
      subject: (petName) => `浪抵家｜${petName} 領養申請進入家訪階段`,
      heading: "進入家訪安排階段",
      summary: (petName) =>
        `您對 ${petName} 的領養申請已進入家訪階段，家訪日期仍待雙方確認。`,
      action: "請登入「我的領養申請」查看最新狀態，實際時間會以站內確認為準。",
      cta: "查看家訪進度",
    },
    en: {
      subject: (petName) =>
        `LangDiJia | Application for ${petName} moved to the home visit stage`,
      heading: "Moved to the home visit stage",
      summary: (petName) =>
        `The adoption application for ${petName} has moved to the home visit stage. The visit date still needs to be confirmed.`,
      action:
        "Sign in to My applications to follow scheduling updates inside the platform.",
      cta: "View my applications",
    },
  },
  APPROVED: {
    zh: {
      subject: (petName) => `浪抵家｜${petName} 領養申請已核准`,
      heading: "領養申請已核准",
      summary: (petName) =>
        `您對 ${petName} 的領養申請已獲核准，後續交接時間與方式仍待安排。`,
      action: "請登入「我的領養申請」確認接下來的交接說明與進度。",
      cta: "查看交接安排",
    },
    en: {
      subject: (petName) =>
        `LangDiJia | Application for ${petName} has been approved`,
      heading: "Adoption application approved",
      summary: (petName) =>
        `The adoption application for ${petName} has been approved. Handoff details still need to be arranged before completion.`,
      action: "Sign in to My applications to review the upcoming handoff steps.",
      cta: "View my applications",
    },
  },
  REJECTED: {
    zh: {
      subject: (petName) => `浪抵家｜${petName} 領養申請未通過`,
      heading: "領養申請未通過",
      summary: (petName) =>
        `您對 ${petName} 的領養申請這次未通過審核，狀態與後續紀錄可至站內查看。`,
      action: "您可以登入「我的領養申請」查看結果，也歡迎看看其他合適的毛孩。",
      cta: "查看我的領養申請",
    },
    en: {
      subject: (petName) =>
        `LangDiJia | Update on the adoption application for ${petName}`,
      heading: "Application not approved",
      summary: (petName) =>
        `The adoption application for ${petName} was not approved this time. You can view the updated status inside your account.`,
      action:
        "Sign in to My applications to check your record or explore other companions.",
      cta: "View my applications",
    },
  },
};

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
  siteOrigin: string;
  locale: string;
  context: ApplicationStatusEmailContext;
}): { subject: string; text: string; html: string; applicationsUrl: string } {
  const { siteOrigin, locale, context } = params;
  if (!isValidApplicationStatusContext(context)) {
    throw new RangeError("Invalid application email status");
  }
  const isEn =
    typeof locale === "string" && locale.toLowerCase().startsWith("en");
  const langKey = isEn ? "en" : "zh";
  const chrome = LOCALE_CHROME[langKey];
  const copy = STATUS_COPY[context.status][langKey];
  const safePetName = sanitizePetNameForEmail(context.petName, isEn);
  const applicationsUrl = `${siteOrigin}/me/applications`;
  const escapedUrl = escapeHtml(applicationsUrl);
  const subject = copy.subject(safePetName);
  const summary = copy.summary(safePetName);

  const text = [
    chrome.greetingLine,
    "",
    summary,
    copy.action,
    "",
    `${chrome.linkLead} ${applicationsUrl}`,
    chrome.manualGuide,
    "",
    chrome.reasonLine,
    chrome.privacyLine,
    chrome.signOff,
  ].join("\n");

  const html = [
    `<!doctype html><html lang="${chrome.lang}"><body style="margin:0;padding:24px;background:#f7f5f0;color:#1f2933;font-family:${chrome.fontFamily};">`,
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e0d8;border-radius:12px;padding:24px;">',
    `<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.04em;color:#52606d;font-weight:600;">${escapeHtml(chrome.brand)}</p>`,
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;">${escapeHtml(copy.heading)}</h1>`,
    `<p style="margin:0 0 8px;font-size:15px;line-height:1.6;">${escapeHtml(chrome.greetingLine)}</p>`,
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${escapeHtml(summary)}</p>`,
    `<p style="margin:0 0 20px;padding:12px 14px;background:#f7f5f0;border-radius:8px;font-size:14px;line-height:1.6;">${escapeHtml(copy.action)}</p>`,
    `<p style="margin:0 0 16px;"><a href="${escapedUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1f5f4f;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">${escapeHtml(copy.cta)}</a></p>`,
    `<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#52606d;">${escapeHtml(chrome.manualGuide)}</p>`,
    '<hr style="border:none;border-top:1px solid #e5e0d8;margin:16px 0;" />',
    `<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#68737d;">${escapeHtml(chrome.reasonLine)}</p>`,
    `<p style="margin:0;font-size:12px;line-height:1.6;color:#68737d;">${escapeHtml(chrome.privacyLine)}</p>`,
    "</div></body></html>",
  ].join("");

  return { subject, text, html, applicationsUrl };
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
        siteOrigin: config.siteOrigin,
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
