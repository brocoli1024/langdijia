export interface MatchCandidateRank {
  petId: string;
  fitScore: number;
  hard: boolean;
  reasons: string[];
  cautions: string[];
  firstWeekTips: string[];
  /** Optional 5-dimension score signature (e.g. "20,18,19,17,20") used strictly as a deterministic tie-breaker among equal fitScores. */
  dimensionSignature?: string;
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
  /** Number of duplicate seats (1..2) replaced by nearby distinct-score, distinct-dimension suitable candidates. */
  diversityComparisonCount?: number;
  rerunFromId?: string;
}

export const MAX_COMPARISON_SCORE_DIFF = 3;
export const MIN_COMPARISON_FIT_SCORE = 70;
const DIVERSITY_COMPARISON_LIMIT = 5;
const DIVERSITY_KEEP_TOP = 3;
const DIVERSITY_MIN_TIE_COUNT = 4;
const DIVERSITY_MAX_SWAPS = 2;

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

/**
 * Picks up to `limit` items from a score-descending ordered pool without ever
 * lowering ranking scores: all items strictly above the cutoff score are kept,
 * and within the cutoff tie group candidates with distinct `dimensionSignature`
 * values are prioritized deterministically (falling back to `petId` order).
 */
function pickWithDiverseTies<T extends MatchCandidateRank>(
  orderedPool: readonly T[],
  limit: number,
  seedSignatures?: ReadonlySet<string>,
): T[] {
  if (limit <= 0 || orderedPool.length === 0) return [];
  if (orderedPool.length <= limit) return [...orderedPool];

  const hasAnySignature = orderedPool.some(
    (item) => typeof item.dimensionSignature === "string" && item.dimensionSignature.length > 0,
  );
  if (!hasAnySignature) {
    return orderedPool.slice(0, limit);
  }

  const cutoffScore = orderedPool[limit - 1].fitScore;
  const above = orderedPool.filter((item) => item.fitScore > cutoffScore);
  const tieGroup = orderedPool.filter((item) => item.fitScore === cutoffScore);
  const need = limit - above.length;

  if (tieGroup.length <= need) {
    return [...above, ...tieGroup];
  }

  const usedSignatures = new Set<string>(seedSignatures);
  for (const item of above) {
    if (item.dimensionSignature) usedSignatures.add(item.dimensionSignature);
  }

  const chosen: T[] = [];
  const remaining: T[] = [];
  for (const item of tieGroup) {
    const sig = item.dimensionSignature;
    if (chosen.length < need && sig && !usedSignatures.has(sig)) {
      usedSignatures.add(sig);
      chosen.push(item);
    } else {
      remaining.push(item);
    }
  }

  if (chosen.length < need) {
    chosen.push(...remaining.slice(0, need - chosen.length));
  }

  return [...above, ...chosen];
}

function rotateWithPreviousExclusion<T extends MatchCandidateRank>(
  pool: readonly T[],
  limit: number,
  previousShownSet: ReadonlySet<string>,
  seedSignatures?: ReadonlySet<string>,
): T[] {
  const notPrevious = pool.filter((item) => !previousShownSet.has(item.petId));
  const inPrevious = pool.filter((item) => previousShownSet.has(item.petId));
  if (notPrevious.length >= limit) {
    return pickWithDiverseTies(notPrevious, limit, seedSignatures);
  }
  const used = new Set<string>(seedSignatures);
  for (const item of notPrevious) {
    if (item.dimensionSignature) used.add(item.dimensionSignature);
  }
  const fill = pickWithDiverseTies(inPrevious, limit - notPrevious.length, used);
  return [...notPrevious, ...fill];
}

function hasDimensionSignature<T extends MatchCandidateRank>(item: T): boolean {
  return (
    typeof item.dimensionSignature === "string" &&
    item.dimensionSignature.length > 0
  );
}

interface DiversityComparisonOutcome<T extends MatchCandidateRank> {
  selected: T[];
  diversityComparisonCount: number;
}

