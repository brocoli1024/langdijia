import { cookies, headers } from "next/headers";
import { returnPath } from "@/lib/returnPath";
import { auth } from "@/auth";
import { db } from "./db";
import { redirect } from "next/navigation";

export const ACTIVE_SHELTER_COOKIE = "active_shelter";

export const organizationFilter = {
  name: { not: "會員送養" },
  description: { not: "會員送養 / Member listing" },
  pets: { none: { listing: { isNot: null } } },
};
export function managedShelters(userId: string) {
  return {
    ...organizationFilter,
    disabledAt: null,
    OR: [
      { staff: { some: { id: userId, role: "SHELTER_STAFF" } } },
      { grants: { some: { userId, user: { role: "SHELTER_STAFF" } } } },
    ],
  };
}
export async function currentUser() {
  const s = await auth();
  if (!s?.user?.id) return null;
  const u = await db.user.findUnique({ where: { id: s.user.id } });
  if (!u || u.suspendedAt) return null;
  if (u.role !== "SHELTER_STAFF") return u;
  const active = (await cookies()).get(ACTIVE_SHELTER_COOKIE)?.value;
  const ids = [active, u.shelterId].filter(
    (x): x is string => !!x && x.length <= 120,
  );
  const allowed = await db.shelter.findMany({
    where: { ...managedShelters(u.id), id: { in: ids } },
    select: { id: true },
  });
  return {
    ...u,
    shelterId: ids.find((id) => allowed.some((row) => row.id === id)) ?? null,
  };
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
