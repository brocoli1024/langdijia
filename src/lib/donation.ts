export function splitAmount(
  amount: number,
  groups: { id: string; count: number }[],
) {
  const sum = groups.reduce((a, b) => a + b.count, 0);
  if (!groups.length) throw new Error("No shelters");
  const entries = groups
    .map((g) => ({
      id: g.id,
      raw: amount * (sum ? g.count / sum : 1 / groups.length),
    }))
    .sort((a, b) => (b.raw % 1) - (a.raw % 1) || a.id.localeCompare(b.id));
  let extra = amount - entries.reduce((a, g) => a + Math.floor(g.raw), 0);
  return entries
    .map((g) => ({
      shelterId: g.id,
      amount: Math.floor(g.raw) + (extra-- > 0 ? 1 : 0),
    }))
    .filter((g) => g.amount > 0);
}
export function reallocateDonation(status: string) {
  return ["ADOPTED", "TRANSFERRED", "DECEASED"].includes(status);
}
export function fundProgress(paid: number, goal: number) {
  return goal > 0 ? Math.min(100, Math.max(0, (100 * paid) / goal)) : 0;
}