/**
 * When AI 5-dimension signatures exist and 5 non-hard suitable candidates are
 * selected, if 4 or more of the original top 5 share the same fitScore:
 * - Always keeps the original top 3 (including original #1).
 * - Only duplicate seats among ranks 4-5 (same tie score AND repeating an
 *   already-kept dimensionSignature) may be replaced (at most 2 seats).
 * - Replacement candidates must be non-hard, have a distinct dimensionSignature,
 *   score >= MIN_COMPARISON_FIT_SCORE (70), and sit 1..3 points below the
 *   displaced slot's score. Prefers distinct total scores among all shown items,
 *   then closest score and petId order.
 * - Never alters any fitScore or full rankings, and never overrides caller
 *   eligibility constraints (unseen priority / previous-page exclusion).
 */
function applyDiversityComparisons<T extends MatchCandidateRank>(
  initialSelected: readonly T[],
  eligibleComparisonPool: readonly T[],
  options?: {
    protectedIds?: ReadonlySet<string>;
    preferReplaceIds?: ReadonlySet<string>;
  },
): DiversityComparisonOutcome<T> {
  const sorted = sortByScoreAndId(initialSelected);
  if (
    sorted.length !== DIVERSITY_COMPARISON_LIMIT ||
    !sorted.every((item) => !item.hard && hasDimensionSignature(item))
  ) {
    return { selected: sorted, diversityComparisonCount: 0 };
  }

  const scoreCounts = new Map<number, number>();
  for (const item of sorted) {
    scoreCounts.set(item.fitScore, (scoreCounts.get(item.fitScore) ?? 0) + 1);
  }
  let tieScore: number | undefined;
  let maxTieCount = 0;
  for (const [score, count] of scoreCounts) {
    if (count > maxTieCount) {
      maxTieCount = count;
      tieScore = score;
    }
  }
  if (tieScore === undefined || maxTieCount < DIVERSITY_MIN_TIE_COUNT) {
    return { selected: sorted, diversityComparisonCount: 0 };
  }

  const keptSignatures = new Set<string>();
  const usedScores = new Set<number>();
  for (const item of sorted.slice(0, DIVERSITY_KEEP_TOP)) {
    keptSignatures.add(item.dimensionSignature!);
    usedScores.add(item.fitScore);
  }

  const selectedIds = new Set(sorted.map((item) => item.petId));
  const finalSlots = [...sorted];
  const protectedIds = options?.protectedIds;
  const preferReplaceIds = options?.preferReplaceIds;

  const replaceableIndices: number[] = [];
  for (let idx = DIVERSITY_KEEP_TOP; idx < sorted.length; idx++) {
    const slot = sorted[idx];
    const sig = slot.dimensionSignature!;
    const isProtected = protectedIds?.has(slot.petId) === true;
    const isDuplicateScore = slot.fitScore === tieScore;
    const isDuplicateSig = keptSignatures.has(sig);
    if (!isProtected && isDuplicateScore && isDuplicateSig) {
      replaceableIndices.push(idx);
    } else {
      keptSignatures.add(sig);
      usedScores.add(slot.fitScore);
    }
  }

  if (replaceableIndices.length === 0) {
    return { selected: sorted, diversityComparisonCount: 0 };
  }

  replaceableIndices.sort((a, b) => {
    const aPref = preferReplaceIds?.has(sorted[a].petId) ? 0 : 1;
    const bPref = preferReplaceIds?.has(sorted[b].petId) ? 0 : 1;
    return aPref - bPref || b - a;
  });

  const pool = sortByScoreAndId(
    eligibleComparisonPool.filter(
      (cand) =>
        !selectedIds.has(cand.petId) &&
        !cand.hard &&
        hasDimensionSignature(cand) &&
        cand.fitScore >= MIN_COMPARISON_FIT_SCORE,
    ),
  );
  if (pool.length === 0) {
    return { selected: sorted, diversityComparisonCount: 0 };
  }

  const chosenReplacementIds = new Set<string>();
  let swapped = 0;

  for (const idx of replaceableIndices) {
    if (swapped >= DIVERSITY_MAX_SWAPS) break;
    const slot = finalSlots[idx];
    const valid = pool.filter((cand) => {
      if (chosenReplacementIds.has(cand.petId)) return false;
      const diff = slot.fitScore - cand.fitScore;
      if (diff <= 0 || diff > MAX_COMPARISON_SCORE_DIFF) return false;
      if (keptSignatures.has(cand.dimensionSignature!)) return false;
      return true;
    });
    if (valid.length === 0) continue;

    const distinctTotal = valid.find((cand) => !usedScores.has(cand.fitScore));
    const replacement = distinctTotal ?? valid[0];

    finalSlots[idx] = replacement;
    chosenReplacementIds.add(replacement.petId);
    keptSignatures.add(replacement.dimensionSignature!);
    usedScores.add(replacement.fitScore);
    swapped += 1;
  }

  return {
    selected: sortByScoreAndId(finalSlots),
    diversityComparisonCount: swapped,
  };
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
        ...(typeof r.diversityComparisonCount === "number" &&
        Number.isInteger(r.diversityComparisonCount) &&
        r.diversityComparisonCount >= 0 &&
        r.diversityComparisonCount <= DIVERSITY_MAX_SWAPS
          ? { diversityComparisonCount: r.diversityComparisonCount }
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
    let sortedSelected: T[];
    let diversityComparisonCount = 0;
    if (suitable.length >= limit) {
      const initial = pickWithDiverseTies(suitable, limit);
      const compared = applyDiversityComparisons(initial, suitable);
      sortedSelected = compared.selected;
      diversityComparisonCount = compared.diversityComparisonCount;
    } else {
      sortedSelected = sortByScoreAndId([
        ...suitable,
        ...pickWithDiverseTies(
          hardList,
          limit - suitable.length,
          new Set(
            suitable
              .map((s) => s.dimensionSignature)
              .filter((sig): sig is string => Boolean(sig)),
          ),
        ),
      ]);
    }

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
        ...(diversityComparisonCount > 0 ? { diversityComparisonCount } : {}),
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
    let diversityComparisonCount = 0;
    let cycled = false;
    let cycleCount = previousCycleCount;
    let nextSeenIds: string[];

    if (unseen.length >= limit) {
      const initial = pickWithDiverseTies(unseen, limit);
      const compared = applyDiversityComparisons(initial, unseen);
      picked = compared.selected;
      diversityComparisonCount = compared.diversityComparisonCount;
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
        new Set(
          unseen
            .map((s) => s.dimensionSignature)
            .filter((sig): sig is string => Boolean(sig)),
        ),
      );
      const unseenIds = new Set(unseen.map((u) => u.petId));
      const comparisonPool = seenInPool.filter(
        (item) => !previousShownSet.has(item.petId),
      );
      const compared = applyDiversityComparisons(
        [...unseen, ...fill],
        comparisonPool,
        {
          protectedIds: unseenIds,
          preferReplaceIds: previousShownSet,
        },
      );
      picked = compared.selected;
      diversityComparisonCount = compared.diversityComparisonCount;
      cycled = true;
      cycleCount = previousCycleCount + 1;
      nextSeenIds = picked.map((item) => item.petId);
    } else {
      const initial = rotateWithPreviousExclusion(
        suitable,
        limit,
        previousShownSet,
      );
      const comparisonPool = suitable.filter(
        (item) => !previousShownSet.has(item.petId),
      );
      const compared = applyDiversityComparisons(initial, comparisonPool, {
        preferReplaceIds: previousShownSet,
      });
      picked = compared.selected;
      diversityComparisonCount = compared.diversityComparisonCount;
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
        ...(diversityComparisonCount > 0 ? { diversityComparisonCount } : {}),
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
