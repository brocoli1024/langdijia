export type SearchParamValue = string | string[] | undefined;

export function firstSearchParam(value: SearchParamValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function normalizePetQuery(value: SearchParamValue): string {
  const raw = Array.isArray(value)
    ? (value.find((item) => item.trim().length > 0) ?? value[0] ?? "")
    : (value ?? "");
  return raw.trim().slice(0, 60);
}

export function matchesPetName(
  petName: string,
  query: string,
  localize: (text: string) => string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    petName.toLowerCase().includes(needle) ||
    localize(petName).toLowerCase().includes(needle)
  );
}
