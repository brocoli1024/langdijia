import { createHmac } from "node:crypto";
import { taipeiDate } from "../../lib/followup-report";

export const GAS_TIMEOUT_MS = 10_000;
export const FOLLOWUP_EMAIL_MAX_ATTEMPTS = 2;
export const GAS_MIN_START_INTERVAL_MS = 3_000;
const DEFAULT_429_RETRY_DELAY_MS = 1_000;
const MAX_429_RETRY_DELAY_MS = 3_000;
const MAX_SAFE_PET_NAME_LENGTH = 24;
const MAX_EARLY_WAKE_RETRIES = 3;

const GAS_WEB_APP_URL_PATTERN =
  /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const GAS_SHARED_SECRET_PATTERN = /^[0-9a-fA-F]{64}$/;
const NOTIFICATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;
const GOOGLE_CONTENT_ORIGIN = "https://script.googleusercontent.com";

export interface FollowupReminderEmailContext {
  kind: "followup_reminder";
  followupId: string;
  petName: string;
  sequence: number;
  dueAt: Date;
}

export interface FollowupEmailRecipient {
  email: string;
  locale: string;
  isDemo: boolean;
  suspendedAt: Date | null;
}

export type FollowupEmailWarningReason =
  | "invalid_gas_url"
  | "invalid_gas_secret"
  | "invalid_site_url"
  | "invalid_context"
  | "invalid_notification_id"
  | "demo_user"
  | "suspended_user"
  | "invalid_recipient"
  | "excluded_domain"
  | "timeout"
  | "network"
  | "redirect"
  | "http_429"
  | "http_5xx"
  | "http_4xx"
  | "invalid_json"
  | "bridge_rejected";

export interface FollowupEmailWarning {
  event: "followup_email_skipped" | "followup_email_failed";
  reason: FollowupEmailWarningReason;
  status?: number;
  attempts?: number;
}

export type FollowupEmailConfigResult =
  | { status: "unconfigured" }
  | { status: "invalid_gas_url" | "invalid_gas_secret" | "invalid_site_url" }
  | {
      status: "ready";
      webAppUrl: string;
      sharedSecret: string;
      siteOrigin: string;
    };

export type FollowupEmailSendResult =
  | { ok: true; id: string; attempts: number }
  | { ok: false; skipped: true; reason: FollowupEmailWarningReason }
  | {
      ok: false;
      skipped: false;
      reason: FollowupEmailWarningReason;
      status?: number;
      attempts: number;
    };

export interface GasEmailPayload {
  ts: number;
  notificationId: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface FollowupEmailLimiter {
  readonly minIntervalMs: number;
  run<T>(notificationId: string, task: () => Promise<T>): Promise<T>;
}

export interface CreateFollowupEmailLimiterOptions {
  minIntervalMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface SendFollowupEmailOptions {
  config: Extract<FollowupEmailConfigResult, { status: "ready" }>;
  notificationId: string;
  user: FollowupEmailRecipient;
  context: FollowupReminderEmailContext;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limiter?: FollowupEmailLimiter;
  onWarn?: (warning: FollowupEmailWarning) => void;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function hasUnsafePetNameControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x2028 && code <= 0x202e) ||
      (code >= 0x2060 && code <= 0x2069) ||
      code === 0xfeff
    ) {
      return true;
    }
  }
  return false;
}

