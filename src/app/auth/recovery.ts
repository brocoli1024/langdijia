"use server";
import { randomBytes, createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { allow } from "@/server/rate";
import { basicSchema } from "@/lib/member-basic";
import { seal } from "@/server/adoption/private-data";
const digest = (code: string) =>
  createHash("sha256").update(code).digest("hex");
const emailOf = (f: FormData) =>
  String(f.get("email") ?? "")
    .trim()
    .toLowerCase();
export async function updateProfile(f: FormData) {
  const u = await requireUser(),
    a = basicSchema.safeParse(Object.fromEntries(f)),
    name = z.string().trim().min(1).max(50).safeParse(f.get("name"));
  if (u.isDemo || !a.success || !name.success) redirect("/me/profile?error=1");
  const encrypted = seal(a.data);
  await db.user.update({
    where: { id: u.id },
    data: {
      name: name.data,
      basic: { upsert: { create: { encrypted }, update: { encrypted } } },
    },
  });
  revalidatePath("/me");
  redirect("/me/profile?saved=1");
}
export async function issueBackup(_: string, f: FormData) {
  const u = await requireUser();
  if (
    u.isDemo ||
    !allow("backup:" + u.id, 5, 300000) ||
    !(await compare(String(f.get("password") ?? ""), u.passwordHash))
  )
    return "error";
  const code = randomBytes(18).toString("hex");
  const ok = await db.$transaction(async (tx) => {
    if (
      !(await tx.user.count({
        where: { id: u.id, passwordHash: u.passwordHash },
      }))
    )
      return false;
    const userId = u.id,
      kind = "backup",
      data = { digest: digest(code), expiresAt: null };
    await tx.recoveryCode.upsert({
      where: { userId_kind: { userId, kind } },
      create: { userId, kind, ...data },
      update: data,
    });
    return true;
  });
  if (ok) revalidatePath("/me");
  return ok ? code : "error";
}
export async function requestCode(f: FormData) {
  const email = emailOf(f),
    key = process.env.RESEND_API_KEY,
    from = process.env.RESET_FROM;
  if (!key || !from) redirect("/auth/reset?state=offline");
  if (
    z.email().safeParse(email).success &&
    allow("mail-total", 40, 60000) &&
    allow("mail:" + email, 3, 900000)
  ) {
    const u = await db.user.findUnique({ where: { email } });
    if (u && !u.isDemo) {
      const code = randomBytes(16).toString("hex"),
        userId = u.id,
        kind = "email",
        data = {
          digest: digest(code),
          expiresAt: new Date(Date.now() + 900000),
        };
      await db.recoveryCode.upsert({
        where: { userId_kind: { userId, kind } },
        create: { userId, kind, ...data },
        update: data,
      });
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from,
            to: [email],
            subject: "浪抵家｜密碼重設 Password reset",
            text:
              "一次性驗證碼，15 分鐘內有效。請勿轉傳。若非本人操作請忽略。\nOne-time code, valid for 15 minutes. Do not share it. Ignore if you did not request this.\n" +
              code,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw Error("delivery");
      } catch {
        await db.recoveryCode.deleteMany({
          where: { userId, kind, digest: data.digest },
        });
        console.warn("Password reset delivery failed");
      }
    }
  }
  redirect("/auth/reset?state=requested");
}
export async function resetPassword(f: FormData) {
  const email = emailOf(f),
    code = String(f.get("code") ?? "")
      .trim()
      .toLowerCase(),
    password = String(f.get("password") ?? "");
  const fail = "/auth/reset?state=invalid";
  if (
    !z.email().safeParse(email).success ||
    !/^([a-f0-9]{32}|[a-f0-9]{36})$/.test(code) ||
    !allow("reset:" + email, 10, 900000)
  )
    redirect(fail);
  if (
    password.length < 8 ||
    Buffer.byteLength(password) > 72 ||
    password !== f.get("confirm")
  )
    redirect("/auth/reset?state=password");
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, isDemo: true },
  });
  if (!user || user.isDemo) redirect(fail);
  const userId = user.id,
    match = { userId, digest: digest(code) };
  if (!(await db.recoveryCode.count({ where: match }))) redirect(fail);
  const passwordHash = await hash(password, 12);
  const ok = await db.$transaction(async (tx) => {
    const used = await tx.recoveryCode.deleteMany({
      where: {
        ...match,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (!used.count) return false;
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    return true;
  });
  redirect(ok ? "/auth/login?reset=1" : fail);
}
