"use server";
import { basicSchema } from "@/lib/member-basic";
import { seal } from "@/server/adoption/private-data";
import { z } from "zod";
import { hash } from "bcryptjs";
import { signIn, signOut } from "@/auth";
import { db } from "@/server/db";
import { allow } from "@/server/rate";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { mergeAnonymous } from "@/server/merge";
import { currentUser } from "@/server/session";
import { returnPath } from "@/lib/returnPath";
import { AuthError } from "next-auth";
import { Prisma } from "@prisma/client";
export async function authenticate(f: FormData) {
  const email = String(f.get("email") || "")
      .trim()
      .toLowerCase(),
    password = String(f.get("password") || "");
  try {
    await signIn("credentials", { email, password, redirect: false });
  } catch (err) {
    if (err instanceof AuthError)
      redirect(
        "/auth/login?error=1&next=" +
          encodeURIComponent(returnPath(f.get("next"))),
      );
    throw err;
  }
  const user = await db.user.findUniqueOrThrow({
    where: { email },
    select: { id: true, role: true },
  });
  const jar = await cookies();
  const anon = jar.get("paw_anon")?.value;
  if (anon) {
    await mergeAnonymous(user.id, anon);
    jar.delete("paw_anon");
  }
  const next = returnPath(f.get("next"));
  if (next) redirect(next);
  redirect(
    user.role === "ADMIN"
      ? "/admin"
      : user.role === "SHELTER_STAFF"
        ? "/shelter"
        : "/me",
  );
}
export async function register(f: FormData) {
  const basic = basicSchema.safeParse(Object.fromEntries(f));
  const r = z
    .object({
      email: z.email().toLowerCase(),
      password: z.string().min(8).max(72),
      name: z.string().trim().min(1).max(50),
      consent: z.literal("on"),
    })
    .safeParse(Object.fromEntries(f));
  const retry = (reason: string) =>
    "/auth/register?error=" +
    reason +
    "&next=" +
    encodeURIComponent(returnPath(f.get("next")));
  if (
    !basic.success &&
    basic.error.issues.some((i) => i.message === "household")
  )
    redirect(retry("household"));
  if (!basic.success || !r.success) redirect(retry("details"));
  if (Buffer.byteLength(r.data.password) > 72) redirect(retry("length"));
  if (
    !allow("registration:" + r.data.email, 5) ||
    !allow("registration-total", 300)
  )
    redirect(retry("limit"));
  const { email, password, name } = r.data;
  try {
    await db.user.create({
      data: {
        email,
        basic: { create: { encrypted: seal(basic.data) } },
        applicationEmailPreference: {
          create: {
            enabled: false,
            verifiedAt: null,
            verifiedEmailHash: null,
          },
        },
        passwordHash: await hash(password, 12),
        name,
        role: "ADOPTER",
        locale: "zh-TW",
        consentVersion: "2026-12-08",
        consentAt: new Date(),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    )
      redirect(
        "/auth/register?error=1&next=" +
          encodeURIComponent(returnPath(f.get("next"))),
      );
    throw err;
  }
  await authenticate(f);
}
export async function logout() {
  await signOut({ redirectTo: "/" });
}
export async function finish() {
  const user = await currentUser();
  const jar = await cookies();
  const anon = jar.get("paw_anon")?.value;
  if (user && anon) {
    await mergeAnonymous(user.id, anon);
    jar.delete("paw_anon");
  }
  redirect(
    user?.role === "ADMIN"
      ? "/admin"
      : user?.role === "SHELTER_STAFF"
        ? "/shelter"
        : "/me",
  );
}
