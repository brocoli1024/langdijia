import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  emitGasEmailWarning,
  isEligibleFollowupRecipient,
  readFollowupEmailConfig,
  sendGasEmail,
  type FollowupEmailConfigResult,
  type FollowupEmailLimiter,
  type GasEmailWarning,
} from "./followup-email";

export const EMAIL_VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
export const EMAIL_VERIFICATION_COOLDOWN_MS = 60 * 1000;
export const EMAIL_VERIFICATION_WINDOW_MS = 60 * 60 * 1000;
export const EMAIL_VERIFICATION_MAX_SENDS_PER_WINDOW = 3;
export const EMAIL_VERIFICATION_MAX_ATTEMPTS = 5;

const OTP_PATTERN = /^\d{6}$/;

export interface EmailPreferenceUser {
  id: string;
  email: string;
  locale: string;
  isDemo: boolean;
  suspendedAt: Date | null;
}

export interface EmailPreferenceState {
  enabled: boolean;
  verified: boolean;
  emailChanged: boolean;
  verifiedAt: Date | null;
  hasRecord: boolean;
  eligible: boolean;
  ineligibleReason:
    | "demo_user"
    | "suspended_user"
    | "invalid_recipient"
    | "excluded_domain"
    | null;
  activeChallengeExpiresAt: Date | null;
  cooldownUntil: Date | null;
  canSendCode: boolean;
  emailMasked: string;
  mailConfigured: boolean;
}

export interface ApplicationEmailPreferenceRow {
  enabled: boolean;
  verifiedAt: Date | null;
  verifiedEmailHash: string | null;
}

export interface ResolvedEmailPreference {
  enabled: boolean;
  verified: boolean;
  emailChanged: boolean;
}

export function resolveApplicationEmailPreference(
  userId: string,
  email: string,
  pref: ApplicationEmailPreferenceRow | null | undefined,
): ResolvedEmailPreference {
  if (!pref) {
    // Preserve legacy default for members without an explicit preference record.
    return { enabled: true, verified: false, emailChanged: false };
  }
  if (!pref.enabled) {
    return { enabled: false, verified: false, emailChanged: false };
  }
  const hasPriorVerification =
    pref.verifiedAt !== null || pref.verifiedEmailHash !== null;
  if (!hasPriorVerification) {
    // Legacy default record created solely for normal email throttling (unverified).
    return { enabled: true, verified: false, emailChanged: false };
  }
  const expectedHash = computeEmailBindingHash(userId, email);
  if (pref.verifiedAt !== null && pref.verifiedEmailHash === expectedHash) {
    return { enabled: true, verified: true, emailChanged: false };
  }
  // Once previously verified, an email change disables alerts until re-verified.
  return { enabled: false, verified: false, emailChanged: true };
}

export function computeEmailBindingHash(userId: string, email: string): string {
  const normalized = email.trim().toLowerCase();
  return createHash("sha256")
    .update(`langdijia:email-binding:v1:${userId}:${normalized}`, "utf8")
    .digest("hex");
}

export function hashVerificationCode(
  userId: string,
  emailHash: string,
  code: string,
  saltHex = randomBytes(16).toString("hex"),
): string {
  const salt = Buffer.from(saltHex, "hex");
  const derived = scryptSync(
    `langdijia:email-otp:v1:${userId}:${emailHash}:${code}`,
    salt,
    32,
  );
  return `${saltHex}:${derived.toString("hex")}`;
}

