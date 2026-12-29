export type ShelterPetFilter = "all" | "listed" | "hidden";

export function parseShelterPetFilter(
  value: string | undefined,
): ShelterPetFilter {
  if (value === "listed" || value === "hidden") return value;
  return "all";
}

export function isPetListed(
  pet: { status: string; moderationStatus: string },
  shelterActive: boolean,
): boolean {
  return (
    shelterActive &&
    pet.status === "AVAILABLE" &&
    pet.moderationStatus === "VISIBLE"
  );
}

export function isPetHiddenFromQueue(pet: {
  status: string;
  moderationStatus: string;
}): boolean {
  return (
    pet.moderationStatus !== "VISIBLE" &&
    pet.status !== "PENDING" &&
    pet.status !== "ADOPTED"
  );
}

export function summarizeShelterPetCounts(
  pets: ReadonlyArray<{ status: string; moderationStatus: string }>,
  shelterActive: boolean,
): { total: number; listed: number; hidden: number } {
  let listed = 0;
  let hidden = 0;
  for (const pet of pets) {
    if (isPetListed(pet, shelterActive)) {
      listed += 1;
    } else if (isPetHiddenFromQueue(pet)) {
      hidden += 1;
    }
  }
  return { total: pets.length, listed, hidden };
}

export function shelterPetWhere(
  shelterId: string,
  filter: ShelterPetFilter,
) {
  if (filter === "listed") {
    return {
      shelterId,
      shelter: { disabledAt: null },
      status: "AVAILABLE" as const,
      moderationStatus: "VISIBLE" as const,
    };
  }
  if (filter === "hidden") {
    return {
      shelterId,
      moderationStatus: { not: "VISIBLE" },
      status: { notIn: ["PENDING", "ADOPTED"] },
    };
  }
  return { shelterId };
}

export function buildShelterHref(opts: {
  page?: number;
  petQuery?: string;
  petsFilter?: ShelterPetFilter;
  hash?: string;
}): string {
  const params = new URLSearchParams();
  if (opts.page && opts.page > 0) params.set("page", String(opts.page));
  if (opts.petQuery) params.set("pet", opts.petQuery);
  if (opts.petsFilter && opts.petsFilter !== "all") {
    params.set("pets", opts.petsFilter);
  }
  const qs = params.toString();
  const base = qs ? "/shelter?" + qs : "/shelter";
  return opts.hash ? `${base}#${opts.hash}` : base;
}
