export interface MatchCandidateRank {
  petId: string;
  fitScore: number;
  hard: boolean;
  reasons: string[];
  cautions: string[];
  firstWeekTips: string[];
}

export interface MatchRotationMeta {
  seenIds: string[];
  lastShownIds: string[];
  eligibleCount: number;
  suitableCount: number;
  cycleCount: number;
  cycled: boolean;
  noAlternatives: boolean;
  comparisonAdded: boolean;
  comparisonPetId?: string;
  rerunFromId?: string;
}

export interface SelectMatchBatchOptions {
  limit?: number;
  isRerun?: boolean;
  seenIds?: readonly string[];
  previousCycleCount?: number;
  previousShownIds?: readonly string[];
  rerunFromId?: string;
}

export interface SelectMatchBatchResult<T extends MatchCandidateRank> {
  selected: T[];
  rotation: MatchRotationMeta;
}

function uniqueIds(ids: readonly string[] | undefined): string[] {
  if (!ids) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sortByScoreAndId<T extends MatchCandidateRank>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
  );
}

function rotateWithPreviousExclusion<T extends MatchCandidateRank>(
  pool: readonly T[],
  limit: number,
  previousShownSet: ReadonlySet<string>,
): T[] {
  const notPrevious = pool.filter((item) => !previousShownSet.has(item.petId));
  const inPrevious = pool.filter((item) => previousShownSet.has(item.petId));
  return [...notPrevious, ...inPrevious].slice(0, limit);
}

/**
 * Parses rotation metadata from stored MatchResult JSON.
 * Backward-compatible with legacy records that lack `rotation` by treating
 * their saved `rankings[].petId` as already seen.
 */
export function parseRotationMeta(
  raw: string | null | undefined,
): MatchRotationMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const rankingIds = Array.isArray(obj.rankings)
      ? uniqueIds(
          obj.rankings
            .map((item) =>
              item && typeof item === "object"
                ? (item as { petId?: unknown }).petId
                : undefined,
            )
            .filter((id): id is string => typeof id === "string"),
        )
      : [];

    const rawRotation = obj.rotation;
    if (
      rawRotation &&
      typeof rawRotation === "object" &&
      !Array.isArray(rawRotation)
    ) {
      const r = rawRotation as Record<string, unknown>;
      const seenIds = uniqueIds([
        ...(Array.isArray(r.seenIds)
          ? r.seenIds.filter((id): id is string => typeof id === "string")
          : []),
        ...rankingIds,
      ]);
      const lastShownIds = uniqueIds(
        Array.isArray(r.lastShownIds)
          ? r.lastShownIds.filter((id): id is string => typeof id === "string")
          : rankingIds,
      );
      return {
        seenIds,
        lastShownIds,
        eligibleCount:
          typeof r.eligibleCount === "number" && r.eligibleCount >= 0
            ? Math.floor(r.eligibleCount)
            : rankingIds.length,
        suitableCount:
          typeof r.suitableCount === "number" && r.suitableCount >= 0
            ? Math.floor(r.suitableCount)
            : rankingIds.length,
        cycleCount:
          typeof r.cycleCount === "number" && r.cycleCount >= 0
            ? Math.floor(r.cycleCount)
            : 0,
        cycled: r.cycled === true,
        noAlternatives: r.noAlternatives === true,
        comparisonAdded: r.comparisonAdded === true,
        ...(typeof r.comparisonPetId === "string"
          ? { comparisonPetId: r.comparisonPetId }
          : {}),
        ...(typeof r.rerunFromId === "string"
          ? { rerunFromId: r.rerunFromId }
          : {}),
      };
    }

    if (rankingIds.length === 0) return null;
    return {
      seenIds: rankingIds,
      lastShownIds: rankingIds,
      eligibleCount: rankingIds.length,
      suitableCount: rankingIds.length,
      cycleCount: 0,
      cycled: false,
      noAlternatives: false,
      comparisonAdded: false,
    };
  } catch {
    return null;
  }
}

/**
 * Selects the displayed batch from the full eligible ranked pool WITHOUT
 * altering any candidate's fitScore:
 * - Hard-flagged candidates never displace suitable candidates.
 * - On first run, preserves the highest-scoring suitable candidates (up to `limit`).
 * - On rerun, unseen suitable candidates are prioritized before cycling.
 * - When all suitable candidates are 5 or fewer, `noAlternatives` is flagged.
 */