const UNSAFE_PET_NAME_SYNTAX_PATTERN = /[<>\\`{}]/;
const UNSAFE_PET_NAME_ENCODING_PATTERN = /&#\d+;|&#x[0-9a-f]+;|%[0-9a-f]{2}/i;
const UNSAFE_PET_NAME_LINK_PATTERN =
  /https?:|ftp:|mailto:|tel:|javascript:|vbscript:|data:|:\/\/|\/\/|www\.|@/i;
const UNSAFE_PET_NAME_DOMAIN_PATTERN = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i;
const UNSAFE_PET_NAME_HEADER_OR_SCRIPT_PATTERN =
  /\b(?:bcc|cc|to|from|subject|reply-to|return-path|content-type|mime-version)\s*:|\bon[a-z]+\s*=|\b(?:script|iframe|onerror|onload|onclick|onmouseover|onfocus)\b|\b(?:alert|prompt|confirm|eval)\s*\(/i;

export function sanitizePetNameForEmail(
  rawPetName: unknown,
  isEn: boolean,
): string {
  const fallback = isEn ? "your pet" : "毛孩";
  if (typeof rawPetName !== "string") return fallback;
  if (hasUnsafePetNameControlChar(rawPetName)) return fallback;
  const normalized = rawPetName.normalize("NFKC");
  if (hasUnsafePetNameControlChar(normalized)) return fallback;
  const cleaned = rawPetName.replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  const normalizedCleaned = normalized.replace(/\s+/g, " ").trim();
  if (
    UNSAFE_PET_NAME_SYNTAX_PATTERN.test(normalizedCleaned) ||
    UNSAFE_PET_NAME_ENCODING_PATTERN.test(normalizedCleaned) ||
    UNSAFE_PET_NAME_LINK_PATTERN.test(normalizedCleaned) ||
    UNSAFE_PET_NAME_DOMAIN_PATTERN.test(normalizedCleaned) ||
    UNSAFE_PET_NAME_HEADER_OR_SCRIPT_PATTERN.test(normalizedCleaned)
  ) {
    return fallback;
  }
  const shortened = Array.from(cleaned)
    .slice(0, MAX_SAFE_PET_NAME_LENGTH)
    .join("")
    .trim();
  return shortened || fallback;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const LOCAL_PART_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_PATTERN = /^[a-z]{2,63}$/;

export function parsePlainEmail(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  if (
    raw.includes("<") ||
    raw.includes(">") ||
    raw.includes(",") ||
    raw.includes(";") ||
    raw.includes('"') ||
    raw.includes("'")
  ) {
    return null;
  }
  const value = raw.trim();
  if (!value || value.length > 254 || /\s/.test(value)) return null;
  const parts = value.split("@");
  if (parts.length !== 2) return null;
  const [local, domainRaw] = parts;
  if (!local || local.length > 64 || !domainRaw || domainRaw.length > 253) {
    return null;
  }
  if (
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !LOCAL_PART_PATTERN.test(local)
  ) {
    return null;
  }
  const domain = domainRaw.toLowerCase();
  const labels = domain.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((label) => DOMAIN_LABEL_PATTERN.test(label))) return null;
  if (!TLD_PATTERN.test(labels[labels.length - 1])) return null;
  return `${local}@${domain}`;
}

export function isExcludedExampleDomain(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at < 0) return true;
  const domain = email
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.+$/, "");
  return (
    domain === "example.com" ||
    domain === "example.net" ||
    domain === "example.org" ||
    domain.endsWith(".example.com") ||
    domain.endsWith(".example.net") ||
    domain.endsWith(".example.org")
  );
}

export function parseTrustedHttpsOrigin(
  raw: string | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  if (value.includes("?") || value.includes("#") || value.includes("\\")) {
    return null;
  }
  if (!value.toLowerCase().startsWith("https://")) return null;
  const afterScheme = value.slice("https://".length);
  const slashIndex = afterScheme.indexOf("/");
  const authority =
    slashIndex === -1 ? afterScheme : afterScheme.slice(0, slashIndex);
  const restPath = slashIndex === -1 ? "" : afterScheme.slice(slashIndex);
  if (!authority || authority.includes("@")) return null;
  if (restPath !== "" && restPath !== "/") return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") {
      return null;
    }
    if (!parsed.hostname || parsed.origin === "null") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function parseGasWebAppUrl(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  if (!GAS_WEB_APP_URL_PATTERN.test(value)) return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== "https://script.google.com" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function parseGasSharedSecret(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  const value = raw.trim();
  if (!GAS_SHARED_SECRET_PATTERN.test(value)) return null;
  return value;
}

export function parseGoogleContentRedirectUrl(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  const value = raw.trim();
  if (!value || /\s/.test(value) || value.includes("\\")) return null;
  if (!value.startsWith(`${GOOGLE_CONTENT_ORIGIN}/`)) return null;
  const afterScheme = value.slice("https://".length);
  const slashIndex = afterScheme.indexOf("/");
  const authority =
    slashIndex === -1 ? afterScheme : afterScheme.slice(0, slashIndex);
  if (authority !== "script.googleusercontent.com") return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== GOOGLE_CONTENT_ORIGIN ||
      parsed.port !== "" ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveTrustedSiteOrigin(
  env: Readonly<Record<string, string | undefined>>,
): string | null {
  const publicSite = env.NEXT_PUBLIC_SITE_URL;
  if (typeof publicSite === "string" && publicSite.trim().length > 0) {
    return parseTrustedHttpsOrigin(publicSite);
  }
  const renderUrl = env.RENDER_EXTERNAL_URL;
  if (typeof renderUrl === "string" && renderUrl.trim().length > 0) {
    return parseTrustedHttpsOrigin(renderUrl);
  }
  return null;
}

export function readFollowupEmailConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): FollowupEmailConfigResult {
  const rawUrl = env.GAS_WEB_APP_URL;
  const rawSecret = env.GAS_SHARED_SECRET;
  if (
    typeof rawUrl !== "string" ||
    !rawUrl.trim() ||
    typeof rawSecret !== "string" ||
    !rawSecret.trim()
  ) {
    return { status: "unconfigured" };
  }
  const webAppUrl = parseGasWebAppUrl(rawUrl);
  if (!webAppUrl) {
    return { status: "invalid_gas_url" };
  }
  const sharedSecret = parseGasSharedSecret(rawSecret);
  if (!sharedSecret) {
    return { status: "invalid_gas_secret" };
  }
  const siteOrigin = resolveTrustedSiteOrigin(env);
  if (!siteOrigin) {
    return { status: "invalid_site_url" };
  }
  return { status: "ready", webAppUrl, sharedSecret, siteOrigin };
}

export function isEligibleFollowupRecipient(
  user: FollowupEmailRecipient,
):
  | { ok: true; email: string }
  | {
      ok: false;
      reason:
        | "demo_user"
        | "suspended_user"
        | "invalid_recipient"
        | "excluded_domain";
    } {
  if (user.isDemo) return { ok: false, reason: "demo_user" };
  if (user.suspendedAt !== null) return { ok: false, reason: "suspended_user" };
  const email = parsePlainEmail(user.email);
  if (!email) return { ok: false, reason: "invalid_recipient" };
  if (isExcludedExampleDomain(email)) {
    return { ok: false, reason: "excluded_domain" };
  }
  return { ok: true, email };
}

export function formatTaipeiDate(date: Date): string {
  return taipeiDate(date).toISOString().slice(0, 10);
}

const SEQUENCE_META: Readonly<
  Record<
    1 | 2 | 3,
    {
      label: { zh: string; en: string };
      carePrompt: {
        zh: (petName: string) => string;
        en: (petName: string) => string;
      };
    }
  >
> = {
  1: {
    label: { zh: "第 1 期（第 1 週）", en: "Check-in 1 (Week 1)" },
    carePrompt: {
      zh: (petName) =>
        `到新家的第一週，${petName}適應得還好嗎？吃飯和睡覺都習慣了嗎？`,
      en: (petName) =>
        `How has ${petName} been settling in during the first week? Are eating, rest, and daily routines going smoothly?`,
    },
  },
  2: {
    label: { zh: "第 2 期（第 1 個月）", en: "Check-in 2 (Month 1)" },
    carePrompt: {
      zh: (petName) =>
        `轉眼滿一個月了，${petName}的生活作息、互動與健康狀況穩定嗎？有沒有想一起確認的事？`,
      en: (petName) =>
        `One month in, are ${petName}'s daily routines, bonding, and health steady? Is there anything you would like to check in about?`,
    },
  },
  3: {
    label: { zh: "第 3 期（第 3 個月）", en: "Check-in 3 (Month 3)" },
    carePrompt: {
      zh: (petName) =>
        `三個月過去了，${petName}最近的精神、食慾與日常相處還好嗎？歡迎分享這段時間的小變化。`,
      en: (petName) =>
        `Three months in, how are ${petName}'s energy, appetite, and time together going? Feel free to share any recent updates.`,
    },
  },
};