export function verifyVerificationCodeHash(
  userId: string,
  emailHash: string,
  code: string,
  storedHash: string,
): boolean {
  if (!OTP_PATTERN.test(code) || typeof storedHash !== "string") return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  if (!/^[0-9a-f]{32}$/.test(saltHex) || !/^[0-9a-f]{64}$/.test(expectedHex)) {
    return false;
  }
  const salt = Buffer.from(saltHex, "hex");
  const actual = scryptSync(
    `langdijia:email-otp:v1:${userId}:${emailHash}:${code}`,
    salt,
    32,
  );
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function generateVerificationCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function maskEmailForDisplay(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function renderEmailVerificationEmail(params: {
  locale: string;
  code: string;
}): { subject: string; text: string } {
  const isEn =
    typeof params.locale === "string" &&
    params.locale.toLowerCase().startsWith("en");
  if (isEn) {
    return {
      subject: "LangDiJia | Email notification verification code",
      text: [
        "Hello,",
        "",
        `Your one-time verification code to enable adoption application email alerts is ${params.code}.`,
        "This code expires in 10 minutes and can only be used once.",
        "",
        "If you did not request this code, please ignore this email and do not share the code with anyone.",
        "",
        "LangDiJia Adoption Care",
      ].join("\n"),
    };
  }
  return {
    subject: "浪抵家｜領養進度通知驗證碼",
    text: [
      "您好，",
      "",
      `您啟用領養進度 Email 通知的一次性驗證碼是 ${params.code}。`,
      "此驗證碼將於 10 分鐘後失效，且僅能使用一次。",
      "",
      "若非您本人操作，請忽略本信，也請勿將驗證碼提供給他人。",
      "",
      "浪抵家 領養關懷中心",
    ].join("\n"),
  };
}

export async function getEmailPreferenceState(
  db: PrismaClient,
  user: EmailPreferenceUser,
  nowMs = Date.now(),
): Promise<EmailPreferenceState> {
  const now = new Date(nowMs);
  const [pref, challenge] = await Promise.all([
    db.applicationEmailPreference.findUnique({ where: { userId: user.id } }),
    db.emailVerificationChallenge.findUnique({ where: { userId: user.id } }),
  ]);

  const eligibility = isEligibleFollowupRecipient(user);
  const emailHash = computeEmailBindingHash(user.id, user.email);
  const resolved = resolveApplicationEmailPreference(user.id, user.email, pref);
  const verified = resolved.verified;
  const enabled = resolved.enabled;

  const activeChallengeExpiresAt =
    challenge &&
    challenge.codeHash !== "" &&
    challenge.emailHash === emailHash &&
    challenge.expiresAt > now &&
    challenge.attempts < EMAIL_VERIFICATION_MAX_ATTEMPTS
      ? challenge.expiresAt
      : null;

  let cooldownUntil: Date | null = null;
  let windowCount = 0;
  if (challenge) {
    const cooldownTarget = new Date(
      challenge.lastSentAt.getTime() + EMAIL_VERIFICATION_COOLDOWN_MS,
    );
    if (cooldownTarget > now) cooldownUntil = cooldownTarget;
    if (
      now.getTime() - challenge.windowStart.getTime() <
      EMAIL_VERIFICATION_WINDOW_MS
    ) {
      windowCount = challenge.sendCount;
    }
  }

  const mailConfigured = readFollowupEmailConfig(process.env).status === "ready";
  const canSendCode =
    eligibility.ok &&
    mailConfigured &&
    !cooldownUntil &&
    windowCount < EMAIL_VERIFICATION_MAX_SENDS_PER_WINDOW;

  return {
    enabled,
    verified,
    emailChanged: resolved.emailChanged,
    verifiedAt: verified ? (pref?.verifiedAt ?? null) : null,
    hasRecord: Boolean(pref),
    eligible: eligibility.ok,
    ineligibleReason: eligibility.ok ? null : eligibility.reason,
    activeChallengeExpiresAt,
    cooldownUntil,
    canSendCode,
    emailMasked: maskEmailForDisplay(user.email),
    mailConfigured,
  };
}

export async function disableApplicationEmails(
  db: PrismaClient,
  user: EmailPreferenceUser,
): Promise<
  | { ok: true; cancelledCount: number }
  | { ok: false; reason: "demo_user" | "suspended_user" }
> {
  if (user.isDemo) return { ok: false, reason: "demo_user" };
  if (user.suspendedAt !== null) return { ok: false, reason: "suspended_user" };

  const cancelledCount = await db.$transaction(async (tx) => {
    await tx.applicationEmailPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        enabled: false,
        verifiedAt: null,
        verifiedEmailHash: null,
      },
      update: {
        enabled: false,
        verifiedAt: null,
        verifiedEmailHash: null,
      },
    });
    await tx.emailVerificationChallenge.updateMany({
      where: { userId: user.id },
      data: { codeHash: "", expiresAt: new Date(0) },
    });
    const cancelled = await tx.applicationEmailJob.updateMany({
      where: { userId: user.id, state: "QUEUED" },
      data: {
        state: "CANCELLED",
        lastError: "user_opted_out",
        claimToken: null,
      },
    });
    return cancelled.count;
  });

  return { ok: true, cancelledCount };
}

