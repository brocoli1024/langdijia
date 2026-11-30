import { requireUser } from "./session";
import { notFound } from "next/navigation";
export async function staff() {
  const u = await requireUser();
  if (u.role !== "SHELTER_STAFF" || !u.shelterId) notFound();
  return { ...u, shelterId: u.shelterId };
}
export async function admin() {
  const u = await requireUser();
  if (u.role !== "ADMIN") notFound();
  return u;
}