function isValidSequence(value: number): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}

export function isValidFollowupContext(
  context: FollowupReminderEmailContext,
): boolean {
  if (context.kind !== "followup_reminder") return false;
  if (!isValidSequence(context.sequence)) return false;
  if (
    typeof context.followupId !== "string" ||
    !context.followupId.trim() ||
    context.followupId.length > 200 ||
    hasControlChar(context.followupId)
  ) {
    return false;
  }
  if (!(context.dueAt instanceof Date) || !Number.isFinite(context.dueAt.getTime())) {
    return false;
  }
  return true;
}

export function renderFollowupReminderEmail(params: {
  siteOrigin: string;
  locale: string;
  context: FollowupReminderEmailContext;
}): { subject: string; text: string; html: string; reportUrl: string } {
  const { siteOrigin, locale, context } = params;
  if (!isValidSequence(context.sequence)) {
    throw new RangeError("Invalid follow-up sequence");
  }
  const isEn = typeof locale === "string" && locale.toLowerCase().startsWith("en");
  const sequenceMeta = SEQUENCE_META[context.sequence];
  const dueDate = formatTaipeiDate(context.dueAt);
  const reportUrl = `${siteOrigin}/me/followups#report-${encodeURIComponent(context.followupId)}`;
  const safePetName = sanitizePetNameForEmail(context.petName, isEn);
  const escapedUrl = escapeHtml(reportUrl);

  if (isEn) {
    const carePrompt = sequenceMeta.carePrompt.en(safePetName);
    const subject = `LangDiJia: Adoption check-in ${context.sequence} reminder for ${safePetName}`;
    const text = [
      "Hello,",
      "",
      carePrompt,
      `Check-in: ${sequenceMeta.label.en}`,
      `Due date: ${dueDate} (Taipei time)`,
      "",
      `Please sign in and submit your update here: ${reportUrl}`,
      "Manual path: Sign in to LangDiJia → My account → Post-adoption check-ins.",
      "",
      "Why you received this email: A scheduled post-adoption check-in for your adopted pet is due.",
      "If you have already submitted this check-in, please ignore this email.",
      "For your privacy, this email does not include personal details or submitted report content.",
      "LangDiJia",
    ].join("\n");
    const html = [
      '<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f7f5f0;color:#1f2933;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">',
      '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e0d8;border-radius:12px;padding:24px;">',
      '<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.04em;color:#52606d;font-weight:600;">LangDiJia · Adoption Care</p>',
      `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;">Adoption check-in ${context.sequence} reminder</h1>`,
      `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Hello, ${escapeHtml(carePrompt)}</p>`,
      '<div style="margin:0 0 20px;padding:12px 14px;background:#f7f5f0;border-radius:8px;font-size:14px;line-height:1.6;">',
      `<p style="margin:0 0 4px;"><strong>Check-in:</strong> ${escapeHtml(sequenceMeta.label.en)}</p>`,
      `<p style="margin:0;"><strong>Due date:</strong> ${escapeHtml(dueDate)} (Taipei time)</p>`,
      "</div>",
      `<p style="margin:0 0 16px;"><a href="${escapedUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1f5f4f;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">Submit check-in</a></p>`,
      '<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#52606d;">Manual path: Sign in to LangDiJia → My account → Post-adoption check-ins.</p>',
      '<hr style="border:none;border-top:1px solid #e5e0d8;margin:16px 0;" />',
      '<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#68737d;">Why you received this email: A scheduled post-adoption check-in for your adopted pet is due.</p>',
      '<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#68737d;">If you have already submitted this check-in, please ignore this email.</p>',
      '<p style="margin:0;font-size:12px;line-height:1.6;color:#68737d;">For your privacy, this email does not include personal details or submitted report content.</p>',
      "</div></body></html>",
    ].join("");
    return { subject, text, html, reportUrl };
  }

  const carePrompt = sequenceMeta.carePrompt.zh(safePetName);
  const subject = `浪抵家：${safePetName} 第 ${context.sequence} 期領養近況回報提醒`;
  const text = [
    "您好，",
    "",
    carePrompt,
    `回報期別：${sequenceMeta.label.zh}`,
    `應回報日期：${dueDate}（台北時間）`,
    "",
    `請登入後前往填寫：${reportUrl}`,
    "手動操作路徑：登入浪抵家 →「我的」→「領養後近況」。",
    "",
    "收信原因：您領養的毛孩有一期領養後近況回報已到期，系統寄出本期提醒信。",
    "若您已完成本期回報，請直接忽略本信。",
    "為保護隱私，本信不含會員個人資料或任何已填寫的回報內容。",
    "浪抵家",
  ].join("\n");
  const html = [
    '<!doctype html><html lang="zh-Hant"><body style="margin:0;padding:24px;background:#f7f5f0;color:#1f2933;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,PingFang TC,Microsoft JhengHei,sans-serif;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e0d8;border-radius:12px;padding:24px;">',
    '<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.04em;color:#52606d;font-weight:600;">浪抵家 · 領養關懷中心</p>',
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;">第 ${context.sequence} 期領養近況回報提醒</h1>`,
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">您好，${escapeHtml(carePrompt)}</p>`,
    '<div style="margin:0 0 20px;padding:12px 14px;background:#f7f5f0;border-radius:8px;font-size:14px;line-height:1.6;">',
    `<p style="margin:0 0 4px;"><strong>回報期別：</strong>${escapeHtml(sequenceMeta.label.zh)}</p>`,
    `<p style="margin:0;"><strong>應回報日期：</strong>${escapeHtml(dueDate)}（台北時間）</p>`,
    "</div>",
    `<p style="margin:0 0 16px;"><a href="${escapedUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1f5f4f;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">前往填寫近況回報</a></p>`,
    '<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#52606d;">手動操作路徑：登入浪抵家 →「我的」→「領養後近況」。</p>',
    '<hr style="border:none;border-top:1px solid #e5e0d8;margin:16px 0;" />',
    '<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#68737d;">收信原因：您領養的毛孩有一期領養後近況回報已到期，系統寄出本期提醒信。</p>',
    '<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#68737d;">若您已完成本期回報，請直接忽略本信。</p>',
    '<p style="margin:0;font-size:12px;line-height:1.6;color:#68737d;">為保護隱私，本信不含會員個人資料或任何已填寫的回報內容。</p>',
    "</div></body></html>",
  ].join("");
  return { subject, text, html, reportUrl };
}

