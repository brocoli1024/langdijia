"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import {
  confirmApplicationEmailVerificationCode,
  disableApplicationEmails,
  requestApplicationEmailVerificationCode,
} from "@/server/adoption/email-preference";

export type NotificationActionState = {
  kind: "idle" | "ok" | "error";
  code: string;
  retryAfterSeconds?: number;
  cancelledCount?: number;
  remainingAttempts?: number;
};

const otpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

export async function disableEmailAlertsAction(
  prev: NotificationActionState,
): Promise<NotificationActionState> {
  void prev;
  const user = await requireUser();
  const result = await disableApplicationEmails(db, user);
  if (!result.ok) {
    return { kind: "error", code: result.reason };
  }
  revalidatePath("/me");
  revalidatePath("/me/notifications");
  return {
    kind: "ok",
    code: "disabled",
    cancelledCount: result.cancelledCount,
  };
}

export async function sendEmailVerificationCodeAction(
  prev: NotificationActionState,
): Promise<NotificationActionState> {
  void prev;
  const user = await requireUser();
  // Always sends exclusively to the authenticated session user's own email; never reads a recipient from form input.
  const result = await requestApplicationEmailVerificationCode(db, user);
  if (!result.ok) {
    return {
      kind: "error",
      code: result.reason,
      ...(typeof result.retryAfterSeconds === "number"
        ? { retryAfterSeconds: result.retryAfterSeconds }
        : {}),
    };
  }
  revalidatePath("/me/notifications");
  return { kind: "ok", code: "code_sent" };
}

export async function confirmEmailVerificationCodeAction(
  _prev: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  const user = await requireUser();
  const parsed = otpSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) {
    return { kind: "error", code: "invalid_format" };
  }
  const result = await confirmApplicationEmailVerificationCode(
    db,
    user,
    parsed.data.code,
  );
  if (!result.ok) {
    return {
      kind: "error",
      code: result.reason,
      ...(typeof result.remainingAttempts === "number"
        ? { remainingAttempts: result.remainingAttempts }
        : {}),
    };
  }
  revalidatePath("/me");
  revalidatePath("/me/notifications");
  return { kind: "ok", code: "verified_enabled" };
}

export async function updateNotificationSettingsAction(
  prev: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  const intent = String(formData.get("intent") ?? "");
  if (intent === "disable") {
    return disableEmailAlertsAction(prev);
  }
  if (intent === "send_code") {
    return sendEmailVerificationCodeAction(prev);
  }
  if (intent === "verify_code") {
    return confirmEmailVerificationCodeAction(prev, formData);
  }
  return { kind: "error", code: "unknown_intent" };
}