export type RequestVerificationCodeResult =
  | { ok: true; expiresAt: Date }
  | {
      ok: false;
      reason:
        | "demo_user"
        | "suspended_user"
        | "invalid_recipient"
        | "excluded_domain"
        | "email_unconfigured"
        | "cooldown"
        | "rate_limited"
        | "delivery_failed";
      retryAfterSeconds?: number;
    };

export async function requestApplicationEmailVerificationCode(
  db: PrismaClient,
  user: EmailPreferenceUser,
  options?: {
    config?: FollowupEmailConfigResult;
    now?: () => number;
    fetchImpl?: typeof fetch;
    limiter?: FollowupEmailLimiter;
    sleep?: (ms: number) => Promise<void>;
    codeGenerator?: () => string;
    onWarn?: (warning: GasEmailWarning) => void;
  },
): Promise<RequestVerificationCodeResult> {
  const eligibility = isEligibleFollowupRecipient(user);
  if (!eligibility.ok) {
    return { ok: false, reason: eligibility.reason };
  }

  const config = options?.config ?? readFollowupEmailConfig(process.env);
  if (config.status !== "ready") {
    return { ok: false, reason: "email_unconfigured" };
  }

  const nowFn = options?.now ?? Date.now;
  const nowMs = nowFn();
  const now = new Date(nowMs);
  const expiresAt = new Date(nowMs + EMAIL_VERIFICATION_CODE_TTL_MS);
  const emailHash = computeEmailBindingHash(user.id, eligibility.email);
  const code = (options?.codeGenerator ?? generateVerificationCode)();
  const codeHash = hashVerificationCode(user.id, emailHash, code);

  const reserved = await db.$transaction(async (tx) => {
    const existing = await tx.emailVerificationChallenge.findUnique({
      where: { userId: user.id },
    });

    if (!existing) {
      try {
        await tx.emailVerificationChallenge.create({
          data: {
            userId: user.id,
            emailHash,
            codeHash,
            expiresAt,
            attempts: 0,
            sendCount: 1,
            windowStart: now,
            lastSentAt: now,
          },
        });
        return { ok: true as const };
      } catch {
        return { ok: false as const, reason: "cooldown" as const, retryAfterSeconds: 60 };
      }
    }

    const elapsedCooldown = nowMs - existing.lastSentAt.getTime();
    if (elapsedCooldown < EMAIL_VERIFICATION_COOLDOWN_MS) {
      return {
        ok: false as const,
        reason: "cooldown" as const,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((EMAIL_VERIFICATION_COOLDOWN_MS - elapsedCooldown) / 1000),
        ),
      };
    }

    const windowExpired =
      nowMs - existing.windowStart.getTime() >= EMAIL_VERIFICATION_WINDOW_MS;
    const nextSendCount = windowExpired ? 1 : existing.sendCount + 1;
    if (!windowExpired && existing.sendCount >= EMAIL_VERIFICATION_MAX_SENDS_PER_WINDOW) {
      const windowLeft =
        EMAIL_VERIFICATION_WINDOW_MS - (nowMs - existing.windowStart.getTime());
      return {
        ok: false as const,
        reason: "rate_limited" as const,
        retryAfterSeconds: Math.max(1, Math.ceil(windowLeft / 1000)),
      };
    }

    const updated = await tx.emailVerificationChallenge.updateMany({
      where: {
        userId: user.id,
        sendCount: existing.sendCount,
        lastSentAt: existing.lastSentAt,
      },
      data: {
        emailHash,
        codeHash,
        expiresAt,
        attempts: 0,
        sendCount: nextSendCount,
        windowStart: windowExpired ? now : existing.windowStart,
        lastSentAt: now,
      },
    });
    if (!updated.count) {
      return {
        ok: false as const,
        reason: "cooldown" as const,
        retryAfterSeconds: 60,
      };
    }
    return { ok: true as const };
  });

  if (!reserved.ok) {
    return reserved;
  }

  const notificationId = `email-verify:${user.id}:${nowMs}`;
  const sendResult = await sendGasEmail({
    eventPrefix: "verification_email",
    config,
    notificationId,
    user: {
      email: eligibility.email,
      locale: user.locale,
      isDemo: user.isDemo,
      suspendedAt: user.suspendedAt,
    },
    render: () => renderEmailVerificationEmail({ locale: user.locale, code }),
    fetchImpl: options?.fetchImpl,
    limiter: options?.limiter,
    now: nowFn,
    sleep: options?.sleep,
    onWarn: options?.onWarn ?? emitGasEmailWarning,
  });

  if (!sendResult.ok) {
    // Keep sendCount/lastSentAt intact for rate limiting while invalidating the undelivered code.
    await db.emailVerificationChallenge
      .updateMany({
        where: { userId: user.id, codeHash },
        data: { codeHash: "", expiresAt: new Date(0) },
      })
      .catch(() => {});
    return { ok: false, reason: "delivery_failed" };
  }

  return { ok: true, expiresAt };
}

export type ConfirmVerificationCodeResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "demo_user"
        | "suspended_user"
        | "invalid_recipient"
        | "excluded_domain"
        | "invalid_format"
        | "expired_or_missing"
        | "invalid_code"
        | "too_many_attempts";
      remainingAttempts?: number;
    };

export async function confirmApplicationEmailVerificationCode(
  db: PrismaClient,
  user: EmailPreferenceUser,
  rawCode: unknown,
  options?: { now?: () => number },
): Promise<ConfirmVerificationCodeResult> {
  const eligibility = isEligibleFollowupRecipient(user);
  if (!eligibility.ok) {
    return { ok: false, reason: eligibility.reason };
  }
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!OTP_PATTERN.test(code)) {
    return { ok: false, reason: "invalid_format" };
  }

  const now = new Date((options?.now ?? Date.now)());
  const emailHash = computeEmailBindingHash(user.id, eligibility.email);

  return db.$transaction(async (tx) => {
    const challenge = await tx.emailVerificationChallenge.findUnique({
      where: { userId: user.id },
    });
    if (
      !challenge ||
      !challenge.codeHash ||
      challenge.emailHash !== emailHash ||
      challenge.expiresAt <= now
    ) {
      return { ok: false as const, reason: "expired_or_missing" as const };
    }
    if (challenge.attempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS) {
      await tx.emailVerificationChallenge.updateMany({
        where: { userId: user.id, codeHash: challenge.codeHash },
        data: { codeHash: "", expiresAt: new Date(0) },
      });
      return { ok: false as const, reason: "too_many_attempts" as const };
    }

    // Atomically increment attempts before verifying so concurrent guesses cannot bypass the cap.
    const bumped = await tx.emailVerificationChallenge.updateMany({
      where: {
        userId: user.id,
        emailHash,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
        attempts: { lt: EMAIL_VERIFICATION_MAX_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });
    if (!bumped.count) {
      return { ok: false as const, reason: "expired_or_missing" as const };
    }

    const matched = verifyVerificationCodeHash(
      user.id,
      emailHash,
      code,
      challenge.codeHash,
    );
    if (!matched) {
      const latest = await tx.emailVerificationChallenge.findUnique({
        where: { userId: user.id },
        select: { attempts: true, codeHash: true },
      });
      const nextAttempts = latest?.attempts ?? challenge.attempts + 1;
      if (nextAttempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS) {
        if (latest?.codeHash === challenge.codeHash) {
          await tx.emailVerificationChallenge.updateMany({
            where: { userId: user.id, codeHash: challenge.codeHash },
            data: { codeHash: "", expiresAt: new Date(0) },
          });
        }
        return { ok: false as const, reason: "too_many_attempts" as const };
      }
      return {
        ok: false as const,
        reason: "invalid_code" as const,
        remainingAttempts: EMAIL_VERIFICATION_MAX_ATTEMPTS - nextAttempts,
      };
    }

    // Consume this exact challenge atomically before enabling so concurrent confirmations cannot reuse it,
    // while keeping lastSentAt/windowStart/sendCount intact for send rate limits.
    const consumed = await tx.emailVerificationChallenge.updateMany({
      where: {
        userId: user.id,
        emailHash,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
      },
      data: { codeHash: "", expiresAt: new Date(0) },
    });
    if (!consumed.count) {
      return { ok: false as const, reason: "expired_or_missing" as const };
    }

    await tx.applicationEmailPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        enabled: true,
        verifiedAt: now,
        verifiedEmailHash: emailHash,
      },
      update: {
        enabled: true,
        verifiedAt: now,
        verifiedEmailHash: emailHash,
      },
    });
    return { ok: true as const };
  });
}