export function buildSignedGasRequest(
  payloadObject: GasEmailPayload,
  sharedSecret: string,
): { payload: string; signature: string; body: string } {
  const payload = JSON.stringify(payloadObject);
  const signature = createHmac("sha256", sharedSecret)
    .update(payload, "utf8")
    .digest("hex");
  return {
    payload,
    signature,
    body: JSON.stringify({ payload, signature }),
  };
}

export type GasEmailWarningEvent =
  | "followup_email_skipped"
  | "followup_email_failed"
  | "application_email_skipped"
  | "application_email_failed"
  | "verification_email_skipped"
  | "verification_email_failed";

export type GasEmailWarningReason =
  | FollowupEmailWarningReason
  | "already_claimed"
  | "claim_unavailable"
  | "delivery_error"
  | "user_opted_out"
  | "stale_status"
  | "missing_application";

export interface GasEmailWarning {
  event: GasEmailWarningEvent;
  reason: GasEmailWarningReason;
  status?: number;
  attempts?: number;
}

export interface SendGasEmailOptions {
  eventPrefix: "followup_email" | "application_email" | "verification_email";
  config: Extract<FollowupEmailConfigResult, { status: "ready" }>;
  notificationId: string;
  user: FollowupEmailRecipient;
  render: () => { subject: string; text: string; html?: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limiter?: FollowupEmailLimiter;
  onWarn?: (warning: GasEmailWarning) => void;
}

export function isValidGasNotificationId(notificationId: unknown): boolean {
  return (
    typeof notificationId === "string" &&
    NOTIFICATION_ID_PATTERN.test(notificationId)
  );
}

export function emitGasEmailWarning(warning: GasEmailWarning): void {
  const safe: GasEmailWarning = {
    event: warning.event,
    reason: warning.reason,
    ...(typeof warning.status === "number" ? { status: warning.status } : {}),
    ...(typeof warning.attempts === "number"
      ? { attempts: warning.attempts }
      : {}),
  };
  console.warn(JSON.stringify(safe));
}

export function emitFollowupEmailWarning(warning: FollowupEmailWarning): void {
  emitGasEmailWarning(warning);
}

function parse429RetryDelayMs(retryAfterHeader: string | null): number | null {
  if (retryAfterHeader === null) return DEFAULT_429_RETRY_DELAY_MS;
  const trimmed = retryAfterHeader.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const seconds = Number(trimmed);
  if (!Number.isSafeInteger(seconds) || seconds * 1_000 > MAX_429_RETRY_DELAY_MS) {
    return null;
  }
  return Math.max(DEFAULT_429_RETRY_DELAY_MS, seconds * 1_000);
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createFollowupEmailLimiter(
  options?: CreateFollowupEmailLimiterOptions,
): FollowupEmailLimiter {
  const minIntervalMs =
    typeof options?.minIntervalMs === "number" &&
    Number.isFinite(options.minIntervalMs) &&
    options.minIntervalMs >= 0
      ? options.minIntervalMs
      : GAS_MIN_START_INTERVAL_MS;
  const now = options?.now ?? Date.now;
  const sleep = options?.sleep ?? waitMs;

  const inFlight = new Map<string, Promise<unknown>>();
  let nextAllowedStartAt = -Infinity;
  let slotTail: Promise<void> = Promise.resolve();

  async function acquireStartSlot(): Promise<void> {
    if (minIntervalMs <= 0) return;

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = slotTail;
    slotTail = previous.then(() => gate);

    await previous;
    try {
      for (let i = 0; i <= MAX_EARLY_WAKE_RETRIES; i++) {
        const currentTime = now();
        const wait = nextAllowedStartAt - currentTime;
        if (wait <= 0) {
          nextAllowedStartAt = currentTime + minIntervalMs;
          break;
        }
        if (i === MAX_EARLY_WAKE_RETRIES) {
          nextAllowedStartAt =
            Math.max(currentTime, nextAllowedStartAt) + minIntervalMs;
          break;
        }
        await sleep(wait);
        const afterSleep = now();
        if (afterSleep <= currentTime) {
          nextAllowedStartAt = nextAllowedStartAt + minIntervalMs;
          break;
        }
      }
    } finally {
      release();
    }
  }

  async function executeWithSlot<T>(task: () => Promise<T>): Promise<T> {
    await acquireStartSlot();
    return task();
  }

  return {
    minIntervalMs,
    run<T>(notificationId: string, task: () => Promise<T>): Promise<T> {
      const existing = inFlight.get(notificationId);
      if (existing) {
        return existing as Promise<T>;
      }
      const execution = executeWithSlot(task).finally(() => {
        if (inFlight.get(notificationId) === execution) {
          inFlight.delete(notificationId);
        }
      });
      inFlight.set(notificationId, execution);
      return execution;
    },
  };
}

interface GlobalWithFollowupLimiter {
  __langdijiaFollowupEmailLimiter?: FollowupEmailLimiter;
}

export function getDefaultFollowupEmailLimiter(): FollowupEmailLimiter {
  const holder = globalThis as typeof globalThis & GlobalWithFollowupLimiter;
  const existing = holder.__langdijiaFollowupEmailLimiter;
  if (existing) return existing;
  const created = createFollowupEmailLimiter();
  holder.__langdijiaFollowupEmailLimiter = created;
  return created;
}

function classifyFetchError(error: unknown): {
  reason: "timeout" | "redirect" | "network";
  retryable: boolean;
} {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return { reason: "timeout", retryable: true };
    }
    const cause = (error as Error & { cause?: unknown }).cause;
    const causeMessage = cause instanceof Error ? cause.message : "";
    if (
      /redirect/i.test(error.message) ||
      /redirect/i.test(causeMessage)
    ) {
      return { reason: "redirect", retryable: false };
    }
  }
  return { reason: "network", retryable: true };
}

