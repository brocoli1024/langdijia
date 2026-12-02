import { headers } from "next/headers";
import { returnPath } from "@/lib/returnPath";
import { auth } from "@/auth";
import { db } from "./db";
import { redirect } from "next/navigation";
export async function currentUser() {
  const s = await auth();
  return s?.user?.id ? db.user.findUnique({ where: { id: s.user.id } }) : null;
}
export async function requireUser() {
  const u = await currentUser();
  if (!u) {
    const next = returnPath((await headers()).get("x-return-path"));
    redirect(
      next && next !== "/me"
        ? "/auth/login?next=" + encodeURIComponent(next)
        : "/auth/login",
    );
  }
  return u;
}
