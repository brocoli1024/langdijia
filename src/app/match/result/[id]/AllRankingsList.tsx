"use client";
import { useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  SCORE_BAND_IDS,
  countByScoreBand,
  filterByScoreBand,
  scoreBandLabel,
  type ScoreBandId,
} from "@/lib/matching/score-bands";

export interface AllRankingViewItem {
  petId: string;
  name: string;
  breed: string;
  speciesLabel: string;
  size: string;
  photo: string;
  fitScore: number;
  hard: boolean;
  inTopBatch: boolean;
}

const PAGE_SIZE = 12;

export function MatchResultsSections({
  en,
  isLlm,
  scoringProvider,
  explanationProvider,
  topBatchCount,
  allItems,
  unavailableCount,
  prioritySection,
}: {
  en: boolean;
  isLlm: boolean;
  scoringProvider?: "llm" | "rules";
  explanationProvider?: "llm" | "rules";
  topBatchCount: number;
  allItems: AllRankingViewItem[] | null;
  unavailableCount: number;
  prioritySection: ReactNode;
}) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const effectiveScoring = scoringProvider ?? (isLlm ? "llm" : "rules");
  const effectiveExplain = explanationProvider ?? (isLlm ? "llm" : "rules");
  const priorityLabel =
    effectiveScoring === "llm"
      ? t("AI 優先推薦", "AI priority picks")
      : effectiveExplain === "llm"
        ? t("規則排序推薦（AI 說明）", "Rules-ranked picks (AI notes)")
        : t("規則優先推薦", "Rules priority picks");
  const [activeBand, setActiveBand] = useState<ScoreBandId>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const counts = useMemo(
    () => (allItems ? countByScoreBand(allItems) : null),
    [allItems],
  );
  const filtered = useMemo(
    () => (allItems ? filterByScoreBand(allItems, activeBand) : []),
    [allItems, activeBand],
  );
  const visibleItems = filtered.slice(0, visibleCount);
  const remaining = Math.max(0, filtered.length - visibleItems.length);

  function selectBand(band: ScoreBandId, scrollToList: boolean) {
    setActiveBand(band);
    setVisibleCount(PAGE_SIZE);
    if (scrollToList) {
      const target = document.getElementById("all-rankings");
      if (target) {
        const reduceMotion = window.matchMedia?.(
          "(prefers-reduced-motion: reduce)",
        )?.matches;
        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    }
  }

  return (
    <>
      <section
        className="match-overview-card"
        aria-label={t("配對結果總覽與分數區間", "Match overview and score bands")}
      >
        <div className="match-section-jumps">
          <a className="match-jump-link" href="#priority-picks">
            <span>{priorityLabel}</span>
            <strong>{topBatchCount}</strong>
          </a>
          <a className="match-jump-link" href="#all-rankings">
            <span>{t("所有配對結果", "All match results")}</span>
            <strong>
              {allItems ? allItems.length : t("需重配", "Rerun")}
            </strong>
          </a>
        </div>
        {counts ? (
          <>
            <p className="match-overview-hint">
              {t(
                "分數區間總覽（點擊可直接篩選所有配對結果，不會重跑 AI）：",
                "Score band overview (select to filter all match results without rerunning AI):",
              )}
            </p>
            <div
              className="match-band-bar"
              role="group"
              aria-label={t("分數區間快覽", "Score band quick filter")}
            >
              {SCORE_BAND_IDS.map((band) => (
                <button
                  key={band}
                  type="button"
                  className="match-band-btn"
                  data-band={band}
                  data-band-count={counts[band]}
                  aria-pressed={activeBand === band}
                  onClick={() => selectBand(band, true)}
                >
                  <span>{scoreBandLabel(band, en)}</span>
                  <span className="match-band-count">{counts[band]}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="match-overview-hint">
            {t(
              "此筆舊紀錄未包含完整候選快照，請點擊上方「重新配對」以建立可篩選的所有配對結果與各分數區間筆數。",
              "This legacy record has no full candidate snapshot. Select Rerun match above to generate all match results and score band counts.",
            )}
          </p>
        )}
      </section>

      {prioritySection}

      <section
        id="all-rankings"
        className="all-rankings-section"
        aria-labelledby="all-rankings-heading"
      >
        <h2 id="all-rankings-heading">
          {t("所有配對結果", "All match results")}
        </h2>
        <p className="all-rankings-intro">
          {t(
            "包含當批推薦與所有目前可領養、公開且收容所營運中的候選毛孩，依契合度降冪排列。篩選分數區間僅使用已保存快照，不會重跑 AI。",
            "Includes the priority batch and all currently available, visible companions from active shelters, sorted from highest to lowest compatibility. Filtering uses the saved snapshot and never reruns AI.",
          )}
        </p>

        {!allItems || !counts ? (
          <p className="match-empty-notice" role="status">
            {t(
              "這筆舊配對紀錄沒有儲存完整候選快照（allRankings），無法顯示全部毛孩或分數區間；系統不會假造資料。請點擊上方「重新配對」產生新版結果後再查看。",
              "This legacy match record does not include a full candidate snapshot, so complete rankings and score bands cannot be displayed. Nothing is fabricated. Select Rerun match above to generate a new result.",
            )}
          </p>
        ) : (
          <>
            <div
              className="match-band-bar"
              role="group"
              aria-label={t("依分數區間篩選", "Filter by score band")}
            >
              {SCORE_BAND_IDS.map((band) => (
                <button
                  key={band}
                  type="button"
                  className="match-band-btn"
                  data-filter-band={band}
                  aria-pressed={activeBand === band}
                  onClick={() => selectBand(band, false)}
                >
                  <span>{scoreBandLabel(band, en)}</span>
                  <span className="match-band-count">{counts[band]}</span>
                </button>
              ))}
            </div>

            <p
              className="all-rankings-status"
              role="status"
              aria-live="polite"
            >
              {en
                ? `Band "${scoreBandLabel(activeBand, true)}": showing ${visibleItems.length} of ${filtered.length} matching companion(s).`
                : `目前區間「${scoreBandLabel(activeBand, false)}」：顯示 ${visibleItems.length} / ${filtered.length} 隻符合毛孩。`}
              {unavailableCount > 0 &&
                (en
                  ? ` (${unavailableCount} former candidate(s) are no longer available or listed.)`
                  : `（另有 ${unavailableCount} 隻當時候選目前已領養、保留中或下架。）`)}
            </p>

            {filtered.length === 0 ? (
              <div className="match-empty-notice" role="status">
                <p>
                  {t(
                    "此分數區間目前沒有符合且可領養的毛孩。",
                    "No currently available companions fall in this score band.",
                  )}
                </p>
                {activeBand !== "all" && (
                  <button
                    type="button"
                    className="match-action-btn"
                    onClick={() => selectBand("all", false)}
                  >
                    {t("回到全部結果", "Back to all results")}
                  </button>
                )}
              </div>
            ) : (
              <>
                <ul className="all-rankings-list">
                  {visibleItems.map((item) => (
                    <li key={item.petId} className="all-ranking-item">
                      <Link
                        className="all-ranking-photo"
                        href={"/pets/" + item.petId}
                      >
                        <Image
                          unoptimized
                          src={item.photo}
                          alt={item.name}
                          width={160}
                          height={128}
                        />
                        {item.photo.startsWith("/pets/portraits/") && (
                          <span className="all-ranking-photo-tag">
                            {t("示意照", "Illustrative")}
                          </span>
                        )}
                      </Link>
                      <div className="all-ranking-body">
                        <div className="all-ranking-head">
                          <h3 className="all-ranking-name">
                            <Link href={"/pets/" + item.petId}>
                              {item.name}
                            </Link>
                          </h3>
                          <span
                            className="all-ranking-score"
                            data-score={item.fitScore}
                          >
                            {t("契合度", "Compatibility")}{" "}
                            <strong>{item.fitScore}%</strong>
                          </span>
                        </div>
                        <p className="all-ranking-meta">
                          {item.speciesLabel} · {item.size} · {item.breed}
                        </p>
                        {(item.inTopBatch || item.hard) && (
                          <div className="all-ranking-badges">
                            {item.inTopBatch && (
                              <span className="all-ranking-badge top">
                                {priorityLabel}
                              </span>
                            )}
                            {item.hard && (
                              <span className="all-ranking-badge hard">
                                {t(
                                  "硬衝突警示：條件有重大差異，請先與收容所討論",
                                  "Hard conflict: major mismatch — discuss with the shelter first",
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <Link
                        className="all-ranking-link"
                        href={"/pets/" + item.petId}
                      >
                        {t("查看詳情", "View details")}
                      </Link>
                    </li>
                  ))}
                </ul>

                {remaining > 0 && (
                  <div className="all-rankings-more">
                    <button
                      type="button"
                      className="match-action-btn"
                      onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    >
                      {en
                        ? `Load more (${remaining} remaining)`
                        : `載入更多（剩餘 ${remaining} 隻）`}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
