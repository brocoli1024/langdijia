import { auth } from "@/auth";
import { db } from "./db";
import { redirect } from "next/navigation";
export async function currentUser() {
  const s = await auth();
  return s?.user?.id ? db.user.findUnique({ where: { id: s.user.id } }) : null;
}
export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/auth/login");
  return u;
}