export async function sendGasEmail(
  options: SendGasEmailOptions,
): Promise<FollowupEmailSendResult> {
  const {
    eventPrefix,
    config,
    notificationId,
    user,
    render,
    fetchImpl = fetch,
    timeoutMs = GAS_TIMEOUT_MS,
    now = Date.now,
    sleep = waitMs,
    limiter = getDefaultFollowupEmailLimiter(),
    onWarn = emitGasEmailWarning,
  } = options;
  const skippedEvent: GasEmailWarningEvent = `${eventPrefix}_skipped`;
  const failedEvent: GasEmailWarningEvent = `${eventPrefix}_failed`;

  if (!isValidGasNotificationId(notificationId)) {
    onWarn({
      event: skippedEvent,
      reason: "invalid_notification_id",
    });
    return { ok: false, skipped: true, reason: "invalid_notification_id" };
  }

  const recipient = isEligibleFollowupRecipient(user);
  if (!recipient.ok) {
    onWarn({ event: skippedEvent, reason: recipient.reason });
    return { ok: false, skipped: true, reason: recipient.reason };
  }

  return limiter.run(notificationId, async () => {
    const rendered = render();
    const payloadObject: GasEmailPayload = {
      ts: now(),
      notificationId,
      to: recipient.email,
      subject: rendered.subject,
      text: rendered.text,
      ...(typeof rendered.html === "string" ? { html: rendered.html } : {}),
    };

    const signed = buildSignedGasRequest(
      payloadObject,
      config.sharedSecret,
    );

    let lastReason: FollowupEmailWarningReason = "network";
    let lastStatus: number | undefined;

    for (let attempt = 1; attempt <= FOLLOWUP_EMAIL_MAX_ATTEMPTS; attempt++) {
      const signal = AbortSignal.timeout(timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(config.webAppUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: signed.body,
          redirect: "manual",
          signal,
        });

        if (response.status === 302 || response.status === 303) {
          const redirectUrl = parseGoogleContentRedirectUrl(
            response.headers.get("location"),
          );
          if (!redirectUrl) {
            lastReason = "redirect";
            lastStatus = response.status;
            onWarn({
              event: failedEvent,
              reason: lastReason,
              status: lastStatus,
              attempts: attempt,
            });
            return {
              ok: false,
              skipped: false,
              reason: lastReason,
              status: lastStatus,
              attempts: attempt,
            };
          }
          response = await fetchImpl(redirectUrl, {
            method: "GET",
            redirect: "error",
            signal,
          });
        } else if (response.status >= 300 && response.status < 400) {
          lastReason = "redirect";
          lastStatus = response.status;
          onWarn({
            event: failedEvent,
            reason: lastReason,
            status: lastStatus,
            attempts: attempt,
          });
          return {
            ok: false,
            skipped: false,
            reason: lastReason,
            status: lastStatus,
            attempts: attempt,
          };
        }
      } catch (error) {
        const classified = classifyFetchError(error);
        lastReason = classified.reason;
        lastStatus = undefined;
        if (classified.retryable && attempt < FOLLOWUP_EMAIL_MAX_ATTEMPTS) {
          continue;
        }
        onWarn({
          event: failedEvent,
          reason: lastReason,
          attempts: attempt,
        });
        return {
          ok: false,
          skipped: false,
          reason: lastReason,
          attempts: attempt,
        };
      }

      if (response.status >= 300 && response.status < 400) {
        onWarn({
          event: failedEvent,
          reason: "redirect",
          status: response.status,
          attempts: attempt,
        });
        return {
          ok: false,
          skipped: false,
          reason: "redirect",
          status: response.status,
          attempts: attempt,
        };
      }

      if (!response.ok) {
        lastStatus = response.status;
        if (response.status === 429) {
          lastReason = "http_429";
          if (attempt < FOLLOWUP_EMAIL_MAX_ATTEMPTS) {
            const retryDelayMs = parse429RetryDelayMs(
              response.headers.get("Retry-After"),
            );
            if (retryDelayMs !== null) {
              await sleep(retryDelayMs);
              continue;
            }
          }
        } else if (response.status >= 500) {
          lastReason = "http_5xx";
          if (attempt < FOLLOWUP_EMAIL_MAX_ATTEMPTS) continue;
        } else {
          lastReason = "http_4xx";
        }
        onWarn({
          event: failedEvent,
          reason: lastReason,
          status: lastStatus,
          attempts: attempt,
        });
        return {
          ok: false,
          skipped: false,
          reason: lastReason,
          status: lastStatus,
          attempts: attempt,
        };
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        onWarn({
          event: failedEvent,
          reason: "invalid_json",
          status: response.status,
          attempts: attempt,
        });
        return {
          ok: false,
          skipped: false,
          reason: "invalid_json",
          status: response.status,
          attempts: attempt,
        };
      }

      const record =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as { ok?: unknown; id?: unknown })
          : null;
      if (!record || record.ok !== true) {
        onWarn({
          event: failedEvent,
          reason: "bridge_rejected",
          status: response.status,
          attempts: attempt,
        });
        return {
          ok: false,
          skipped: false,
          reason: "bridge_rejected",
          status: response.status,
          attempts: attempt,
        };
      }

      const id =
        typeof record.id === "string" && record.id.trim()
          ? record.id.trim()
          : notificationId;
      return { ok: true, id, attempts: attempt };
    }

    onWarn({
      event: failedEvent,
      reason: lastReason,
      ...(lastStatus !== undefined ? { status: lastStatus } : {}),
      attempts: FOLLOWUP_EMAIL_MAX_ATTEMPTS,
    });
    return {
      ok: false,
      skipped: false,
      reason: lastReason,
      ...(lastStatus !== undefined ? { status: lastStatus } : {}),
      attempts: FOLLOWUP_EMAIL_MAX_ATTEMPTS,
    };
  });
}

