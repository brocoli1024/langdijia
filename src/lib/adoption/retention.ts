export function retentionCutoff(now: Date, days = 180) {
  if (!Number.isInteger(days) || days < 1)
    throw Error("Retention days must be positive");
  return new Date(now.getTime() - days * 86400000);
}
export function expired(
  status: string,
  decidedAt: Date | null,
  now: Date,
  days = 180,
) {
  return (
    ["REJECTED", "WITHDRAWN"].includes(status) &&
    !!decidedAt &&
    decidedAt <= retentionCutoff(now, days)
  );
}
