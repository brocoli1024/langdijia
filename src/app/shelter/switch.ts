"use server";

import { managedShelters } from "@/server/session";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { ACTIVE_SHELTER_COOKIE } from "@/server/session";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

export async function switchShelter(formData: FormData) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/auth/login?next=%2Fshelter");
  }

  const parsed = z
    .string()
    .trim()
    .min(1)
    .max(120)
    .safeParse(formData.get("activeShelter"));
  if (!parsed.success) {
    redirect("/shelter");
  }
  const targetShelterId = parsed.data;

  const allowed = await db.shelter.findFirst({
    where: { ...managedShelters(session.user.id), id: targetShelterId },
    select: { id: true },
  });
  if (!allowed) {
    redirect("/shelter");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_SHELTER_COOKIE, targetShelterId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/shelter", "layout");
  redirect("/shelter");
}
