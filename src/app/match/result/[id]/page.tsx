import Image from "next/image";
import { petPhotos } from "@/lib/pet-photos";
import "./result.css";
import { matchText } from "@/lib/matching/copy";
import { parseUseSaved } from "@/lib/matching/answers";
import { parseRotationMeta } from "@/lib/matching/rotation";
import { parseAllRankings } from "@/lib/matching/score-bands";
import { parseScoreBreakdownsByPetId } from "@/lib/matching/dimensions";
import { resolveMatchSources } from "@/lib/matching/sources";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { language } from "@/server/language";
import { detectMatchMode, type explainMatches } from "@/server/ai/matching";
import { RerunMatchButton } from "./RerunMatchButton";
import {
  MatchResultsSections,
  type AllRankingViewItem,
} from "./AllRankingsList";
import { ScoreDetails } from "./ScoreDetails";
import "@/features/forms/forms.css";
export const dynamic = "force-dynamic";
export default async function Result({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const localize = await recordLabel();
  const { id } = await params;
  const { saved } = await searchParams;
  const u = await requireUser();
  const t = await language();
  const en = t("zh", "en") === "en";
  const row = await db.matchResult.findFirst({
    where: { id, userId: u.id },
    include: { lifestyleProfile: true },
  });
  if (!row) notFound();
  const r = JSON.parse(row.results) as Awaited<
    ReturnType<typeof explainMatches>
  >;
  const allSnapshot = parseAllRankings(row.results);
  const topBatchIds = new Set(r.rankings.map((x) => x.petId));
  const allPetIds = Array.from(
    new Set([
      ...r.rankings.map((x) => x.petId),
      ...(allSnapshot ?? []).map((x) => x.petId),
    ]),
  );
  const pets = await db.pet.findMany({
    where: { id: { in: allPetIds } },
    include: { shelter: { select: { disabledAt: true } } },
  });
  const petById = new Map(pets.map((p) => [p.id, p]));
  const isVisible = (p: (typeof pets)[number] | undefined) =>
    Boolean(p && p.moderationStatus === "VISIBLE" && !p.shelter.disabledAt);
  const isLiveAvailable = (p: (typeof pets)[number] | undefined) =>
    Boolean(isVisible(p) && p?.status === "AVAILABLE");
  const top = r.rankings
    .map((x) => petById.get(x.petId))
    .find((p) => isLiveAvailable(p));
  const useSaved = parseUseSaved(row.results);
  const rotation = parseRotationMeta(row.results);
  const sources = resolveMatchSources(row.results, row.provider, row.model);
  const scoreBreakdowns =
    sources.scoringProvider === "llm"
      ? parseScoreBreakdownsByPetId(row.results, r.rankings)
      : new Map();
  const isLlm =
    sources.scoringProvider === "llm" &&
    sources.explanationProvider === "llm";
  const nextMatchMode = detectMatchMode(process.env, u.id);
  const species = (s: string) =>
    s === "CAT" ? t("貓", "cat") : t("狗", "dog");
  let allItems: AllRankingViewItem[] | null = null;
  let unavailableCount = 0;
  if (allSnapshot !== null) {
    const liveItems: AllRankingViewItem[] = [];
    for (const entry of allSnapshot) {
      const p = petById.get(entry.petId);
      if (!p || !isLiveAvailable(p)) {
        unavailableCount += 1;
        continue;
      }
      liveItems.push({
        petId: p.id,
        name: localize(p.name),
        breed: localize(p.breed),
        speciesLabel: species(p.species),
        size: p.size,
        photo: petPhotos(p.photoUrls)[0],
        fitScore: entry.fitScore,
        hard: entry.hard,
        inTopBatch: topBatchIds.has(p.id),
      });
    }
    allItems = liveItems.sort(
      (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
    );
  }
  const speciesAdviceText = r.speciesAdvice
    ? matchText(r.speciesAdvice, en)
    : t(
        "這筆紀錄未包含獨立物種建議，可點擊「重新配對」產生新版分析。",
        "This record has no separate species advice. Select Rerun match to generate updated analysis.",
      );
  return (
    <div className="flow-wrap match-results">
      <h1>{t("你的配對結果", "Your matches")}</h1>
      {saved === "1" && (
        <p className="match-saved-banner" role="status" aria-live="polite">
          {t(
            "這次配對答案與結果已自動保存，之後可隨時修改答案或直接重新配對。",
            "Your answers and match results have been saved automatically. You can edit answers or rerun matching anytime.",
          )}
        </p>
      )}
      <p>
        {t(
          "分數為配對當時的紀錄，領養狀態以開啟此頁時為準。",
          "Scores are historical. Availability is checked when you open this page.",
        )}
      </p>
      <section
        className="match-analysis-card"
        aria-label={t("配對分析摘要", "Match analysis summary")}
      >
        <div className="match-analysis-head">
          <div className="match-source-badges">
            <span
              className={
                sources.scoringProvider === "llm"
                  ? "match-provider llm"
                  : "match-provider"
              }
            >
              {t("評分來源：", "Scoring: ")}
              {sources.scoringProvider === "llm"
                ? t("AI 匿名評分", "AI anonymous scoring")
                : t("規則評分", "Rules-based scoring")}
              {sources.scoringModel ? ` (${sources.scoringModel})` : ""}
            </span>
            <span
              className={
                sources.explanationProvider === "llm"
                  ? "match-provider llm"
                  : "match-provider"
              }
            >
              {t("解釋來源：", "Explanations: ")}
              {sources.explanationProvider === "llm"
                ? t("AI 輔助說明", "AI-assisted notes")
                : t("規則說明", "Rules-based notes")}
              {sources.explanationModel ? ` (${sources.explanationModel})` : ""}
            </span>
          </div>
          <span className="match-analysis-meta">
            {t("第", "Version ")} {row.lifestyleProfile.version}
            {en ? "" : " 版"} ·{" "}
            {useSaved
              ? t("套用已儲存偏好", "Saved preferences applied")
              : t("僅依問卷答案", "Questionnaire answers only")}
          </span>
        </div>
        {sources.scoringFallbackReason && (
          <p className="match-empty-notice" role="status">
            {t(
              "本次 AI 批次評分未完整通過或逾時，系統已誠實回退至規則評分並保留全部候選排名。",
              "AI batch scoring could not finish validly for all batches, so scoring honestly fell back to rules while preserving all candidate rankings.",
            )}
          </p>
        )}
        <h2>{t("分析摘要", "Analysis summary")}</h2>
        <p className="match-analysis-text">
          {matchText(r.overallSummary, en)}
        </p>
        <h3>{t("物種與相處建議", "Species and fit advice")}</h3>
        <p className="match-analysis-text">
          {top && (
            <>
              <strong>
                {t("優先認識", "Consider meeting")} {top.size} ·{" "}
                {species(top.species)}
                {en ? ". " : "。"}
              </strong>
            </>
          )}
          {speciesAdviceText}
        </p>
        <p className="match-analysis-note">
          {sources.explanationProvider === "llm"
            ? t(
                "本摘要由 AI 依匿名問卷與候選毛孩條件生成，僅供參考，不構成醫療診斷或領養保證；最終領養決定由收容所人員裁定。",
                "Generated by AI from anonymous questionnaire answers and candidate traits for reference only. Not a diagnosis or adoption guarantee; shelter staff make the final decision.",
              )
            : t(
                "本次顯示個人化規則分析，依你的問卷與候選條件整理；最終領養決定由收容所人員裁定。",
                "Showing personalized rules-based analysis based on your answers and candidate traits. Shelter staff make the final decision.",
              )}
        </p>
      </section>
      {!top && (
        <p className="match-empty-notice" role="status">
          {t(
            "目前沒有可申請的配對。這筆結果已保存，你可以修改答案放寬條件，或直接重新配對。",
            "No available matches right now. This result is saved; you can edit answers to relax restrictions or rerun matching.",
          )}
        </p>
      )}
      {rotation?.noAlternatives && rotation.eligibleCount > 0 && (
        <p className="match-empty-notice" role="status">
          {rotation.eligibleCount <= 5
            ? t(
                `目前符合條件的候選共有 ${rotation.eligibleCount} 隻（少於或等於 5 隻），沒有其他可替代名單。`,
                `Only ${rotation.eligibleCount} eligible pet(s) match right now (5 or fewer), so there are no alternative listings to rotate to.`,
              )
            : t(
                `符合條件且無重大衝突的候選共有 ${rotation.suitableCount} 隻（少於或等於 5 隻），沒有其他合適替代名單；為避免以高衝突候選取代合適者，這裡維持展示合適名單。`,
                `Only ${rotation.suitableCount} eligible pet(s) have no major conflicts (5 or fewer). No suitable alternatives remain, and high-conflict listings will not replace them.`,
              )}
        </p>
      )}
      {rotation?.cycled && (
        <p className="match-empty-notice" role="status">
          {t(
            `你已看過完整一輪合適候選，這次已循環至第 ${rotation.cycleCount + 1} 輪並優先避開上一頁名單。`,
            `You have viewed all suitable candidates once. Rotation has started cycle ${rotation.cycleCount + 1}, prioritizing listings not shown on the previous page.`,
          )}
        </p>
      )}
      {rotation?.comparisonAdded && (
        <p className="match-empty-notice" role="status">
          {t(
            "前段候選皆為 100 分，已額外納入一隻分數未滿分的合適毛孩供比較參考；所有分數均維持原始計算。",
            "All top matches scored 100%, so one suitable candidate below 100% was included for comparison. All scores reflect the original calculation.",
          )}
        </p>
      )}
      {(rotation?.diversityComparisonCount ?? 0) > 0 && (
        <p className="match-empty-notice" role="status">
          {t(
            `原前五名有 4 名以上同分且五項評分重複，已保留原前三名，並將 ${rotation!.diversityComparisonCount} 個重複席位換成原始分數相差 3 分內、分項與總分不同且適合的毛孩供比較參考。所有分數未變，完整原始排序可於「所有配對結果」查看。`,
            `Four or more of the original top 5 shared the same score and dimension profile, so the original top 3 were kept and ${
              rotation!.diversityComparisonCount === 1
                ? "1 duplicate slot was"
                : `${rotation!.diversityComparisonCount} duplicate slots were`
            } swapped with suitable pets with different total scores and dimension profiles within 3 points of the original score for comparison. All scores are unchanged, and the full original ranking is available under "All match results".`,
          )}
        </p>
      )}
      <div className="form-links match-result-actions">
        <Link
          className="match-action-btn"
          href={"/match?from=" + encodeURIComponent(id)}
        >
          {t("修改答案", "Edit answers")}
        </Link>
        <RerunMatchButton matchId={id} en={en} matchMode={nextMatchMode} />
        <a
          className="match-action-btn match-share-btn"
          download
          href={"/api/match/" + encodeURIComponent(id) + "/share"}
        >
          {t("下載分享圖", "Download share card")}
        </a>
      </div>
      <MatchResultsSections
        en={en}
        isLlm={isLlm}
        scoringProvider={sources.scoringProvider}
        explanationProvider={sources.explanationProvider}
        topBatchCount={r.rankings.length}
        allItems={allItems}
        unavailableCount={unavailableCount}
        prioritySection={
          <section
            id="priority-picks"
            className="match-priority-section"
            aria-labelledby="priority-picks-heading"
          >
            <h2 id="priority-picks-heading">
              {sources.scoringProvider === "llm"
                ? t("AI 優先推薦", "AI priority picks")
                : sources.explanationProvider === "llm"
                  ? t(
                      "規則排序優先推薦（AI 說明）",
                      "Rules-ranked priority picks (AI notes)",
                    )
                  : t(
                      "規則優先推薦",
                      "Rules priority picks",
                    )}
            </h2>
            <p className="match-priority-intro">
              {sources.scoringProvider === "llm" &&
              sources.explanationProvider === "llm"
                ? t(
                    `以下 ${r.rankings.length} 隻由 AI 匿名批次評分排序，並附 AI 細部說明。`,
                    `These ${r.rankings.length} companions were ranked by AI anonymous batch scoring with AI-assisted notes.`,
                  )
                : sources.scoringProvider === "llm"
                  ? t(
                      `以下 ${r.rankings.length} 隻由 AI 匿名批次評分排序，說明欄位採規則整理。`,
                      `These ${r.rankings.length} companions were ranked by AI anonymous batch scoring with rules-based notes.`,
                    )
                  : sources.explanationProvider === "llm"
                    ? t(
                        `以下 ${r.rankings.length} 隻依規則評分排序，並附 AI 細部說明。`,
                        `These ${r.rankings.length} companions were ranked by rules-based scoring with AI-assisted notes.`,
                      )
                    : t(
                        `本次未啟用或無法連線至 AI 模型，以下 ${r.rankings.length} 隻如實顯示規則評分與規則分析說明。`,
                        `AI was unavailable for this match; these ${r.rankings.length} companions show rules-based scoring and notes.`,
                      )}
            </p>
            <div className="match-list">
              {r.rankings.map((item, index) => {
                const p = petById.get(item.petId);
                if (!p || !isVisible(p))
                  return (
                    <p key={item.petId}>
                      {t("此毛孩已下架", "This listing was removed")}
                    </p>
                  );
                const photo = petPhotos(p.photoUrls)[0];
                const portrait = (
                  <figure>
                    <Image
                      unoptimized
                      priority={index === 0}
                      src={photo}
                      alt={localize(p.name)}
                      width={600}
                      height={480}
                    />
                    {photo.startsWith("/pets/portraits/") && (
                      <figcaption>
                        {t("示意照", "Illustrative photo")}
                      </figcaption>
                    )}
                  </figure>
                );
                if (p.status !== "AVAILABLE")
                  return (
                    <article key={p.id} className="match-card unavailable">
                      {portrait}
                      <div className="match-copy">
                        <h3>{localize(p.name)}</h3>
                        <p>
                          {p.status === "ADOPTED"
                            ? t("已領養", "Adopted")
                            : p.status === "PENDING"
                              ? t("交接中，暫停申請", "Handoff pending")
                              : t("目前不開放申請", "Currently unavailable")}
                        </p>
                      </div>
                    </article>
                  );
                return (
                  <article key={p.id} className="match-card">
                    <Link className="match-photo" href={"/pets/" + p.id}>
                      {portrait}
                    </Link>
                    <div className="match-copy">
                      <div className="match-score-row">
                        <div className="match-score">
                          {t("契合度", "Compatibility")}{" "}
                          <strong>{item.fitScore}%</strong>
                        </div>
                        {scoreBreakdowns.get(p.id) && (
                          <ScoreDetails
                            breakdown={scoreBreakdowns.get(p.id)!}
                            en={en}
                          />
                        )}
                      </div>
                      <h3>
                        <Link href={"/pets/" + p.id}>{localize(p.name)}</Link>
                      </h3>
                      <p>
                        {t("開放領養", "Available")} · {species(p.species)} ·{" "}
                        {p.size} · {localize(p.breed)}
                      </p>
                      {[
                        [t("適合之處", "Strengths"), item.reasons],
                        [t("需要留意", "Considerations"), item.cautions],
                        [t("第一週準備", "First-week care"), item.firstWeekTips],
                      ].map(([label, lines]) => (
                        <section key={String(label)}>
                          <h4>{label}</h4>
                          <ul>
                            {(lines as string[]).length ? (
                              (lines as string[]).map((line) => (
                                <li key={line}>{matchText(line, en)}</li>
                              ))
                            ) : (
                              <li>
                                {t(
                                  "可在見面時確認日常照護需求。",
                                  "Confirm daily care needs when you meet.",
                                )}
                              </li>
                            )}
                          </ul>
                        </section>
                      ))}
                      <div className="match-actions">
                        <Link href={"/pets/" + p.id}>
                          {t("認識牠", "View profile")}
                        </Link>
                        <Link
                          className="apply-match"
                          href={"/adopt/" + p.id + "/apply"}
                        >
                          {t("申請領養", "Apply to adopt")}
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        }
      />
      <section>
        <h2>{t("較不適合的類型", "Types to consider carefully")}</h2>
        <p>
          {JSON.parse(row.lifestyleProfile.answers).allergy === "2"
            ? t(
                "整理需求高的毛孩需要先與家人及收容所討論過敏問題。",
                "Discuss high-grooming companions and allergy concerns with your household and shelter.",
              )
            : t(
                "陪伴、散步或整理需求超出你日常可提供時間的毛孩，需要額外的照護安排。",
                "Companions whose exercise, grooming or companionship needs exceed your daily availability require extra care arrangements.",
              )}
        </p>
      </section>
    </div>
  );
}

export const generateMetadata = pageTitle("配對結果", "Match results");