export async function sendFollowupReminderEmail(
  options: SendFollowupEmailOptions,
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
    onWarn = emitFollowupEmailWarning,
  } = options;

  if (!isValidGasNotificationId(notificationId)) {
    onWarn({
      event: "followup_email_skipped",
      reason: "invalid_notification_id",
    });
    return { ok: false, skipped: true, reason: "invalid_notification_id" };
  }

  if (!isValidFollowupContext(context)) {
    onWarn({ event: "followup_email_skipped", reason: "invalid_context" });
    return { ok: false, skipped: true, reason: "invalid_context" };
  }

  return sendGasEmail({
    eventPrefix: "followup_email",
    config,
    notificationId,
    user,
    render: () =>
      renderFollowupReminderEmail({
        siteOrigin: config.siteOrigin,
        locale: user.locale,
        context,
      }),
    fetchImpl,
    timeoutMs,
    now,
    sleep,
    limiter,
    onWarn: (warning) =>
      onWarn({
        event:
          warning.event === "followup_email_skipped"
            ? "followup_email_skipped"
            : "followup_email_failed",
        reason: warning.reason as FollowupEmailWarningReason,
        ...(typeof warning.status === "number"
          ? { status: warning.status }
          : {}),
        ...(typeof warning.attempts === "number"
          ? { attempts: warning.attempts }
          : {}),
      }),
  });
}
