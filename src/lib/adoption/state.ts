export const OPEN_APPLICATION_STATUSES = [
  "SUBMITTED",
  "IN_REVIEW",
  "NEED_INFO",
  "HOME_VISIT",
] as const;
export function isOpenApplicationStatus(status: string): boolean {
  return (OPEN_APPLICATION_STATUSES as readonly string[]).includes(status);
}
export const transitions: Record<string, readonly string[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["IN_REVIEW", "WITHDRAWN"],
  IN_REVIEW: ["NEED_INFO", "HOME_VISIT", "WITHDRAWN"],
  NEED_INFO: ["IN_REVIEW", "WITHDRAWN"],
  HOME_VISIT: ["APPROVED", "REJECTED", "WITHDRAWN"],
  APPROVED: [],
  REJECTED: [],
  WITHDRAWN: [],
};
export function allowedTransition(
  from: string,
  to: string,
  actor: "owner" | "staff",
) {
  if (!transitions[from]?.includes(to)) return false;
  const ownerAction =
    to === "WITHDRAWN" || from === "DRAFT" || from === "NEED_INFO";
  return actor === (ownerAction ? "owner" : "staff");
}
export function canReview(
  user: { role: string; shelterId: string | null },
  shelterId: string,
) {
  return user.role === "SHELTER_STAFF" && user.shelterId === shelterId;
}