export function selectMatchBatch<T extends MatchCandidateRank>(
  ranked: readonly T[],
  options: SelectMatchBatchOptions = {},
): SelectMatchBatchResult<T> {
  const limit = Math.max(1, options.limit ?? 5);
  const isRerun = options.isRerun === true;
  const previousCycleCount = Math.max(0, options.previousCycleCount ?? 0);
  const ordered = sortByScoreAndId(ranked);
  const suitable = ordered.filter((r) => !r.hard);
  const hardList = ordered.filter((r) => r.hard);
  const eligibleCount = ordered.length;
  const suitableCount = suitable.length;

  if (eligibleCount === 0) {
    return {
      selected: [],
      rotation: {
        seenIds: [],
        lastShownIds: [],
        eligibleCount: 0,
        suitableCount: 0,
        cycleCount: previousCycleCount,
        cycled: false,
        noAlternatives: true,
        comparisonAdded: false,
        ...(options.rerunFromId ? { rerunFromId: options.rerunFromId } : {}),
      },
    };
  }

  if (!isRerun) {
    const selected: T[] =
      suitable.length >= limit
        ? suitable.slice(0, limit)
        : [...suitable, ...hardList.slice(0, limit - suitable.length)];

    const sortedSelected = sortByScoreAndId(selected);
    const shownIds = sortedSelected.map((item) => item.petId);
    return {
      selected: sortedSelected,
      rotation: {
        seenIds: shownIds,
        lastShownIds: shownIds,
        eligibleCount,
        suitableCount,
        cycleCount: 0,
        cycled: false,
        noAlternatives: suitableCount >= limit ? false : eligibleCount <= limit,
        comparisonAdded: false,
      },
    };
  }

  const seenSet = new Set(uniqueIds(options.seenIds));
  const previousShownSet = new Set(uniqueIds(options.previousShownIds));

  // Primary pool: suitable candidates when we have enough to avoid hard conflicts;
  // otherwise keep ALL suitable candidates and rotate only the remaining hard slots.
  if (suitable.length >= limit) {
    const poolIds = new Set(suitable.map((item) => item.petId));
    const seenInPool = suitable.filter((item) => seenSet.has(item.petId));
    const unseen = suitable.filter((item) => !seenSet.has(item.petId));
    const carriedSeenIds = uniqueIds(options.seenIds).filter((id) =>
      poolIds.has(id),
    );

    if (suitable.length <= limit) {
      const sortedSelected = sortByScoreAndId(suitable.slice(0, limit));
      const shownIds = sortedSelected.map((item) => item.petId);
      return {
        selected: sortedSelected,
        rotation: {
          seenIds: shownIds,
          lastShownIds: shownIds,
          eligibleCount,
          suitableCount,
          cycleCount: previousCycleCount,
          cycled: false,
          noAlternatives: true,
          comparisonAdded: false,
          ...(options.rerunFromId ? { rerunFromId: options.rerunFromId } : {}),
        },
      };
    }

    let picked: T[];
    let cycled = false;
    let cycleCount = previousCycleCount;
    let nextSeenIds: string[];

    if (unseen.length >= limit) {
      picked = unseen.slice(0, limit);
      nextSeenIds = uniqueIds([
        ...carriedSeenIds,
        ...picked.map((item) => item.petId),
      ]);
    } else if (unseen.length > 0) {
      const need = limit - unseen.length;
      const fill = rotateWithPreviousExclusion(
        seenInPool,
        need,
        previousShownSet,
      );
      picked = [...unseen, ...fill];
      cycled = true;
      cycleCount = previousCycleCount + 1;
      nextSeenIds = picked.map((item) => item.petId);
    } else {
      picked = rotateWithPreviousExclusion(suitable, limit, previousShownSet);
      cycled = true;
      cycleCount = previousCycleCount + 1;
      nextSeenIds = picked.map((item) => item.petId);
    }

    const sortedSelected = sortByScoreAndId(picked);
    const shownIds = sortedSelected.map((item) => item.petId);
    return {
      selected: sortedSelected,
      rotation: {
        seenIds: uniqueIds(nextSeenIds),
        lastShownIds: shownIds,
        eligibleCount,
        suitableCount,
        cycleCount,
        cycled,
        noAlternatives: false,
        comparisonAdded: false,
        ...(options.rerunFromId ? { rerunFromId: options.rerunFromId } : {}),
      },
    };
  }

  // Fewer suitable candidates than `limit`: ALWAYS keep all suitable candidates.
  const hardNeeded = Math.max(0, limit - suitable.length);
  if (hardList.length <= hardNeeded) {
    const sortedSelected = sortByScoreAndId([...suitable, ...hardList]);
    const shownIds = sortedSelected.map((item) => item.petId);
    return {
      selected: sortedSelected,
      rotation: {
        seenIds: shownIds,
        lastShownIds: shownIds,
        eligibleCount,
        suitableCount,
        cycleCount: previousCycleCount,
        cycled: false,
        noAlternatives: true,
        comparisonAdded: false,
        ...(options.rerunFromId ? { rerunFromId: options.rerunFromId } : {}),
      },
    };
  }

  const hardPoolIds = new Set(hardList.map((item) => item.petId));
  const unseenHard = hardList.filter((item) => !seenSet.has(item.petId));
  const seenHard = hardList.filter((item) => seenSet.has(item.petId));
  const carriedHardSeen = uniqueIds(options.seenIds).filter((id) =>
    hardPoolIds.has(id),
  );

  let pickedHard: T[];
  let cycled = false;
  let cycleCount = previousCycleCount;
  let nextHardSeen: string[];

  if (unseenHard.length >= hardNeeded) {
    pickedHard = unseenHard.slice(0, hardNeeded);
    nextHardSeen = uniqueIds([
      ...carriedHardSeen,
      ...pickedHard.map((item) => item.petId),
    ]);
  } else if (unseenHard.length > 0) {
    const need = hardNeeded - unseenHard.length;
    const fill = rotateWithPreviousExclusion(
      seenHard,
      need,
      previousShownSet,
    );
    pickedHard = [...unseenHard, ...fill];
    cycled = true;
    cycleCount = previousCycleCount + 1;
    nextHardSeen = pickedHard.map((item) => item.petId);
  } else {
    pickedHard = rotateWithPreviousExclusion(
      hardList,
      hardNeeded,
      previousShownSet,
    );
    cycled = true;
    cycleCount = previousCycleCount + 1;
    nextHardSeen = pickedHard.map((item) => item.petId);
  }

  const sortedSelected = sortByScoreAndId([...suitable, ...pickedHard]);
  const shownIds = sortedSelected.map((item) => item.petId);
  return {
    selected: sortedSelected,
    rotation: {
      seenIds: uniqueIds([...suitable.map((s) => s.petId), ...nextHardSeen]),
      lastShownIds: shownIds,
      eligibleCount,
      suitableCount,
      cycleCount,
      cycled,
      noAlternatives: false,
      comparisonAdded: false,
      ...(options.rerunFromId ? { rerunFromId: options.rerunFromId } : {}),
    },
  };
}
